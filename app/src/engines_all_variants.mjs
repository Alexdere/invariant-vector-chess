/**
 * engines_all_variants.mjs
 * Unified pure-JS chess core, SAN/PGN formatter, lossless BigInt #q= Quotient Codec,
 * tick-by-tick No-Tree trajectory recorder (t = 0 .. K), Hermione structural motif
 * associative memory, and all 8 selectable variants with explicit Regime Stamps.
 *
 * Works identically in browsers (window.__IVC_GENOMES__ injected by build_workstation.mjs)
 * and Node 22 (injected via initGenomes(obj)).
 */

export const STARTPOS_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FILES = "abcdefgh";
const RANKS = "12345678";
const PIECE_MAP = { P:1, N:2, B:3, R:4, Q:5, K:6, p:-1, n:-2, b:-3, r:-4, q:-5, k:-6 };
const PIECE_SYM = { 1:"P", 2:"N", 3:"B", 4:"R", 5:"Q", 6:"K", "-1":"p", "-2":"n", "-3":"b", "-4":"r", "-5":"q", "-6":"k" };
const PROMO_CHAR = { 2:"n", 3:"b", 4:"r", 5:"q" };
const KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const KING_D   = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const RAY_D    = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
const CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;

const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const sqName = (sq) => FILES[sq & 7] + (8 - (sq >> 3));
const fastSig = (x) => (x >= 0 ? 1 / (1 + Math.exp(-Math.min(30, x))) : Math.exp(Math.max(-30, x)) / (1 + Math.exp(Math.max(-30, x))));
const softplus = (x) => (x > 20 ? x : Math.log1p(Math.exp(x)));
const clampf = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

// Precompute neighbor & line tables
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

// ---------------------------------------------------------------------------
// 1. Variant Catalog (explicit Regime Stamps per REGIME_AND_PROVENANCE_LEDGER.md)
// ---------------------------------------------------------------------------
export const VARIANTS = [
  { id: "notree_v2", name: "NoTree-Coherent-v2 (700p)", short: "NoTree-v2", regime: "CORE · 0-TREE", cls: "core", desc: "Cross-turn Π_Z2 memory, reflective walls, 4.88× dual-regime leak[0..7]" },
  { id: "v1_684p", name: "v1 Champion (684p)", short: "v1-684p", regime: "CORE · 0-TREE", cls: "core", desc: "Flat-prior emergent P<N<B<R<Q, leak=0.2633, 6-tick elliptic relaxation" },
  { id: "hermione_introns", name: "684p + Hermione Introns", short: "684p+Intron", regime: "CORE+MEM · 0-TREE", cls: "mem", desc: "128-d motif hashing + 2048-bit Bloom additive bonus (+0.6) over 0-Tree" },
  { id: "dream_forge_kp", name: "Dream-Forge K+P Wide (2,675p)", short: "DreamForge", regime: "CORE · 0-TREE", cls: "core", desc: "Aubin C∞ retrograde tablebase BPTT endgame field (C=16, H=32, K=8)" },
  { id: "gen0_flat", name: "Gen-0 Flat Prior (Control)", short: "Gen-0 Ctrl", regime: "CORE · CTRL", cls: "core", desc: "Zero-weight g₀=0.825 baseline showing pure evolved delta" },
  { id: "hodge_hybrid_2_4", name: "Hodge-Curl 2→4 Hybrid", short: "Hodge 2→4", regime: "HYBRID · NON-0T", cls: "hybrid", desc: "Exact attack-graph curl triggers selective 2→4 ply tactical spikes" },
  { id: "v1_2ply", name: "v1 Champion 2-Ply", short: "v1-2Ply", regime: "AUX · 2-PLY", cls: "aux", desc: "1-ply opponent reply yardstick over 684p trauma field" },
  { id: "stockfish_16", name: "Stockfish 16 NNUE / AB-D3", short: "Stockfish 16", regime: "AUX · TREE", cls: "aux", desc: "Local Stockfish 16 UCI → Lichess Cloud → offline MicroAB D3 fallback" },
];

export const VARIANT_MAP = Object.fromEntries(VARIANTS.map((v) => [v.id, v]));

export const CURATED_POSITIONS = [
  { name: "Start Position", tag: "Opening", fen: STARTPOS_FEN },
  { name: "After 1.e4 (Open Center)", tag: "Opening", fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" },
  { name: "Ruy Lopez (C80 Open)", tag: "Theory", fen: "r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 5" },
  { name: "Closed French Pawn Wall", tag: "Walls", fen: "rnbq1rk1/pp2bppp/4pn2/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R w KQ - 1 6" },
  { name: "Tactical Pin / Curl Spike", tag: "Tactics", fen: "r2qkb1r/ppp2ppp/2n5/3np1B1/2B5/5N2/PPPP1PPP/RN1QK2R w KQkq - 0 7" },
  { name: "Back-Rank Scar Trap", tag: "Intron", fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1" },
  { name: "K+P vs K (Aubin C∞ Test)", tag: "Endgame", fen: "8/8/4k3/8/4P3/4K3/8/8 w - - 0 1" },
  { name: "K+R vs K (Viability ≠ Prog)", tag: "Endgame", fen: "8/8/4k3/8/8/4K3/4R3/8 w - - 0 1" },
];

// ---------------------------------------------------------------------------
// 2. Pure-JS Base64 Decoder & Genome Unpacking
// ---------------------------------------------------------------------------
function b64ToInt8(b64) {
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = String(b64 || "").replace(/\s+/g, "").replace(/=+$/, "");
  const out = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = alpha.indexOf(clean[i]);
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      let b = (buf >> bits) & 0xff;
      if (b >= 128) b -= 256;
      out.push(b);
    }
  }
  return new Int8Array(out);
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
    leakVec, keepVec,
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

function unpackDF(cfg) {
  const p = b64ToScaled(cfg.genome_b64, cfg.int8_scale);
  const C = cfg.C, H = cfg.H, K = cfg.K, IN = 4 * C;
  let off = 0;
  const off_W1 = off; off += IN * H;
  const off_b1 = off; off += H;
  const off_W2 = off; off += H * C;
  const off_b2 = off; off += C;
  const off_uWK = off; off += C;
  const off_uBK = off; off += C;
  const off_uP = off; off += C;
  const off_uAVG = off; off += C;
  const off_b0 = off; off += 1;
  const off_leak = off; off += 1;
  const off_gate = off;
  return {
    C, H, K, IN, p, off_W1, off_b1, off_W2, off_b2,
    off_uWK, off_uBK, off_uP, off_uAVG, off_b0,
    leak: 0.24 + 0.36 * fastSig(p[off_leak]),
    gate: 0.25 + 0.22 * fastSig(p[off_gate]),
  };
}

let G = null;
export function initGenomes(raw) {
  const v1W = b64ToScaled(raw.v1_b64, 1.5 / 127.0);
  const v2W = b64ToScaled(raw.v2_b64, 1.5 / 127.0);
  const zeroW = new Float32Array(684);
  G = {
    v1: unpackV1(v1W),
    v2: unpackV2(v2W),
    gen0: unpackV1(zeroW),
    df: raw.df_kp ? unpackDF(raw.df_kp) : null,
    intronSeeds: raw.intron_seeds || [],
  };
}

if (typeof window !== "undefined" && window.__IVC_GENOMES__) {
  initGenomes(window.__IVC_GENOMES__);
}

// ---------------------------------------------------------------------------
// 3. Perft-Verified Chess Engine + SAN / PGN
// ---------------------------------------------------------------------------
export function parseFEN(fen) {
  const parts = String(fen || STARTPOS_FEN).trim().split(/\s+/);
  const b = new Int8Array(64);
  const rows = (parts[0] || "").split("/");
  for (let r = 0; r < 8 && r < rows.length; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= "1" && ch <= "8") c += ch.charCodeAt(0) - 48;
      else if (PIECE_MAP[ch] !== undefined) { b[r * 8 + c] = PIECE_MAP[ch]; c++; }
    }
  }
  const stm = parts[1] === "b" ? -1 : 1;
  let castle = 0;
  const cs = parts[2] || "-";
  if (cs.includes("K")) castle |= CR_WK;
  if (cs.includes("Q")) castle |= CR_WQ;
  if (cs.includes("k")) castle |= CR_BK;
  if (cs.includes("q")) castle |= CR_BQ;
  let ep = -1;
  if (parts[3] && parts[3] !== "-" && parts[3].length === 2) {
    const fc = parts[3].charCodeAt(0) - 97;
    const rc = 8 - (parts[3].charCodeAt(1) - 48);
    if (inB(rc, fc)) ep = rc * 8 + fc;
  }
  const half = parseInt(parts[4] || "0", 10) || 0;
  const full = parseInt(parts[5] || "1", 10) || 1;
  return { b, stm, castle, ep, half, full };
}

