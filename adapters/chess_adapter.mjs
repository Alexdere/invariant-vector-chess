/**
 * adapters/chess_adapter.mjs
 * Regime: [CORE · 0-TREE]
 *
 * Official DomainAdapter + FieldOperator wrappers for 8x8 Chess under the
 * strict No-Tree anti-smuggling contract (`notree_core/contracts.mjs`).
 *
 * Reuses the exact perft-verified chess rules from `app/src/engines_all_variants.mjs`
 * and wraps the real evolved genomes:
 *   - `v1` (`684p`, `versions/v1_invariant_vector_core/arena/champion_genome.json`)
 *   - `NoTree-v2` (`700p`, `branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json`)
 *
 * Zero transition/tree handles (`step`, `nextStates`, `children`) are ever
 * exposed on immediate candidates; `treePlies === 0` is enforced by runtime firewall.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  REGIMES,
  assertDomainAdapter,
  assertFieldOperator,
  runZeroTreeDecision,
} from "../notree_core/contracts.mjs";

import {
  STARTPOS_FEN,
  CURATED_POSITIONS,
  initGenomes,
  parseFEN,
  stateToFEN,
  isAttacked,
  inCheck,
  applyMove,
  genLegalMoves,
  moveToUci,
  moveToSan,
} from "../app/src/engines_all_variants.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// ---------------------------------------------------------------------------
// 1. Precomputed 8x8 Graph Stencil Tables (matches engines_all_variants.mjs)
// ---------------------------------------------------------------------------
const KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const KING_D   = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const RAY_D    = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

const KN_NB = Array.from({ length: 64 }, () => []);
const MO_NB = Array.from({ length: 64 }, () => []);
for (let sq = 0; sq < 64; sq++) {
  const r = sq >> 3, c = sq & 7;
  for (const [dr, dc] of KNIGHT_D) if (inB(r + dr, c + dc)) KN_NB[sq].push((r + dr) * 8 + (c + dc));
  for (const [dr, dc] of KING_D)   if (inB(r + dr, c + dc)) MO_NB[sq].push((r + dr) * 8 + (c + dc));
}

const ORTHO_LINES = [];
for (let r = 0; r < 8; r++) ORTHO_LINES.push(Array.from({ length: 8 }, (_, c) => r * 8 + c));
for (let c = 0; c < 8; c++) ORTHO_LINES.push(Array.from({ length: 8 }, (_, r) => r * 8 + c));

const DIAG_LINES = [];
for (let k = -6; k <= 6; k++) {
  const ln = [];
  for (let r = 0; r < 8; r++) { const c = r - k; if (c >= 0 && c < 8) ln.push(r * 8 + c); }
  if (ln.length >= 2) DIAG_LINES.push(ln);
}
for (let k = 1; k <= 13; k++) {
  const ln = [];
  for (let r = 0; r < 8; r++) { const c = k - r; if (c >= 0 && c < 8) ln.push(r * 8 + c); }
  if (ln.length >= 2) DIAG_LINES.push(ln);
}

const fastSig = (x) => (x >= 0 ? 1 / (1 + Math.exp(-Math.min(30, x))) : Math.exp(Math.max(-30, x)) / (1 + Math.exp(Math.max(-30, x))));
const softplus = (x) => (x > 20 ? x : Math.log1p(Math.exp(x)));
const clampf = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

function popcount4(x) {
  let n = 0;
  for (let i = 0; i < 4; i++) if ((x >> i) & 1) n++;
  return n;
}

function isInsufficientMaterial(b) {
  let minors = 0;
  for (let sq = 0; sq < 64; sq++) {
    const ap = Math.abs(b[sq]);
    if (ap === 1 || ap === 4 || ap === 5) return false;
    if (ap === 2 || ap === 3) {
      if (++minors >= 2) return false;
    }
  }
  return true;
}

function normalizeChessState(state) {
  if (typeof state === "string") return parseFEN(state);
  if (state && typeof state === "object") {
    if (state.b instanceof Int8Array && state.b.length === 64 && (state.stm === 1 || state.stm === -1)) {
      return state;
    }
    if (typeof state.fen === "string") return parseFEN(state.fen);
  }
  throw new TypeError("Chess state must be a FEN string or { b: Int8Array(64), stm: 1|-1, ... }.");
}

function localDeg(cb, sq) {
  const p = cb[sq];
  if (!p) return 0;
  const sig = p > 0 ? 1 : -1;
  const ap = Math.abs(p);
  const r = sq >> 3, c = sq & 7;
  let cnt = 0;
  if (ap === 1) {
    const dir = sig > 0 ? -1 : 1;
    const nr = r + dir;
    if (nr >= 0 && nr < 8) {
      if (!cb[nr * 8 + c]) {
        cnt++;
        if (((sig > 0 && r === 6) || (sig < 0 && r === 1)) && !cb[(r + 2 * dir) * 8 + c]) cnt++;
      }
      if (c > 0 && cb[nr * 8 + c - 1] * sig < 0) cnt++;
      if (c < 7 && cb[nr * 8 + c + 1] * sig < 0) cnt++;
    }
  } else if (ap === 2) {
    for (const nsq of KN_NB[sq]) if (cb[nsq] * sig <= 0) cnt++;
  } else if (ap === 6) {
    for (const nsq of MO_NB[sq]) if (cb[nsq] * sig <= 0) cnt++;
  } else {
    const d0 = ap === 3 ? 4 : 0;
    const d1 = ap === 4 ? 4 : 8;
    for (let d = d0; d < d1; d++) {
      let nr = r + RAY_D[d][0], nc = c + RAY_D[d][1];
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const np = cb[nr * 8 + nc];
        if (!np) cnt++;
        else {
          if (np * sig < 0) cnt++;
          break;
        }
        nr += RAY_D[d][0];
        nc += RAY_D[d][1];
      }
    }
  }
  return cnt * 0.125;
}

// ---------------------------------------------------------------------------
// 2. DomainAdapter Implementation (`chessAdapter`)
// ---------------------------------------------------------------------------
export const chessAdapter = Object.freeze({
  name: "chess-8x8",

  /**
   * Exact Z2 perspective canonicalization (`+1..+6` = active stm at bottom,
   * `-1..-6` = opponent at top; castling and EP flipped when `stm === -1`).
   */
  canonicalize(state) {
    const st = normalizeChessState(state);
    const cb = new Int8Array(64);
    if (st.stm === 1) {
      cb.set(st.b);
    } else {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          cb[r * 8 + c] = -st.b[(7 - r) * 8 + c];
        }
      }
    }
    const castleCanonical = st.stm === 1
      ? st.castle
      : (((st.castle & 12) >> 2) | ((st.castle & 3) << 2));
    const epCanonical = st.ep < 0
      ? -1
      : (st.stm === 1 ? st.ep : ((7 - (st.ep >> 3)) * 8 + (st.ep & 7)));

    return {
      board: cb,
      stm: st.stm,
      castleCanonical,
      epCanonical,
      fen: stateToFEN(st),
    };
  },

  /**
   * Build 8x8 ray/knight/king graph stencil, local mobility degrees,
   * locked-pawn walls, rim walls, and 0-ply terminal boundary status.
   */
  buildStencil(state) {
    const st = normalizeChessState(state);
    const cb = this.canonicalize(st).board;
    const localDegree = new Float32Array(64);
    const lockedPawns = new Uint8Array(64);
    const wallMask = new Uint8Array(64);

    for (let sq = 0; sq < 64; sq++) {
      const p = cb[sq];
      const sig = p > 0 ? 1 : (p < 0 ? -1 : 0);
      const ap = Math.abs(p);
      const r = sq >> 3, c = sq & 7;
      localDegree[sq] = localDeg(cb, sq);
      if (ap === 1) {
        if (sig > 0 && r > 0 && cb[(r - 1) * 8 + c] === -1) lockedPawns[sq] = 1;
        else if (sig < 0 && r < 7 && cb[(r + 1) * 8 + c] === 1) lockedPawns[sq] = 1;
      }
      if (r === 0 || r === 7 || c === 0 || c === 7 || lockedPawns[sq]) {
        wallMask[sq] = 1;
      }
    }

    // 0-ply terminal boundary check on `state` itself (no lookahead!)
    const legalMoves = genLegalMoves(st);
    const stmInCheck = inCheck(st.b, st.stm);
    const isCheckmate = legalMoves.length === 0 && stmInCheck;
    const isStalemate = legalMoves.length === 0 && !stmInCheck;
    const isInsufficient = isInsufficientMaterial(st.b);
    const isFiftyMove = st.half >= 100;

    return {
      nodes: 64,
      knightNeighbors: KN_NB,
      kingNeighbors: MO_NB,
      orthoLines: ORTHO_LINES,
      diagLines: DIAG_LINES,
      localDegree,
      lockedPawns,
      wallMask,
      terminalStatus: {
        legalCount: legalMoves.length,
        inCheck: stmInCheck,
        isCheckmate,
        isStalemate,
        isInsufficient,
        isFiftyMove,
      },
    };
  },

  /**
   * Irreversible ratchet / progress state for Chess.
   */
  ratchetState(state) {
    const st = normalizeChessState(state);
    let totalPieces = 0;
    let pawnCount = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = st.b[sq];
      if (p !== 0) {
        totalPieces++;
        if (Math.abs(p) === 1) pawnCount++;
      }
    }
    const castleCount = popcount4(st.castle);
    return {
      halfmove: st.half,
      fullmove: st.full,
      totalPieces,
      pawnCount,
      castlingMask: st.castle,
      castlingRightsCount: castleCount,
      monotoneIndex: (32 - totalPieces) * 100 + (16 - pawnCount) * 10 + (4 - castleCount),
    };
  },

  /**
   * Exact 1-ply legal move projections `{ actionId, state }` with ZERO `step()` handles.
   */
  immediateCandidates(state) {
    const st = normalizeChessState(state);
    const legal = genLegalMoves(st);
    return legal.map((mv) => {
      const ns = applyMove(st, mv);
      return {
        actionId: moveToUci(mv),
        state: {
          b: ns.b,
          stm: ns.stm,
          castle: ns.castle,
          ep: ns.ep,
          half: ns.half,
          full: ns.full,
        },
      };
    });
  },
});

// ---------------------------------------------------------------------------
// 3. Real Genome Unpacking (`v1` 684p and `NoTree-v2` 700p)
// ---------------------------------------------------------------------------
function b64ToInt8(b64) {
  const buf = Buffer.from(String(b64 || "").replace(/\s+/g, ""), "base64");
  const out = new Int8Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    out[i] = buf[i] > 127 ? buf[i] - 256 : buf[i];
  }
  return out;
}

function b64ToScaled(b64, scale) {
  const raw = b64ToInt8(b64);
  const f = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) f[i] = raw[i] * scale;
  return f;
}

function unpackV1(w) {
  const W1 = w.slice(0, 512), B1 = w.slice(512, 528), W2 = w.slice(528, 656), B2 = w.slice(656, 664);
  const gType = new Float32Array(7);
  for (let t = 1; t <= 6; t++) gType[t] = 0.15 + 1.35 * fastSig(2.0 * w[664 + (t - 1)]);
  const U = w.slice(670, 682);
  const uPos = [0.5 + softplus(U[8]), -(0.3 + softplus(U[9])), 0.3 + softplus(U[10]), 0.5 + softplus(U[11])];
  const leak = 0.08 + 0.35 * fastSig(2.0 * w[682]);
  const xray = 0.10 + 0.40 * fastSig(2.0 * w[683]);
  return { W1, B1, W2, B2, gType, U, uPos, leak, keep: 1 - leak, xray };
}