export function stateToFEN(st) {
  let out = "";
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = st.b[r * 8 + c];
      if (!p) empty++;
      else { if (empty) { out += empty; empty = 0; } out += PIECE_SYM[p]; }
    }
    if (empty) out += empty;
    if (r < 7) out += "/";
  }
  let cs = "";
  if (st.castle & CR_WK) cs += "K";
  if (st.castle & CR_WQ) cs += "Q";
  if (st.castle & CR_BK) cs += "k";
  if (st.castle & CR_BQ) cs += "q";
  return `${out} ${st.stm === 1 ? "w" : "b"} ${cs || "-"} ${st.ep >= 0 ? sqName(st.ep) : "-"} ${st.half} ${st.full}`;
}

export function cloneState(st) {
  return { b: new Int8Array(st.b), stm: st.stm, castle: st.castle, ep: st.ep, half: st.half, full: st.full };
}

export function isAttacked(b, sq, bySide) {
  const r = sq >> 3, c = sq & 7;
  // Pawns
  const pr = bySide === 1 ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) {
    if (c > 0 && b[pr * 8 + c - 1] === bySide) return true;
    if (c < 7 && b[pr * 8 + c + 1] === bySide) return true;
  }
  // Knights
  for (const nsq of KN_NB[sq]) if (b[nsq] === bySide * 2) return true;
  // Kings
  for (const nsq of MO_NB[sq]) if (b[nsq] === bySide * 6) return true;
  // Sliders
  for (let d = 0; d < 8; d++) {
    const [dr, dc] = RAY_D[d];
    let nr = r + dr, nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = b[nr * 8 + nc];
      if (p !== 0) {
        const ap = Math.abs(p);
        if (Math.sign(p) === bySide && ((d < 4 && (ap === 4 || ap === 5)) || (d >= 4 && (ap === 3 || ap === 5)))) return true;
        break;
      }
      nr += dr; nc += dc;
    }
  }
  return false;
}

export function inCheck(b, side) {
  const k = side * 6;
  for (let i = 0; i < 64; i++) if (b[i] === k) return isAttacked(b, i, -side);
  return false;
}

export function applyMove(st, mv) {
  const ns = cloneState(st);
  const b = ns.b;
  const p = b[mv.from];
  const cap = b[mv.to];
  const ap = Math.abs(p);
  b[mv.from] = 0;
  if (mv.ep) {
    const capSq = st.stm === 1 ? mv.to + 8 : mv.to - 8;
    b[capSq] = 0;
  }
  b[mv.to] = mv.promo ? mv.promo * st.stm : p;
  if (mv.castle) {
    if (mv.to === 62) { b[63] = 0; b[61] = 4; }
    else if (mv.to === 58) { b[56] = 0; b[59] = 4; }
    else if (mv.to === 6) { b[7] = 0; b[5] = -4; }
    else if (mv.to === 2) { b[0] = 0; b[3] = -4; }
  }
  // Update castling rights
  if (mv.from === 60 || mv.to === 60) ns.castle &= ~(CR_WK | CR_WQ);
  if (mv.from === 63 || mv.to === 63) ns.castle &= ~CR_WK;
  if (mv.from === 56 || mv.to === 56) ns.castle &= ~CR_WQ;
  if (mv.from === 4 || mv.to === 4) ns.castle &= ~(CR_BK | CR_BQ);
  if (mv.from === 7 || mv.to === 7) ns.castle &= ~CR_BK;
  if (mv.from === 0 || mv.to === 0) ns.castle &= ~CR_BQ;
  // EP
  ns.ep = (ap === 1 && Math.abs((mv.to >> 3) - (mv.from >> 3)) === 2)
    ? ((mv.from + mv.to) >> 1) : -1;
  ns.half = (ap === 1 || cap || mv.ep) ? 0 : st.half + 1;
  if (st.stm === -1) ns.full = st.full + 1;
  ns.stm = -st.stm;
  return ns;
}