function unpackV2(w) {
  const base = unpackV1(w);
  const leakVec = new Float32Array(8), keepVec = new Float32Array(8);
  for (let ch = 0; ch < 8; ch++) {
    leakVec[ch] = clampf(base.leak + 0.25 * Math.tanh(w[684 + ch]), 0.01, 0.55);
    keepVec[ch] = 1 - leakVec[ch];
  }
  return {
    ...base,
    leakVec,
    keepVec,
    betaMem: 0.05 + 0.65 * fastSig(2.0 * w[692]),
    wTear: 0.5 * softplus(w[693]),
    wCsd: 2.0 * softplus(w[694]),
    wWallRay: 0.6 * fastSig(2.0 * w[695]),
    wWallPawn: 0.6 * fastSig(2.0 * w[696]),
    wWallErr: 0.4 * softplus(w[697]),
    wWallKingCorner: 0.5 * fastSig(2.0 * w[698]),
    wMemDamp: 0.5 * fastSig(2.0 * w[699]),
  };
}

let cachedGenomes = null;
export function loadChessGenomes() {
  if (cachedGenomes) return cachedGenomes;
  const v1Json = JSON.parse(
    fs.readFileSync(path.join(ROOT, "versions/v1_invariant_vector_core/arena/champion_genome.json"), "utf8")
  );
  const v2Json = JSON.parse(
    fs.readFileSync(path.join(ROOT, "branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json"), "utf8")
  );
  const dfJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, "branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json"), "utf8")
  );
  initGenomes({
    v1_b64: v1Json.genome_b64,
    v2_b64: v2Json.notree_v2_b64,
    df_kp: dfJson.exported_kpvk_wide_df_genome,
    intron_seeds: [],
  });
  const v1W = b64ToScaled(v1Json.genome_b64, 1.5 / 127.0);
  const v2W = b64ToScaled(v2Json.notree_v2_b64, 1.5 / 127.0);
  cachedGenomes = {
    v1Raw: v1Json,
    v2Raw: v2Json,
    v1Params: unpackV1(v1W),
    v2Params: unpackV2(v2W),
  };
  return cachedGenomes;
}