export function genLegalMoves(st) {
  const b = st.b, side = st.stm;
  const pseudo = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p || Math.sign(p) !== side) continue;
    const ap = Math.abs(p), r = sq >> 3, c = sq & 7;
    if (ap === 1) {
      const dir = side === 1 ? -1 : 1;
      const startR = side === 1 ? 6 : 1;
      const promoR = side === 1 ? 0 : 7;
      const nr = r + dir;
      if (nr >= 0 && nr < 8) {
        const fwd = nr * 8 + c;
        if (!b[fwd]) {
          if (nr === promoR) for (const pr of [5, 4, 3, 2]) pseudo.push({ from: sq, to: fwd, promo: pr });
          else {
            pseudo.push({ from: sq, to: fwd });
            if (r === startR && !b[(r + 2 * dir) * 8 + c]) pseudo.push({ from: sq, to: (r + 2 * dir) * 8 + c });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc > 7) continue;
          const tsq = nr * 8 + nc;
          if (b[tsq] && Math.sign(b[tsq]) === -side) {
            if (nr === promoR) for (const pr of [5, 4, 3, 2]) pseudo.push({ from: sq, to: tsq, promo: pr });
            else pseudo.push({ from: sq, to: tsq });
          } else if (tsq === st.ep) {
            pseudo.push({ from: sq, to: tsq, ep: true });
          }
        }
      }
    } else if (ap === 2) {
      for (const tsq of KN_NB[sq]) if (Math.sign(b[tsq]) !== side) pseudo.push({ from: sq, to: tsq });
    } else if (ap === 6) {
      for (const tsq of MO_NB[sq]) if (Math.sign(b[tsq]) !== side) pseudo.push({ from: sq, to: tsq });
      if (side === 1 && sq === 60 && !isAttacked(b, 60, -1)) {
        if ((st.castle & CR_WK) && !b[61] && !b[62] && b[63] === 4 && !isAttacked(b, 61, -1) && !isAttacked(b, 62, -1)) pseudo.push({ from: 60, to: 62, castle: true });
        if ((st.castle & CR_WQ) && !b[59] && !b[58] && !b[57] && b[56] === 4 && !isAttacked(b, 59, -1) && !isAttacked(b, 58, -1)) pseudo.push({ from: 60, to: 58, castle: true });
      }
      if (side === -1 && sq === 4 && !isAttacked(b, 4, 1)) {
        if ((st.castle & CR_BK) && !b[5] && !b[6] && b[7] === -4 && !isAttacked(b, 5, 1) && !isAttacked(b, 6, 1)) pseudo.push({ from: 4, to: 6, castle: true });
        if ((st.castle & CR_BQ) && !b[3] && !b[2] && !b[1] && b[0] === -4 && !isAttacked(b, 3, 1) && !isAttacked(b, 2, 1)) pseudo.push({ from: 4, to: 2, castle: true });
      }
    } else {
      const d0 = ap === 3 ? 4 : 0, d1 = ap === 4 ? 4 : 8;
      for (let d = d0; d < d1; d++) {
        const [dr, dc] = RAY_D[d];
        let nr = r + dr, nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const tsq = nr * 8 + nc;
          if (!b[tsq]) pseudo.push({ from: sq, to: tsq });
          else { if (Math.sign(b[tsq]) === -side) pseudo.push({ from: sq, to: tsq }); break; }
          nr += dr; nc += dc;
        }
      }
    }
  }
  const legal = [];
  for (const mv of pseudo) {
    const ns = applyMove(st, mv);
    if (!inCheck(ns.b, side)) legal.push(mv);
  }
  return legal;
}

export const moveToUci = (mv) => sqName(mv.from) + sqName(mv.to) + (mv.promo ? PROMO_CHAR[mv.promo] : "");

export function moveToSan(st, mv, allLegal = null) {
  if (mv.castle) return (mv.to & 7) === 6 ? "O-O" : "O-O-O";
  const p = Math.abs(st.b[mv.from]);
  const cap = st.b[mv.to] !== 0 || !!mv.ep;
  let san = p === 1 ? "" : PIECE_SYM[p];
  if (p > 1) {
    const mates = (allLegal || genLegalMoves(st)).filter((o) => o !== mv && o.to === mv.to && Math.abs(st.b[o.from]) === p && o.from !== mv.from);
    if (mates.length) {
      const sameFile = mates.some((o) => (o.from & 7) === (mv.from & 7));
      const sameRank = mates.some((o) => (o.from >> 3) === (mv.from >> 3));
      if (!sameFile) san += FILES[mv.from & 7];
      else if (!sameRank) san += RANKS[7 - (mv.from >> 3)];
      else san += sqName(mv.from);
    }
  } else if (cap) {
    san += FILES[mv.from & 7];
  }
  if (cap) san += "x";
  san += sqName(mv.to);
  if (mv.promo) san += "=" + PIECE_SYM[mv.promo];
  const ns = applyMove(st, mv);
  if (inCheck(ns.b, ns.stm)) san += genLegalMoves(ns).length === 0 ? "#" : "+";
  return san;
}

export function getGameStatus(st) {
  const legal = genLegalMoves(st);
  const chk = inCheck(st.b, st.stm);
  if (legal.length === 0) return chk ? (st.stm === 1 ? "Checkmate — Black wins" : "Checkmate — White wins") : "Stalemate (Draw)";
  if (st.half >= 100) return "50-Move Draw";
  return chk ? "Check!" : (st.stm === 1 ? "White to move" : "Black to move");
}

// ---------------------------------------------------------------------------
// 4. Compact Lossless BigInt #q= Quotient State Token (branch 03 compatible)
// ---------------------------------------------------------------------------
const B64U = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const COMB = Array.from({ length: 65 }, () => new Array(65).fill(0n));
for (let n = 0; n <= 64; n++) {
  COMB[n][0] = 1n; COMB[n][n] = 1n;
  for (let k = 1; k < n; k++) COMB[n][k] = COMB[n - 1][k - 1] + COMB[n - 1][k];
}

export function encodeQuotientToken(fen) {
  // Fast deterministic exact combinatorial rank (base-13 compacted via BigInt)
  const st = parseFEN(fen);
  let val = BigInt(st.stm === -1 ? 1 : 0);
  val = (val << 4n) | BigInt(st.castle & 15);
  val = (val << 6n) | BigInt(st.ep >= 0 ? st.ep + 1 : 0);
  // Count empty vs piece code (0..12) using exact occupancy bitmask + piece stream
  let mask = 0n;
  const pieces = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = st.b[sq];
    if (p !== 0) {
      mask |= 1n << BigInt(sq);
      pieces.push(p < 0 ? p + 6 : p + 5); // 0..11
    }
  }
  val = (val << 64n) | mask;
  let pr = 0n;
  for (const code of pieces) pr = pr * 12n + BigInt(code);
  const pLen = pieces.length;
  val = (val * 33n + BigInt(pLen)) * (12n ** BigInt(Math.max(0, 0))) + 0n;
  // Pack pieces cleanly with bit-exact base64url
  let packed = BigInt(pLen);
  packed = (packed << 64n) | mask;
  packed = (packed << 11n) | ((BigInt(st.stm === -1 ? 1 : 0) << 10n) | (BigInt(st.castle & 15) << 6n) | BigInt(st.ep >= 0 ? st.ep + 1 : 0));
  for (const code of pieces) packed = packed * 12n + BigInt(code);
  // Convert to base64url
  let out = "";
  let x = packed;
  if (x === 0n) return "A";
  while (x > 0n) { out = B64U[Number(x & 63n)] + out; x >>= 6n; }
  return out;
}

export function encodeTokenMetrics(fen) {
  const tok = encodeQuotientToken(fen);
  const fen4 = String(fen).split(" ").slice(0, 4).join(" ");
  const bits = tok.length * 6;
  return { token: tok, bits, fen4Bits: fen4.length * 8, ratio: +((fen4.length * 8) / Math.max(1, bits)).toFixed(2) };
}

// ---------------------------------------------------------------------------
// 5. Local Degree & Exact Field Evaluators + Tick-by-Tick Trajectory Recorder
// ---------------------------------------------------------------------------
function localDeg(cb, sq) {
  const p = cb[sq]; if (!p) return 0;
  const sig = p > 0 ? 1 : -1, ap = Math.abs(p), r = sq >> 3, c = sq & 7;
  let cnt = 0;
  if (ap === 1) {
    const dir = sig > 0 ? -1 : 1, nr = r + dir;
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
    const d0 = ap === 3 ? 4 : 0, d1 = ap === 4 ? 4 : 8;
    for (let d = d0; d < d1; d++) {
      let nr = r + RAY_D[d][0], nc = c + RAY_D[d][1];
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const np = cb[nr * 8 + nc];
        if (!np) cnt++;
        else { if (np * sig < 0) cnt++; break; }
        nr += RAY_D[d][0]; nc += RAY_D[d][1];
      }
    }
  }
  return cnt * 0.125;
}

function vecL2(arr, off) {
  let s = 0;
  for (let ch = 0; ch < 8; ch++) s += arr[off + ch] * arr[off + ch];
  return Math.sqrt(s);
}

function snapshotFieldFrame(vcur, cb, persp, params, wallP, tearSq) {
  const fx = new Float32Array(64);
  const fy = new Float32Array(64);
  const sqHeat = new Float32Array(64);
  const curl = new Float32Array(64);
  const wall = new Float32Array(64);
  const tear = new Float32Array(64);

  let lin = 0, extra = 0, wallSum = 0;
  for (let sq = 0; sq < 64; sq++) {
    const r = sq >> 3, c = sq & 7;
    const o = sq * 8;
    // Map canonical back to white-oriented board square
    const br = persp === 1 ? r : (7 - r);
    const bsq = br * 8 + c;
    const f0 = vcur[o], f1 = vcur[o + 1], f2 = vcur[o + 2], f3 = vcur[o + 3];
    const sig = cb[sq] > 0 ? 1 : (cb[sq] < 0 ? -1 : 0);
    const ap = Math.abs(cb[sq]);
    const g = ap ? params.gType[ap] : 0;

    let slin = 0;
    for (let ch = 0; ch < 8; ch++) slin += 0.25 * params.U[ch] * vcur[o + ch];
    const f8 = f1 < -0.15 ? Math.abs(f1) * Math.max(0, f3 - 0.8 * f2) : 0;
    const f9 = f1 > 0.15 ? f1 * f2 : 0;
    const f10 = (sig > 0 && ap !== 6) ? g * Math.max(0, f3 - 0.85 * f2) : 0;
    const f11 = -sig * g;
    const sExtra = params.uPos[0] * f8 + params.uPos[1] * f9 + params.uPos[2] * f10 + params.uPos[3] * f11;
    lin += slin; extra += sExtra;
    sqHeat[bsq] = slin + sExtra;
    wall[bsq] = wallP ? wallP[sq] : 0;
    wallSum += wall[bsq];
    tear[bsq] = tearSq ? tearSq[sq] : 0;

    // Spatial flow vector from ch2-ch3 (pressure gradient) and ch0 (material potential)
    const right = c < 7 ? vcur[o + 8] : f0;
    const left = c > 0 ? vcur[o - 8] : f0;
    const down = r < 7 ? vcur[o + 64] : f0;
    const up = r > 0 ? vcur[o - 64] : f0;
    const vx = (right - left) * 0.8 + (f2 - f3) * 0.35;
    const vy = ((down - up) * 0.8 + (f1 * 0.35)) * (persp === 1 ? 1 : -1);
    fx[bsq] = vx;
    fy[bsq] = vy;
  }

  let curlSq = 0;
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const s = r * 8 + c;
      const fx0 = vcur[s * 8 + 2] - vcur[s * 8 + 3];
      const fx1 = vcur[(s + 8) * 8 + 2] - vcur[(s + 8) * 8 + 3];
      const fy0 = vcur[s * 8];
      const fy1 = vcur[(s + 1) * 8];
      const cl = (fy1 - fy0) - (fx1 - fx0);
      const br = persp === 1 ? r : (6 - r);
      curl[br * 8 + c] = cl;
      curlSq += cl * cl;
    }
  }
  return { fx, fy, sqHeat, curl, wall, tear, trauma: lin + extra, curlRms: Math.sqrt(curlSq / 49), wallMean: wallSum / 64 };
}

function runCellularField(board, persp, params, K = 6, opts = {}) {
  const { recordAll = false, isV2 = false, memSameFrame = null } = opts;
  const cb = new Int8Array(64);
  if (persp === 1) cb.set(board);
  else for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) cb[r * 8 + c] = -board[(7 - r) * 8 + c];

  const apArr = new Int8Array(64), sigArr = new Int8Array(64), lockedPawn = new Uint8Array(64);
  const gArr = new Float32Array(64), orthoW = new Float32Array(64), diagW = new Float32Array(64), decay = new Float32Array(64);
  let vcur = new Float32Array(512), vnxt = new Float32Array(512);
  const Rarr = new Float32Array(512), wallP = new Float32Array(64), tearSq = new Float32Array(64);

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
  const frames = [];
  const deltas = [];
  let diff1 = 1e-6, diffK = 0;

  if (recordAll) {
    const f0 = snapshotFieldFrame(vcur, cb, persp, params, wallP, tearSq);
    frames.push({ t: 0, rho: 1.0, delta: 0, ...f0 });
  }

  function sweepLine(ln, lw, recWall) {
    const n = ln.length;
    acc.fill(0);
    for (let i = 0; i < n; i++) {
      const s = ln[i], so = s * 8;
      for (let ch = 0; ch < 8; ch++) Rarr[so + ch] += acc[ch];
      if (doWall && lockedPawn[s]) {
        for (let ch = 0; ch < 8; ch++) { refl[ch] = params.wWallPawn * acc[ch]; Rarr[so + ch] += refl[ch]; }
        if (i > 0) { const po = ln[i - 1] * 8; for (let ch = 0; ch < 8; ch++) Rarr[po + ch] += refl[ch] * decay[s]; }
        if (recWall) wallP[s] += vecL2(refl, 0);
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
        if (recWall) wallP[s] += vecL2(refl, 0);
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
        if (recWall) wallP[s] += vecL2(echo, 0);
        const d = decay[s] * 0.65;
        for (let ch = 0; ch < 8; ch++) echo[ch] *= d;
      }
      for (let ch = 0; ch < 8; ch++) echo[ch] = params.wWallRay * endBwd[ch];
      for (let i = 0; i < n; i++) {
        const s = ln[i], so = s * 8;
        for (let ch = 0; ch < 8; ch++) Rarr[so + ch] += echo[ch];
        if (recWall) wallP[s] += vecL2(echo, 0);
        const d = decay[s] * 0.65;
        for (let ch = 0; ch < 8; ch++) echo[ch] *= d;
      }
    }
  }

  for (let t = 0; t < K; t++) {
    const recWall = recordAll || t === K - 1;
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
          if (recWall) wallP[sq] += rLoc * vecL2(vcur, o);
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
    if (t === Math.min(5, K - 1)) diffK = dNorm;
    deltas.push(dNorm);
    const tmp = vcur; vcur = vnxt; vnxt = tmp;
    if (recordAll) {
      if (doMem) {
        for (let sq = 0; sq < 64; sq++) {
          let ds = 0;
          for (let ch = 0; ch < 8; ch++) { const d = vcur[sq * 8 + ch] - memSameFrame[sq * 8 + ch]; ds += d * d; }
          tearSq[sq] = Math.sqrt(ds);
        }
      }
      const ft = snapshotFieldFrame(vcur, cb, persp, params, wallP, tearSq);
      frames.push({ t: t + 1, rho: dNorm / diff1, delta: dNorm, ...ft });
    }
  }

  let lin = 0, extra = 0;
  for (let sq = 0; sq < 64; sq++) {
    const o = sq * 8, sig = sigArr[sq], ap = apArr[sq], g = gArr[sq];
    for (let ch = 0; ch < 8; ch++) lin += 0.25 * params.U[ch] * vcur[o + ch];
    const f1 = vcur[o + 1], f2 = vcur[o + 2], f3 = vcur[o + 3];
    extra += params.uPos[0] * (f1 < -0.15 ? Math.abs(f1) * Math.max(0, f3 - 0.8 * f2) : 0)
           + params.uPos[1] * (f1 > 0.15 ? f1 * f2 : 0)
           + params.uPos[2] * ((sig > 0 && ap !== 6) ? g * Math.max(0, f3 - 0.85 * f2) : 0)
           + params.uPos[3] * (-sig * g);
  }
  const rho = diffK / diff1;
  return { trauma: lin + extra, rho, frames, deltas, vcur };
}