// ---------------------------------------------------------------------------
// 4. Contractive 0-Tree Field Evaluator (from projection ONLY, zero step())
// ---------------------------------------------------------------------------
function z2FlipBoard(canonBoard) {
  const moverBoard = new Int8Array(64);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      moverBoard[r * 8 + c] = -canonBoard[(7 - r) * 8 + c];
    }
  }
  return moverBoard;
}

function runChessCellularField(cb, params, K = 6, { isV2 = false, memSameFrame = null } = {}) {
  const apArr = new Int8Array(64), sigArr = new Int8Array(64), lockedPawn = new Uint8Array(64);
  const gArr = new Float32Array(64), orthoW = new Float32Array(64), diagW = new Float32Array(64), decay = new Float32Array(64);
  let vcur = new Float32Array(512), vnxt = new Float32Array(512);
  const Rarr = new Float32Array(512), wallP = new Float32Array(64);

  const doMem = isV2 && !!memSameFrame && params.betaMem > 0;
  const doWall = isV2 && (params.wWallRay > 0 || params.wWallPawn > 0 || params.wWallKingCorner > 0);
  const beta = doMem ? params.betaMem : 0;
  const seedW = 1 - beta, memW = beta * (1 - (params.wMemDamp || 0));
  const xray = params.xray;
  const keepVec = isV2 ? params.keepVec : null;

  for (let sq = 0; sq < 64; sq++) {
    const p = cb[sq], sig = p > 0 ? 1 : (p < 0 ? -1 : 0), ap = Math.abs(p);
    const g = ap ? params.gType[ap] : 0;
    apArr[sq] = ap; sigArr[sq] = sig; gArr[sq] = g;
    orthoW[sq] = (ap === 4 || ap === 5) ? 1.0 : 0.22;
    diagW[sq]  = (ap === 3 || ap === 5) ? 1.0 : 0.22;
    decay[sq]  = ap ? xray : 1.0;
    const r = sq >> 3, c = sq & 7;
    if (ap === 1) {
      if (sig > 0 && r > 0 && cb[(r - 1) * 8 + c] === -1) lockedPawn[sq] = 1;
      else if (sig < 0 && r < 7 && cb[(r + 1) * 8 + c] === 1) lockedPawn[sq] = 1;
    }
    const o = sq * 8;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
    if (ap) {
      const ld = localDeg(cb, sq) * 0.35;
      s0 = sig * g * 0.5;
      s1 = ap === 6 ? (sig > 0 ? -1.0 : 1.0) : 0.0;
      s2 = sig > 0 ? ld : 0.0;
      s3 = sig < 0 ? ld : 0.0;
    }
    if (doMem) {
      vcur[o] = seedW * s0 + memW * memSameFrame[o];
      vcur[o + 1] = seedW * s1 + memW * memSameFrame[o + 1];
      vcur[o + 2] = seedW * s2 + memW * memSameFrame[o + 2];
      vcur[o + 3] = seedW * s3 + memW * memSameFrame[o + 3];
      for (let ch = 4; ch < 8; ch++) vcur[o + ch] = memW * memSameFrame[o + ch];
    } else {
      vcur[o] = s0; vcur[o + 1] = s1; vcur[o + 2] = s2; vcur[o + 3] = s3;
    }
  }

  const acc = new Float32Array(8), endFwd = new Float32Array(8), endBwd = new Float32Array(8), refl = new Float32Array(8), echo = new Float32Array(8);
  const inp = new Float32Array(32), hid = new Float32Array(16), A = new Float32Array(8);
  let diff1 = 1e-6, diffK = 0;

  function sweepLine(ln, lw, recWall) {
    const n = ln.length;
    acc.fill(0);
    for (let i = 0; i < n; i++) {
      const s = ln[i], so = s * 8;
      for (let ch = 0; ch < 8; ch++) Rarr[so + ch] += acc[ch];
      if (doWall && lockedPawn[s]) {
        for (let ch = 0; ch < 8; ch++) { refl[ch] = params.wWallPawn * acc[ch]; Rarr[so + ch] += refl[ch]; }
        if (i > 0) { const po = ln[i - 1] * 8; for (let ch = 0; ch < 8; ch++) Rarr[po + ch] += refl[ch] * decay[s]; }
        if (recWall) { let l2 = 0; for (let ch = 0; ch < 8; ch++) l2 += refl[ch] * refl[ch]; wallP[s] += Math.sqrt(l2); }
      }
      const w = lw[s], d = decay[s];
      for (let ch = 0; ch < 8; ch++) acc[ch] = vcur[so + ch] * w + acc[ch] * d;
    }
    endFwd.set(acc);
    acc.fill(0);
    for (let i = n - 1; i >= 0; i--) {
      const s = ln[i], so = s * 8;
      for (let ch = 0; ch < 8; ch++) Rarr[so + ch] += acc[ch];
      if (doWall && lockedPawn[s]) {
        for (let ch = 0; ch < 8; ch++) { refl[ch] = params.wWallPawn * acc[ch]; Rarr[so + ch] += refl[ch]; }
        if (i + 1 < n) { const po = ln[i + 1] * 8; for (let ch = 0; ch < 8; ch++) Rarr[po + ch] += refl[ch] * decay[s]; }
        if (recWall) { let l2 = 0; for (let ch = 0; ch < 8; ch++) l2 += refl[ch] * refl[ch]; wallP[s] += Math.sqrt(l2); }
      }
      const w = lw[s], d = decay[s];
      for (let ch = 0; ch < 8; ch++) acc[ch] = vcur[so + ch] * w + acc[ch] * d;
    }
    endBwd.set(acc);
    if (doWall && params.wWallRay > 0) {
      for (let ch = 0; ch < 8; ch++) echo[ch] = params.wWallRay * endFwd[ch];
      for (let i = n - 1; i >= 0; i--) {
        const s = ln[i], so = s * 8;
        for (let ch = 0; ch < 8; ch++) Rarr[so + ch] += echo[ch];
        if (recWall) { let l2 = 0; for (let ch = 0; ch < 8; ch++) l2 += echo[ch] * echo[ch]; wallP[s] += Math.sqrt(l2); }
        const d = decay[s] * 0.65;
        for (let ch = 0; ch < 8; ch++) echo[ch] *= d;
      }
      for (let ch = 0; ch < 8; ch++) echo[ch] = params.wWallRay * endBwd[ch];
      for (let i = 0; i < n; i++) {
        const s = ln[i], so = s * 8;
        for (let ch = 0; ch < 8; ch++) Rarr[so + ch] += echo[ch];
        if (recWall) { let l2 = 0; for (let ch = 0; ch < 8; ch++) l2 += echo[ch] * echo[ch]; wallP[s] += Math.sqrt(l2); }
        const d = decay[s] * 0.65;
        for (let ch = 0; ch < 8; ch++) echo[ch] *= d;
      }
    }
  }

  for (let t = 0; t < K; t++) {
    const recWall = t === K - 1;
    Rarr.fill(0);
    if (recWall) wallP.fill(0);
    for (const ln of ORTHO_LINES) sweepLine(ln, orthoW, recWall);
    for (const ln of DIAG_LINES)  sweepLine(ln, diagW, recWall);

    let diffSq = 0;
    for (let sq = 0; sq < 64; sq++) {
      const r = sq >> 3, c = sq & 7, o = sq * 8;
      A.fill(0);
      if (r < 7) {
        const rr = (r + 1) * 8;
        if (c > 0 && cb[rr + c - 1] === 1) { const no = (rr + c - 1) * 8; for (let ch = 0; ch < 8; ch++) A[ch] += 1.1 * vcur[no + ch]; }
        if (c < 7 && cb[rr + c + 1] === 1) { const no = (rr + c + 1) * 8; for (let ch = 0; ch < 8; ch++) A[ch] += 1.1 * vcur[no + ch]; }
      }
      if (r > 0) {
        const rr = (r - 1) * 8;
        if (c > 0 && cb[rr + c - 1] === -1) { const no = (rr + c - 1) * 8; for (let ch = 0; ch < 8; ch++) A[ch] += 1.1 * vcur[no + ch]; }
        if (c < 7 && cb[rr + c + 1] === -1) { const no = (rr + c + 1) * 8; for (let ch = 0; ch < 8; ch++) A[ch] += 1.1 * vcur[no + ch]; }
      }
      const kn = KN_NB[sq], mn = MO_NB[sq];
      for (const nsq of kn) { const w = apArr[nsq] === 2 ? 1.0 : 0.10; const no = nsq * 8; for (let ch = 0; ch < 8; ch++) A[ch] += w * vcur[no + ch]; }
      for (const nsq of mn) { const w = apArr[nsq] === 6 ? 0.9 : 0.14; const no = nsq * 8; for (let ch = 0; ch < 8; ch++) A[ch] += w * vcur[no + ch]; }
      const ap = apArr[sq];
      if (doWall && params.wWallKingCorner > 0) {
        const rLoc = params.wWallKingCorner * ((ap === 2 ? 1 : 0.05) * (8 - kn.length) * 0.125 + (ap === 6 ? 0.9 : 0.07) * (8 - mn.length) * 0.125);
        if (rLoc > 0) {
          for (let ch = 0; ch < 8; ch++) A[ch] += rLoc * vcur[o + ch];
          if (recWall) {
            let l2 = 0; for (let ch = 0; ch < 8; ch++) l2 += vcur[o + ch] * vcur[o + ch];
            wallP[sq] += rLoc * Math.sqrt(l2);
          }
        }
      }
      for (let ch = 0; ch < 8; ch++) {
        const sv = vcur[o + ch];
        const av = A[ch] * 0.22;
        const rv = Rarr[o + ch] * 0.18;
        const up = r > 0 ? vcur[o - 64 + ch] : (doWall ? params.wWallRay * sv : 0);
        const dn = r < 7 ? vcur[o + 64 + ch] : (doWall ? params.wWallRay * sv : 0);
        inp[ch] = sv;
        inp[8 + ch] = av;
        inp[16 + ch] = rv;
        inp[24 + ch] = 0.5 * (av + rv - sv) + 0.35 * (up - dn);
      }
      for (let h = 0; h < 16; h++) {
        let s = params.B1[h];
        for (let i = 0; i < 32; i++) s += inp[i] * params.W1[i * 16 + h];
        hid[h] = s > 0 ? s : 0;
      }
      for (let ch = 0; ch < 8; ch++) {
        let s = params.B2[ch];
        for (let h = 0; h < 16; h++) s += hid[h] * params.W2[h * 8 + ch];
        const kp = keepVec ? keepVec[ch] : params.keep;
        vnxt[o + ch] = clampf(kp * vcur[o + ch] + 0.35 * Math.tanh(s), -2.5, 2.5);
      }
      if (ap) {
        const sig = sigArr[sq];
        if (ap === 6) vnxt[o + 1] = sig > 0 ? -1.0 : 1.0;
        vnxt[o] = 0.5 * vnxt[o] + 0.5 * sig * gArr[sq] * 0.5;
      }
      for (let ch = 0; ch < 8; ch++) { const d = vnxt[o + ch] - vcur[o + ch]; diffSq += d * d; }
    }
    const dNorm = Math.sqrt(diffSq);
    if (t === 0) diff1 = Math.max(1e-6, dNorm);
    if (t === K - 1) diffK = dNorm;
    const tmp = vcur; vcur = vnxt; vnxt = tmp;
  }

  let lin = 0, extra = 0, wallSum = 0;
  for (let sq = 0; sq < 64; sq++) {
    const o = sq * 8, sig = sigArr[sq], ap = apArr[sq], g = gArr[sq];
    for (let ch = 0; ch < 8; ch++) lin += 0.25 * params.U[ch] * vcur[o + ch];
    const f1 = vcur[o + 1], f2 = vcur[o + 2], f3 = vcur[o + 3];
    extra += params.uPos[0] * (f1 < -0.15 ? Math.abs(f1) * Math.max(0, f3 - 0.8 * f2) : 0)
           + params.uPos[1] * (f1 > 0.15 ? f1 * f2 : 0)
           + params.uPos[2] * ((sig > 0 && ap !== 6) ? g * Math.max(0, f3 - 0.85 * f2) : 0)
           + params.uPos[3] * (-sig * g);
    wallSum += wallP[sq];
  }
  return {
    trauma: lin + extra,
    rho: diffK / diff1,
    wallMean: wallSum / 64,
  };
}