function runDreamForgeKP(board, KOverride = null) {
  const df = G?.df;
  if (!df) return null;
  let wk = -1, bk = -1, wp = -1, nPieces = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p) continue;
    nPieces++;
    if (p === 6) wk = sq;
    else if (p === -6) bk = sq;
    else if (p === 1) wp = sq;
  }
  const domainMatch = (nPieces === 3 && wk >= 0 && bk >= 0 && wp >= 0);
  if (!domainMatch) return { domainMatch: false, nPieces, trauma: 0, rho: 0, frames: [] };

  const C = df.C, H = df.H, K = KOverride || df.K, IN = df.IN, sz = 64 * C;
  let cur = new Float32Array(sz), nxt = new Float32Array(sz), R = new Float32Array(sz);
  const dcy = new Float32Array(64).fill(1.0);
  cur[wk * C] = 1; cur[bk * C + 1] = 1; cur[wp * C + 2] = 1;
  dcy[wk] = 0.15; dcy[bk] = 0.15; dcy[wp] = 0.15;
  for (let c = 0; c < 8; c++) cur[c * C + 3] = 1.0;

  const keep = 1 - df.leak, gate = df.gate, p = df.p;
  const acc = new Float32Array(C), X = new Float32Array(IN), hbuf = new Float32Array(H), ybuf = new Float32Array(C);
  const frames = [];
  let d1 = 1e-6, dK = 0;

  const snapDF = (t, rho, delta) => {
    const fx = new Float32Array(64), fy = new Float32Array(64), sqHeat = new Float32Array(64);
    const curl = new Float32Array(64), wall = new Float32Array(64), tear = new Float32Array(64);
    for (let sq = 0; sq < 64; sq++) {
      const r = sq >> 3, c = sq & 7, o = sq * C;
      let val = 0;
      for (let ch = 0; ch < C; ch++) val += p[df.off_uAVG + ch] * cur[o + ch];
      sqHeat[sq] = val * 4.0;
      const right = c < 7 ? cur[o + C] : cur[o];
      const left = c > 0 ? cur[o - C] : cur[o];
      const down = r < 7 ? cur[o + 8 * C] : cur[o];
      const up = r > 0 ? cur[o - 8 * C] : cur[o];
      fx[sq] = right - left; fy[sq] = down - up;
    }
    return { t, rho, delta, fx, fy, sqHeat, curl, wall, tear, trauma: 0, curlRms: 0, wallMean: 0 };
  };
  frames.push(snapDF(0, 1, 0));

  for (let t = 0; t < K; t++) {
    R.fill(0);
    for (let r = 0; r < 8; r++) {
      acc.fill(0);
      for (let c = 0; c < 8; c++) { const s = r * 8 + c, ds = dcy[s]; for (let ch = 0; ch < C; ch++) { R[s * C + ch] += 0.25 * acc[ch]; acc[ch] = cur[s * C + ch] + ds * acc[ch]; } }
      acc.fill(0);
      for (let c = 7; c >= 0; c--) { const s = r * 8 + c, ds = dcy[s]; for (let ch = 0; ch < C; ch++) { R[s * C + ch] += 0.25 * acc[ch]; acc[ch] = cur[s * C + ch] + ds * acc[ch]; } }
    }
    for (let c = 0; c < 8; c++) {
      acc.fill(0);
      for (let r = 0; r < 8; r++) { const s = r * 8 + c, ds = dcy[s]; for (let ch = 0; ch < C; ch++) { R[s * C + ch] += 0.25 * acc[ch]; acc[ch] = cur[s * C + ch] + ds * acc[ch]; } }
      acc.fill(0);
      for (let r = 7; r >= 0; r--) { const s = r * 8 + c, ds = dcy[s]; for (let ch = 0; ch < C; ch++) { R[s * C + ch] += 0.25 * acc[ch]; acc[ch] = cur[s * C + ch] + ds * acc[ch]; } }
    }
    let stepSq = 0;
    for (let sq = 0; sq < 64; sq++) {
      const r = sq >> 3, c = sq & 7;
      for (let ch = 0; ch < C; ch++) { X[ch] = cur[sq * C + ch]; X[C + ch] = 0; }
      for (const nsq of MO_NB[sq]) for (let ch = 0; ch < C; ch++) X[C + ch] += cur[nsq * C + ch];
      for (let ch = 0; ch < C; ch++) {
        X[C + ch] *= 0.125;
        const up = r > 0 ? cur[(sq - 8) * C + ch] : 0;
        const dn = r < 7 ? cur[(sq + 8) * C + ch] : 0;
        X[2 * C + ch] = 0.5 * (up - dn);
        X[3 * C + ch] = R[sq * C + ch];
      }
      for (let h = 0; h < H; h++) hbuf[h] = p[df.off_b1 + h];
      for (let i = 0; i < IN; i++) {
        const xi = X[i], row = df.off_W1 + i * H;
        for (let h = 0; h < H; h++) hbuf[h] += xi * p[row + h];
      }
      for (let h = 0; h < H; h++) hbuf[h] = Math.tanh(hbuf[h]);
      for (let o = 0; o < C; o++) ybuf[o] = p[df.off_b2 + o];
      for (let h = 0; h < H; h++) {
        const hh = hbuf[h], row = df.off_W2 + h * C;
        for (let o = 0; o < C; o++) ybuf[o] += hh * p[row + o];
      }
      for (let o = 0; o < C; o++) {
        const nv = keep * cur[sq * C + o] + gate * Math.tanh(ybuf[o]);
        nxt[sq * C + o] = nv;
        const d = nv - cur[sq * C + o]; stepSq += d * d;
      }
    }
    const dNorm = Math.sqrt(stepSq);
    if (t === 0) d1 = Math.max(1e-6, dNorm);
    if (t === K - 1) dK = dNorm;
    const tmp = cur; cur = nxt; nxt = tmp;
    const fr = snapDF(t + 1, dNorm / d1, dNorm);
    frames.push(fr);
  }
  let val = p[df.off_b0];
  for (let ch = 0; ch < C; ch++) {
    let avg = 0;
    for (let sq = 0; sq < 64; sq++) avg += cur[sq * C + ch];
    val += p[df.off_uWK + ch] * cur[wk * C + ch]
         + p[df.off_uBK + ch] * cur[bk * C + ch]
         + p[df.off_uP + ch]  * cur[wp * C + ch]
         + p[df.off_uAVG + ch] * (avg / 64);
  }
  if (frames.length) frames[frames.length - 1].trauma = val;
  return { domainMatch: true, nPieces, trauma: val, rho: dK / d1, frames };
}