// ---------------------------------------------------------------------------
// 5. Official FieldOperators (`v1` 684p and `NoTree-v2` 700p)
// ---------------------------------------------------------------------------
export function createV1ChessOperator({ maxTicks = 6 } = {}) {
  const { v1Params } = loadChessGenomes();
  const K = Math.max(1, Math.min(12, maxTicks));
  return Object.freeze({
    name: "v1-684p",
    regime: REGIMES.CORE_0TREE,
    paramBytes: 684,
    treePlies: 0,
    scoreCandidate(projection) {
      const ts = projection.stencil.terminalStatus;
      if (ts.isCheckmate) {
        return { score: -999.0, rho: 0.0, diagnostics: { terminal: "checkmate" } };
      }
      if (ts.isStalemate || ts.isInsufficient || ts.isFiftyMove) {
        return { score: 0.0, rho: 0.0, diagnostics: { terminal: "draw" } };
      }
      // projection.canonicalState.board is in post-move stm frame; flip Z2 to score from mover's frame
      const moverBoard = z2FlipBoard(projection.canonicalState.board);
      const res = runChessCellularField(moverBoard, v1Params, K, { isV2: false });
      return {
        score: res.trauma,
        rho: res.rho,
        diagnostics: { trauma: res.trauma, wallMean: res.wallMean },
      };
    },
  });
}

export function createNoTreeV2ChessOperator({ maxTicks = 6 } = {}) {
  const { v2Params } = loadChessGenomes();
  const K = Math.max(1, Math.min(12, maxTicks));
  return Object.freeze({
    name: "NoTree-v2-700p",
    regime: REGIMES.CORE_0TREE,
    paramBytes: 700,
    treePlies: 0,
    scoreCandidate(projection) {
      const ts = projection.stencil.terminalStatus;
      if (ts.isCheckmate) {
        return { score: -999.0, rho: 0.0, diagnostics: { terminal: "checkmate" } };
      }
      if (ts.isStalemate || ts.isInsufficient || ts.isFiftyMove) {
        return { score: 0.0, rho: 0.0, diagnostics: { terminal: "draw" } };
      }
      const moverBoard = z2FlipBoard(projection.canonicalState.board);
      const res = runChessCellularField(moverBoard, v2Params, K, { isV2: true });
      return {
        score: res.trauma,
        rho: res.rho,
        diagnostics: {
          trauma: res.trauma,
          wallMean: res.wallMean,
          leakVec: Array.from(v2Params.leakVec),
        },
      };
    },
  });
}

export const v1ChessOperator = createV1ChessOperator();
export const noTreeV2ChessOperator = createNoTreeV2ChessOperator();