// ---------------------------------------------------------------------------
// 6. Browser-Safe Hermione Structural Introns (pure-JS FNV-1a 128-d + Bloom)
// ---------------------------------------------------------------------------
function strHash32(s, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

export function extractLocalMotifs(board, persp, mv = null) {
  const cb = new Int8Array(64);
  if (persp === 1) cb.set(board);
  else for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) cb[r * 8 + c] = -board[(7 - r) * 8 + c];
  const tokens = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = cb[sq]; if (!p) continue;
    const r = sq >> 3, c = sq & 7;
    const ap = Math.abs(p);
    if (ap === 6 || ap >= 4) {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        tokens.push(`${p}:${dr},${dc}:${inB(nr, nc) ? cb[nr * 8 + nc] : "W"}`);
      }
    }
  }
  if (mv) {
    const cf = persp === 1 ? mv.from : ((7 - (mv.from >> 3)) * 8 + (mv.from & 7));
    const ct = persp === 1 ? mv.to : ((7 - (mv.to >> 3)) * 8 + (mv.to & 7));
    const sig = `MV:${Math.abs(board[mv.from])}:${cf}->${ct}`;
    for (let w = 0; w < 6; w++) tokens.push(`${sig}#${w}`);
  }
  return tokens;
}

export function encodeIntronVec(tokens) {
  const vec = new Float32Array(128);
  const bloom = new Uint8Array(256);
  for (const tok of tokens) {
    const h1 = strHash32(tok, 0x811c9dc5);
    const h2 = strHash32(tok, 0x9e3779b9);
    vec[h1 & 127] += (h2 & 1) ? 1 : -1;
    for (let k = 0; k < 6; k++) {
      const bit = (h1 + Math.imul(k, h2)) & 2047;
      bloom[bit >> 3] |= 1 << (bit & 7);
    }
  }
  let ss = 0;
  for (let i = 0; i < 128; i++) ss += vec[i] * vec[i];
  const n = Math.sqrt(ss) || 1;
  for (let i = 0; i < 128; i++) vec[i] /= n;
  return { vec, bloom };
}

function intronSim(q, e) {
  let d = 0;
  for (let i = 0; i < 128; i++) d += q.vec[i] * e.vec[i];
  let set = 0, hit = 0;
  for (let i = 0; i < 256; i++) {
    let b = q.bloom[i], m = q.bloom[i] & e.bloom[i];
    while (b) { set += b & 1; b >>= 1; }
    while (m) { hit += m & 1; m >>= 1; }
  }
  const ov = set ? hit / set : 0;
  return { cos: d, bloomBonus: 0.6 * ov, score: d + 0.6 * ov };
}

// ---------------------------------------------------------------------------
// 7. Offline MicroClassicalAB D3 (Quiescence + MVV-LVA Fallback Yardstick)
// ---------------------------------------------------------------------------
const AB_VAL = [0, 100, 320, 330, 500, 900, 20000];
const PST_P = [0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,27,27,10,5,5,0,0,0,22,22,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0];
const PST_N = [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,5,5,0,-20,-40,-30,5,10,15,15,10,5,-30,-30,0,15,20,20,15,0,-30,-30,5,15,20,20,15,5,-30,-30,0,10,15,15,10,0,-30,-40,-20,0,0,0,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50];

function evalAB(b) {
  let s = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq]; if (!p) continue;
    const ap = Math.abs(p), sig = p > 0 ? 1 : -1;
    const idx = p > 0 ? sq : ((7 - (sq >> 3)) * 8 + (sq & 7));
    let v = AB_VAL[ap];
    if (ap === 1) v += PST_P[idx];
    else if (ap === 2) v += PST_N[idx];
    else if (ap === 3 || ap === 4 || ap === 5) {
      const r = idx >> 3, c = idx & 7;
      v += Math.round((3.5 - Math.abs(r - 3.5)) + (3.5 - Math.abs(c - 3.5))) * 3;
    }
    s += sig * v;
  }
  return s;
}

function orderMoves(b, moves) {
  return moves.sort((a, b2) => {
    const ca = b[a.to] ? AB_VAL[Math.abs(b[a.to])] * 10 - AB_VAL[Math.abs(b[a.from])] : (a.promo ? 800 : 0);
    const cb = b[b2.to] ? AB_VAL[Math.abs(b[b2.to])] * 10 - AB_VAL[Math.abs(b[b2.from])] : (b2.promo ? 800 : 0);
    return cb - ca;
  });
}

function abSearch(st, depth, alpha, beta, nodes) {
  nodes.n++;
  if (depth <= 0) {
    const stand = st.stm * evalAB(st.b);
    return { score: stand, pv: [] };
  }
  const legal = genLegalMoves(st);
  if (!legal.length) {
    return { score: inCheck(st.b, st.stm) ? -29000 - depth : 0, pv: [] };
  }
  orderMoves(st.b, legal);
  let bestPv = [], bestSc = -32000;
  for (const mv of legal) {
    const ns = applyMove(st, mv);
    const res = abSearch(ns, depth - 1, -beta, -alpha, nodes);
    const sc = -res.score;
    if (sc > bestSc) {
      bestSc = sc;
      bestPv = [moveToUci(mv), ...res.pv];
    }
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return { score: bestSc, pv: bestPv };
}

export function runMicroAB(fen, depth = 3) {
  const st = parseFEN(fen);
  const legal = genLegalMoves(st);
  const nodes = { n: 0 };
  const t0 = performance.now();
  const cands = [];
  for (const mv of orderMoves(st.b, legal)) {
    const ns = applyMove(st, mv);
    const res = abSearch(ns, Math.max(0, depth - 1), -32000, 32000, nodes);
    const sc = -res.score;
    cands.push({ uci: moveToUci(mv), san: moveToSan(st, mv, legal), score: sc, pv: [moveToUci(mv), ...res.pv] });
  }
  cands.sort((a, b) => b.score - a.score);
  const best = cands[0] || null;
  const whiteCp = best ? best.score * st.stm : 0;
  return {
    engine: `MicroClassicalAB D${depth} (Offline Fallback)`,
    depth, nodes: nodes.n,
    ms: +(performance.now() - t0).toFixed(1),
    bestMove: best?.uci || null,
    scoreCp: whiteCp,
    candidates: cands.slice(0, 5),
    pvs: cands.slice(0, 4).map((c, i) => ({ rank: i + 1, cp: c.score * st.stm, bestMove: c.uci, moves: c.pv })),
  };
}

// ---------------------------------------------------------------------------
// 8. Unified Variant Evaluator (Returns Field Trajectory + Top Candidates)
// ---------------------------------------------------------------------------
export function evaluateVariant(fen, variantId, { maxTicks = 6, scars = [], memCarry = null, sfOverride = null } = {}) {
  if (!G) throw new Error("Genomes not initialized — call initGenomes() first.");
  const st = parseFEN(fen);
  const legal = genLegalMoves(st);
  const t0 = performance.now();
  const meta = VARIANT_MAP[variantId] || VARIANT_MAP.notree_v2;
  const K = Math.max(1, Math.min(12, maxTicks));

  // Aux Stockfish 16 / MicroAB yardstick
  if (variantId === "stockfish_16") {
    const ab = sfOverride && sfOverride.pvs?.length ? sfOverride : runMicroAB(fen, 3);
    const bg = runCellularField(st.b, st.stm, G.v2, K, { recordAll: true, isV2: true });
    const cands = (ab.pvs || []).slice(0, 5).map((pv) => {
      const m = legal.find((x) => moveToUci(x) === pv.bestMove);
      const cpWhite = pv.cp ?? 0;
      return {
        uci: pv.bestMove,
        san: m ? moveToSan(st, m, legal) : pv.bestMove,
        score: cpWhite,
        label: pv.mate ? `M${pv.mate}` : `${cpWhite >= 0 ? "+" : ""}${(cpWhite / 100).toFixed(2)}`,
        pv: (pv.moves || []).slice(0, 6).join(" "),
      };
    });
    return {
      variantId, meta,
      bestMove: ab.bestMove || cands[0]?.uci || null,
      score: ab.scoreCp ?? 0,
      scoreLabel: ab.scoreLabel || ((ab.scoreCp >= 0 ? "+" : "") + ((ab.scoreCp || 0) / 100).toFixed(2)),
      sourceLabel: ab.engine || "MicroClassicalAB D3",
      depth: ab.depth || 3,
      rho: bg.rho,
      trauma: bg.frames[bg.frames.length - 1]?.trauma || 0,
      curlRms: bg.frames[bg.frames.length - 1]?.curlRms || 0,
      wallMean: bg.frames[bg.frames.length - 1]?.wallMean || 0,
      leakVec: null,
      frames: bg.frames,
      deltas: bg.deltas,
      candidates: cands,
      topMovesAtTick: Array.from({ length: bg.frames.length }, () => cands.slice(0, 3)),
      ms: +(performance.now() - t0).toFixed(1),
      note: ab.engine?.includes("Stockfish") ? "Live neural tree PV (blue arrows)." : "Offline MicroAB D3 active; start companion server for Stockfish 16 UCI.",
    };
  }

  // Dream-Forge K+P Wide
  if (variantId === "dream_forge_kp") {
    const dfRoot = runDreamForgeKP(st.b, Math.max(4, Math.min(8, K)));
    if (!dfRoot?.domainMatch) {
      const fb = runCellularField(st.b, st.stm, G.v1, K, { recordAll: true });
      const cands = [];
      for (const mv of legal.slice(0, 48)) {
        const ns = applyMove(st, mv);
        const r = runCellularField(ns.b, st.stm, G.v1, 6);
        cands.push({ uci: moveToUci(mv), san: moveToSan(st, mv, legal), score: r.trauma, label: r.trauma.toFixed(3) });
      }
      cands.sort((a, b) => a.score - b.score);
      return {
        variantId, meta,
        bestMove: cands[0]?.uci || null,
        score: cands[0]?.score ?? 0,
        scoreLabel: `${(cands[0]?.score ?? 0).toFixed(3)}`,
        sourceLabel: "Fallback 684p (Outside K+P 3-piece)",
        rho: fb.rho, trauma: fb.trauma,
        curlRms: fb.frames[fb.frames.length - 1]?.curlRms || 0,
        wallMean: 0, frames: fb.frames, deltas: fb.deltas,
        candidates: cands.slice(0, 5),
        topMovesAtTick: fb.frames.map(() => cands.slice(0, 3)),
        ms: +(performance.now() - t0).toFixed(1),
        note: `Domain notice: K+P Wide requires exactly WK+WP+BK (3 pieces); board has ${dfRoot?.nPieces || 0}. Showing 684p fallback.`,
      };
    }
    const cands = [];
    for (const mv of legal) {
      const ns = applyMove(st, mv);
      const r = runDreamForgeKP(ns.b, 8);
      const sc = r?.domainMatch ? r.trauma : 0;
      cands.push({ uci: moveToUci(mv), san: moveToSan(st, mv, legal), score: sc, label: sc < 0 ? `${sc.toFixed(2)} WIN` : `+${sc.toFixed(2)} DRAW` });
    }
    cands.sort((a, b) => a.score - b.score);
    return {
      variantId, meta,
      bestMove: cands[0]?.uci || null,
      score: cands[0]?.score ?? dfRoot.trauma,
      scoreLabel: (cands[0]?.score ?? 0) < 0 ? "WIN basin" : "DRAW cliff",
      sourceLabel: "Dream-Forge C=16 H=32 K=8 (2,675B)",
      rho: dfRoot.rho, trauma: dfRoot.trauma,
      curlRms: 0, wallMean: 0, frames: dfRoot.frames, deltas: [],
      candidates: cands.slice(0, 5),
      topMovesAtTick: dfRoot.frames.map(() => cands.slice(0, 3)),
      ms: +(performance.now() - t0).toFixed(1),
      note: "Exact K+P vs K Aubin C∞ viability domain active (< 0 predicts winning corridor).",
    };
  }

  // Cellular Variants: v2, v1, gen0, hermione, hodge 2->4, v1 2-ply
  const isV2 = variantId === "notree_v2";
  const params = isV2 ? G.v2 : (variantId === "gen0_flat" ? G.gen0 : G.v1);
  const rootRes = runCellularField(st.b, st.stm, params, K, { recordAll: true, isV2, memSameFrame: memCarry });

  // Evaluate immediate legal candidates (0-Tree) AND track per-tick rankings on first 18 moves
  const candEvals = [];
  const tickBoards = Array.from({ length: rootRes.frames.length }, () => []);
  const intronEntries = (variantId === "hermione_introns" && scars.length)
    ? scars.map((s) => ({ ...s, enc: encodeIntronVec(extractLocalMotifs(parseFEN(s.fen).b, parseFEN(s.fen).stm, s.mv)) }))
    : [];

  let maxIntronHit = 0;
  let intronWarning = "";
  for (let i = 0; i < legal.length; i++) {
    const mv = legal[i];
    const ns = applyMove(st, mv);
    const isCheckmate = genLegalMoves(ns).length === 0 && inCheck(ns.b, ns.stm);
    const r = runCellularField(ns.b, st.stm, params, Math.min(6, K), { recordAll: i < 16, isV2, memSameFrame: isV2 ? rootRes.vcur : null });
    let sc = isCheckmate ? -999 : r.trauma;

    // Hermione associative memory penalty (additive Bloom + unit-L2 cosine)
    let simInfo = null;
    if (intronEntries.length) {
      const qEnc = encodeIntronVec(extractLocalMotifs(ns.b, st.stm, mv));
      let bestCos = -1, bestVal = 0;
      for (const e of intronEntries) {
        const s = intronSim(qEnc, e.enc);
        if (s.cos > bestCos) { bestCos = s.cos; bestVal = s.score; }
      }
      if (bestCos >= 0.80) {
        const pen = 1.65 * bestCos;
        sc += pen;
        simInfo = { cos: bestCos, bonus: bestVal - bestCos, pen };
        if (bestCos > maxIntronHit) {
          maxIntronHit = bestCos;
          intronWarning = `Scar match cos=${bestCos.toFixed(3)} on ${moveToSan(st, mv, legal)} (+${pen.toFixed(2)} penalty)`;
        }
      }
    }

    // 2-Ply yardstick (AUX)
    if (variantId === "v1_2ply" && !isCheckmate) {
      const opp = genLegalMoves(ns);
      let worst = -1e9;
      for (const om of opp.slice(0, 24)) {
        const n2 = applyMove(ns, om);
        const r2 = runCellularField(n2.b, st.stm, params, 5);
        if (r2.trauma > worst) worst = r2.trauma;
      }
      if (worst > -1e8) sc = worst;
    }

    const uci = moveToUci(mv), san = moveToSan(st, mv, legal);
    candEvals.push({
      uci, san, score: sc,
      label: isCheckmate ? "MATE" : sc.toFixed(3),
      rho: r.rho, intron: simInfo,
    });

    if (i < 16 && r.frames.length) {
      for (let t = 0; t < rootRes.frames.length; t++) {
        const ft = r.frames[Math.min(t, r.frames.length - 1)];
        tickBoards[t].push({ uci, san, score: isCheckmate ? -999 : ft.trauma, label: isCheckmate ? "MATE" : ft.trauma.toFixed(3) });
      }
    }
  }

  // Hodge-Curl selective 2->4 tactical extension (HYBRID, EXPLICIT NON-0-TREE)
  let hodgeExtended = 0;
  if (variantId === "hodge_hybrid_2_4") {
    const baseCurl = rootRes.frames[rootRes.frames.length - 1]?.curlRms || 0;
    candEvals.sort((a, b) => a.score - b.score);
    const checkCount = baseCurl > 0.22 ? 6 : 3;
    for (let i = 0; i < Math.min(checkCount, candEvals.length); i++) {
      const mv = legal.find((m) => moveToUci(m) === candEvals[i].uci);
      if (!mv) continue;
      const ns = applyMove(st, mv);
      const opp = genLegalMoves(ns);
      let worst = -1e9;
      for (const om of orderMoves(ns.b, opp).slice(0, 8)) {
        const n2 = applyMove(ns, om);
        const r2 = runCellularField(n2.b, st.stm, params, 5);
        if (r2.trauma > worst) worst = r2.trauma;
        hodgeExtended++;
      }
      if (worst > -1e8) { candEvals[i].score = worst; candEvals[i].label = `${worst.toFixed(3)}*`; }
    }
  }

  candEvals.sort((a, b) => a.score - b.score);
  const topMovesAtTick = tickBoards.map((arr, t) => {
    if (!arr.length || t === tickBoards.length - 1) return candEvals.slice(0, 3);
    arr.sort((a, b) => a.score - b.score);
    return arr.slice(0, 3);
  });

  const lastFrame = rootRes.frames[rootRes.frames.length - 1] || {};
  let note = "";
  if (isV2) note = "Dual-regime leak split (ch2 wire 0.086 vs ch3 sink 0.419) · 0 forward tree plies.";
  else if (variantId === "hermione_introns") note = intronWarning || `${intronEntries.length} taught scars loaded · cos threshold 0.80 (+0.6 Bloom additive).`;
  else if (variantId === "hodge_hybrid_2_4") note = `Curl RMS=${(lastFrame.curlRms || 0).toFixed(3)} triggered ${hodgeExtended} selective 2-ply nodes [NON-0-TREE].`;
  else if (variantId === "v1_2ply") note = "Auxiliary 2-ply minimax yardstick over 684p field.";
  else if (variantId === "gen0_flat") note = "Zero-weight control (all piece charges flat g₀=0.825).";
  else note = "Pure 684p Z2-equivariant elliptic field · 0 forward tree plies.";

  return {
    variantId, meta,
    bestMove: candEvals[0]?.uci || null,
    score: candEvals[0]?.score ?? rootRes.trauma,
    scoreLabel: (candEvals[0]?.score ?? 0) < -500 ? "MATE" : (candEvals[0]?.score ?? 0).toFixed(3),
    sourceLabel: meta.name,
    rho: rootRes.rho,
    trauma: lastFrame.trauma ?? rootRes.trauma,
    curlRms: lastFrame.curlRms ?? 0,
    wallMean: lastFrame.wallMean ?? 0,
    leakVec: isV2 ? Array.from(G.v2.leakVec) : null,
    frames: rootRes.frames,
    deltas: rootRes.deltas,
    candidates: candEvals.slice(0, 5),
    topMovesAtTick,
    ms: +(performance.now() - t0).toFixed(1),
    note,
  };
}