// ---------------------------------------------------------------------------
// 6. Exported Verification Helper across CURATED_POSITIONS
// ---------------------------------------------------------------------------
function flipFenColorsAndRanks(fen) {
  const parts = fen.trim().split(/\s+/);
  const rows = parts[0].split("/").reverse();
  const swappedRows = rows.map((row) =>
    row.replace(/[A-Za-z]/g, (ch) => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()))
  );
  const stm = parts[1] === "w" ? "b" : "w";
  let cs = "";
  const c = parts[2] || "-";
  if (c.includes("k")) cs += "K";
  if (c.includes("q")) cs += "Q";
  if (c.includes("K")) cs += "k";
  if (c.includes("Q")) cs += "q";
  if (!cs) cs = "-";
  let ep = "-";
  if (parts[3] && parts[3] !== "-" && parts[3].length === 2) {
    ep = parts[3][0] + String(9 - parseInt(parts[3][1], 10));
  }
  return `${swappedRows.join("/")} ${stm} ${cs} ${ep} ${parts[4] || "0"} ${parts[5] || "1"}`;
}

export function verifyChessAdapter({ verbose = false } = {}) {
  assertDomainAdapter(chessAdapter);
  assertFieldOperator(v1ChessOperator);
  assertFieldOperator(noTreeV2ChessOperator);

  // Verify exact Z2 canonicalization & anti-smuggling guarantees
  let maxZ2BoardErr = 0;
  let maxZ2ScoreErr = 0;
  for (const pos of [CURATED_POSITIONS[0], CURATED_POSITIONS[2], CURATED_POSITIONS[4]]) {
    const twinFen = flipFenColorsAndRanks(pos.fen);
    const cA = chessAdapter.canonicalize(pos.fen);
    const cB = chessAdapter.canonicalize(twinFen);
    for (let sq = 0; sq < 64; sq++) {
      maxZ2BoardErr = Math.max(maxZ2BoardErr, Math.abs(cA.board[sq] - cB.board[sq]));
    }
    const d1A = runZeroTreeDecision(chessAdapter, v1ChessOperator, pos.fen);
    const d1B = runZeroTreeDecision(chessAdapter, v1ChessOperator, twinFen);
    maxZ2ScoreErr = Math.max(maxZ2ScoreErr, Math.abs(d1A.score - d1B.score));
  }
  assert.equal(maxZ2BoardErr, 0, `Expected exact Z2 board invariance, got ${maxZ2BoardErr}`);
  assert.ok(maxZ2ScoreErr < 1e-10, `Expected exact Z2 score invariance, got ${maxZ2ScoreErr}`);

  // Verify candidates never expose transition handles
  for (const cand of chessAdapter.immediateCandidates(STARTPOS_FEN)) {
    assert.equal("step" in cand, false);
    assert.equal("nextStates" in cand, false);
    assert.equal("children" in cand, false);
  }

  // Run both official FieldOperators across CURATED_POSITIONS
  const results = [];
  let maxRhoV1 = 0;
  let maxRhoV2 = 0;
  const t0 = performance.now();

  for (const pos of CURATED_POSITIONS) {
    const st = parseFEN(pos.fen);
    const legal = genLegalMoves(st);
    const dec1 = runZeroTreeDecision(chessAdapter, v1ChessOperator, pos.fen);
    const dec2 = runZeroTreeDecision(chessAdapter, noTreeV2ChessOperator, pos.fen);

    assert.equal(dec1.treePlies, 0);
    assert.equal(dec2.treePlies, 0);
    assert.ok(dec1.rho >= 0 && dec1.rho < 1, `v1 rho violation on ${pos.name}: ${dec1.rho}`);
    assert.ok(dec2.rho >= 0 && dec2.rho < 1, `v2 rho violation on ${pos.name}: ${dec2.rho}`);

    maxRhoV1 = Math.max(maxRhoV1, dec1.rho);
    maxRhoV2 = Math.max(maxRhoV2, dec2.rho);

    if (pos.name === "Back-Rank Scar Trap") {
      assert.equal(dec1.actionId, "d1d8", "v1 must detect immediate checkmate terminal wall");
      assert.equal(dec2.actionId, "d1d8", "NoTree-v2 must detect immediate checkmate terminal wall");
    }

    const m1 = legal.find((m) => moveToUci(m) === dec1.actionId);
    const m2 = legal.find((m) => moveToUci(m) === dec2.actionId);
    const row = {
      name: pos.name,
      tag: pos.tag,
      legalCount: legal.length,
      v1: {
        move: dec1.actionId,
        san: m1 ? moveToSan(st, m1, legal) : dec1.actionId,
        score: +dec1.score.toFixed(4),
        rho: +dec1.rho.toFixed(4),
      },
      v2: {
        move: dec2.actionId,
        san: m2 ? moveToSan(st, m2, legal) : dec2.actionId,
        score: +dec2.score.toFixed(4),
        rho: +dec2.rho.toFixed(4),
      },
    };
    results.push(row);
    if (verbose) {
      console.log(
        `  ${pos.name.padEnd(28)} | v1: ${row.v1.san.padEnd(6)} (${row.v1.score.toFixed(3)}, rho=${row.v1.rho.toFixed(4)})` +
        ` | v2: ${row.v2.san.padEnd(6)} (${row.v2.score.toFixed(3)}, rho=${row.v2.rho.toFixed(4)})`
      );
    }
  }

  const totalMs = performance.now() - t0;
  return {
    domain: chessAdapter.name,
    curatedCount: results.length,
    z2BoardErr: maxZ2BoardErr,
    z2ScoreErr: maxZ2ScoreErr,
    maxRhoV1: +maxRhoV1.toFixed(4),
    maxRhoV2: +maxRhoV2.toFixed(4),
    elapsedMs: +totalMs.toFixed(2),
    results,
  };
}

// ---------------------------------------------------------------------------
// 7. CLI Entrypoint (only when executed directly)
// ---------------------------------------------------------------------------
const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  console.log("=== chess_adapter.mjs :: [CORE · 0-TREE] Verification Across CURATED_POSITIONS ===");
  const report = verifyChessAdapter({ verbose: true });
  console.log(
    `PASS chess_adapter: ${report.curatedCount}/${report.curatedCount} CURATED_POSITIONS | ` +
    `Z2 board err=${report.z2BoardErr} score err=${report.z2ScoreErr.toExponential(1)} | ` +
    `max rho v1=${report.maxRhoV1}, v2=${report.maxRhoV2} (< 1.0) | ${report.elapsedMs} ms`
  );
}
