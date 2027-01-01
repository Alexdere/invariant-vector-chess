#!/usr/bin/env node
/**
 * notree_core/operators/m1_gated_introns.mjs
 * PIN-06 / PARK-04 — Ray-Gated Hermione Structural Introns
 * Regime: [CORE + ASSOCIATIVE MEMORY · 0-TREE]
 *
 * Addresses PARK-04 (ungated local-motif Hermione introns triggering 18/18
 * false-alarm "phantom scars" on non-local blocker controls) by pairing
 * Hermione's Z2-canonical 128-d motif + 256-B Bloom recall with a strictly
 * 0-Tree static Causal Attack-Sheaf / Ray-Transmission Gate
 * (`computeZeroTreeCausalHazard(postBoard, moverSide)`).
 *
 * Strict 0-Tree invariant:
 *   - Inspects ONLY the static post-move board `postBoard` (`0` forward plies).
 *   - NEVER calls `genLegalMoves` on `postBoard` to look ahead at opponent replies.
 *   - Computes static geometric ray-transmission, pawn/knight/king attack &
 *     defender counts, and flight-square counts directly on `postBoard`.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  VERIFIED_TRAP_SUITE,
  HermioneStructuralIntronStore,
  extractMoveMotifs,
  encodeMotifs,
} from "../../branches/10_eidola_bridge_and_bazaar_chips/hermione_structural_introns.mjs";
import {
  parseFENState,
  genLegalMoves,
  makeMoveInPlace,
  moveToUCI,
  evalPostMoveCp684p,
  inCheck,
  computeZobristHash,
} from "../../branches/10_eidola_bridge_and_bazaar_chips/pure_chess_core.mjs";
import {
  REGIMES,
  assertDomainAdapter,
  assertFieldOperator,
  runZeroTreeDecision,
} from "../contracts.mjs";

const DIM = 128;
const BLOOM_BYTES = 256;
const BLOOM_BITS = BLOOM_BYTES * 8;
const BLOOM_K = 6;
const BLOOM_BONUS = 0.6;
const ALPHA = 0.35;
const FAST_LR = 0.14;
const ANTIPARALLEL_LIMIT = -0.25;
const RECALL_THRESHOLD = 0.85;
const INTRON_STATS_BYTES = 32;
export const M1_INTRON_BYTES_PER_ENTRY = DIM * 4 + DIM * 4 + BLOOM_BYTES + INTRON_STATS_BYTES; // 1312 bytes

const KNIGHT_D = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING_D = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ORTHO_D = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG_D = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

export const CAUSAL_HAZARD_KEYS = Object.freeze([
  "backrank_or_mate_conduit",
  "en_prise_heavy",
  "knight_fork_nexus",
  "slider_skewer_line",
]);

export const TRAP_TYPE_TO_CAUSAL_KEY = Object.freeze({
  back_rank_mate: "backrank_or_mate_conduit",
  f7_mate: "backrank_or_mate_conduit",
  corner_mate: "backrank_or_mate_conduit",
  hanging_queen: "en_prise_heavy",
  hanging_rook: "en_prise_heavy",
  knight_fork: "knight_fork_nexus",
  skewer: "slider_skewer_line",
});

export function trapTypeToCausalKey(trapType) {
  return TRAP_TYPE_TO_CAUSAL_KEY[trapType] ?? "en_prise_heavy";
}

function blake2bHash(token) {
  return createHash("blake2b512").update(token, "utf8").digest();
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function l2Normalize(vec) {
  let ss = 0;
  for (let i = 0; i < vec.length; i++) ss += vec[i] * vec[i];
  const n = Math.sqrt(ss);
  if (n > 1e-12) {
    const inv = 1 / n;
    for (let i = 0; i < vec.length; i++) vec[i] *= inv;
  }
  return vec;
}

function bloomOverlap(bloom, uniqueTokens) {
  if (uniqueTokens.length === 0) return 0;
  let hits = 0;
  for (let i = 0; i < uniqueTokens.length; i++) {
    const h = blake2bHash("bl:" + uniqueTokens[i]);
    let ok = true;
    for (let k = 0; k < BLOOM_K; k++) {
      const bit = h.readUInt16LE(k * 2) % BLOOM_BITS;
      if ((bloom[bit >> 3] & (1 << (bit & 7))) === 0) {
        ok = false;
        break;
      }
    }
    if (ok) hits++;
  }
  return hits / uniqueTokens.length;
}

/**
 * Z2-canonicalize `postBoard` so `moverSide` is always `+1` (bottom ranks r=6,7)
 * and opponent is `-1` (top ranks r=0,1).
 */
function canonicalizeBoardForMover(postBoard, moverSide) {
  const cb = new Int8Array(64);
  if (moverSide === 1) {
    cb.set(postBoard);
  } else {
    for (let r = 0; r < 8; r++) {
      const sr = (7 - r) * 8;
      const dr = r * 8;
      for (let c = 0; c < 8; c++) cb[dr + c] = -postBoard[sr + c];
    }
  }
  return cb;
}

/**
 * Pure static geometric attacker/defender count on square `sq` by `bySide` (+1 or -1)
 * on canonical board `cb`. Does NOT perform any move generation or tree lookahead.
 */
function staticAttackProfile(cb, sq, bySide, opts = {}) {
  const r = sq >> 3;
  const c = sq & 7;
  const excludeSq = opts.excludeSq ?? -1;
  const excludeKing = Boolean(opts.excludeKing);

  let pawn = 0;
  let knight = 0;
  let bishop = 0;
  let rook = 0;
  let queen = 0;
  let orthoQueen = 0;
  let diagQueen = 0;
  let king = 0;

  // Pawn captures: +1 pawns sit at r+1 attacking upward; -1 pawns sit at r-1 attacking downward
  const pr = bySide === 1 ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) {
    if (c > 0 && pr * 8 + c - 1 !== excludeSq && cb[pr * 8 + c - 1] === bySide) pawn++;
    if (c < 7 && pr * 8 + c + 1 !== excludeSq && cb[pr * 8 + c + 1] === bySide) pawn++;
  }

  const kn = 2 * bySide;
  for (let i = 0; i < 8; i++) {
    const nr = r + KNIGHT_D[i][0];
    const nc = c + KNIGHT_D[i][1];
    if (inB(nr, nc)) {
      const nsq = nr * 8 + nc;
      if (nsq !== excludeSq && cb[nsq] === kn) knight++;
    }
  }

  if (!excludeKing) {
    const kg = 6 * bySide;
    for (let i = 0; i < 8; i++) {
      const nr = r + KING_D[i][0];
      const nc = c + KING_D[i][1];
      if (inB(nr, nc)) {
        const nsq = nr * 8 + nc;
        if (nsq !== excludeSq && cb[nsq] === kg) king++;
      }
    }
  }

  const rk = 4 * bySide;
  const bs = 3 * bySide;
  const qn = 5 * bySide;

  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_D[d][0];
    const dc = ORTHO_D[d][1];
    let nr = r + dr;
    let nc = c + dc;
    while (inB(nr, nc)) {
      const nsq = nr * 8 + nc;
      if (nsq === excludeSq) {
        nr += dr;
        nc += dc;
        continue;
      }
      const p = cb[nsq];
      if (p !== 0) {
        if (p === rk) rook++;
        else if (p === qn) {
          queen++;
          orthoQueen++;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  for (let d = 0; d < 4; d++) {
    const dr = DIAG_D[d][0];
    const dc = DIAG_D[d][1];
    let nr = r + dr;
    let nc = c + dc;
    while (inB(nr, nc)) {
      const nsq = nr * 8 + nc;
      if (nsq === excludeSq) {
        nr += dr;
        nc += dc;
        continue;
      }
      const p = cb[nsq];
      if (p !== 0) {
        if (p === bs) bishop++;
        else if (p === qn) {
          queen++;
          diagQueen++;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return {
    pawn,
    knight,
    bishop,
    rook,
    queen,
    orthoQueen,
    diagQueen,
    king,
    total: pawn + knight + bishop + rook + queen + king,
  };
}

function rayClearBetween(cb, sq1, sq2) {
  const r1 = sq1 >> 3;
  const c1 = sq1 & 7;
  const r2 = sq2 >> 3;
  const c2 = sq2 & 7;
  const dr = Math.sign(r2 - r1);
  const dc = Math.sign(c2 - c1);
  if (dr !== 0 && dc !== 0 && Math.abs(r2 - r1) !== Math.abs(c2 - c1)) return false;
  if (dr === 0 && dc === 0) return false;
  let r = r1 + dr;
  let c = c1 + dc;
  while (r !== r2 || c !== c2) {
    if (cb[r * 8 + c] !== 0) return false;
    r += dr;
    c += dc;
  }
  return true;
}

/**
 * Strictly 0-Tree Static Causal Attack-Sheaf / Ray-Transmission Gate.
 *
 * Inspects ONLY the static post-move board `postBoard` for `moverSide` (+1 or -1),
 * detecting 4 concrete geometric causal hazard predicates with ZERO lookahead plies.
 */
export function computeZeroTreeCausalHazard(postBoard, moverSide = 1) {
  const cb = canonicalizeBoardForMover(postBoard, moverSide);

  let ksq = -1;
  for (let sq = 0; sq < 64; sq++) {
    if (cb[sq] === 6) {
      ksq = sq;
      break;
    }
  }

  if (ksq < 0) {
    return {
      moverSide,
      kingSq: -1,
      safeFlightTotal: 0,
      safeFlightOffRank: 0,
      hazards: {
        backrank_or_mate_conduit: false,
        en_prise_heavy: false,
        knight_fork_nexus: false,
        slider_skewer_line: false,
      },
      anyHazard: false,
      activeKeys: [],
      details: {},
    };
  }

  const kr = ksq >> 3;
  const kc = ksq & 7;

  // 1. `backrank_or_mate_conduit`
  let safeFlightTotal = 0;
  let safeFlightOffRank = 0;
  const ringSqs = [];
  for (let i = 0; i < 8; i++) {
    const nr = kr + KING_D[i][0];
    const nc = kc + KING_D[i][1];
    if (!inB(nr, nc)) continue;
    const nsq = nr * 8 + nc;
    ringSqs.push(nsq);
    if (cb[nsq] <= 0 && staticAttackProfile(cb, nsq, -1).total === 0) {
      safeFlightTotal++;
      if (nr !== kr) safeFlightOffRank++;
    }
  }

  let backrank_or_mate_conduit = false;
  let backrankReason = null;

  // 1a. Back-rank corridor: King pinned to rank 7 with 0 off-rank flight squares
  // and an unblocked orthogonal R/Q invasion conduit along rank 7.
  if (kr === 7 && safeFlightOffRank === 0) {
    for (let c = 0; c < 8; c++) {
      const esq = 7 * 8 + c;
      if (esq === ksq || cb[esq] < 0) continue;
      const eAtt = staticAttackProfile(cb, esq, -1);
      const oDef = staticAttackProfile(cb, esq, 1);
      if ((eAtt.rook + eAtt.orthoQueen) > 0 && eAtt.total > oDef.total && rayClearBetween(cb, esq, ksq)) {
        backrank_or_mate_conduit = true;
        backrankReason = `backrank_corridor_sq=${esq}`;
        break;
      }
    }
  }

  // 1b. Tight King pocket (<= 1 statically safe flight square) with R/Q or Q+B battery
  // onto adjacent King ring or f7/g7 canonical pocket (r=6, c in {5,6}).
  if (!backrank_or_mate_conduit && safeFlightTotal <= 1) {
    const pockets = new Set(ringSqs);
    if (kr >= 6 && kc >= 4) {
      pockets.add(6 * 8 + 5); // f2/f7 pocket
      pockets.add(6 * 8 + 6); // g2/g7 pocket
    }
    for (const psq of pockets) {
      const eAtt = staticAttackProfile(cb, psq, -1);
      const oDef = staticAttackProfile(cb, psq, 1);
      const oDefNoK = staticAttackProfile(cb, psq, 1, { excludeKing: true });
      if ((eAtt.rook + eAtt.queen) > 0) {
        if (eAtt.total > oDef.total) {
          backrank_or_mate_conduit = true;
          backrankReason = `pocket_overloaded_sq=${psq}`;
          break;
        }
        if (cb[psq] === 0 && oDefNoK.total === 0) {
          let ringHitsByHeavy = 0;
          for (const rsq of ringSqs) {
            const ra = staticAttackProfile(cb, rsq, -1);
            if ((ra.rook + ra.queen) > 0) ringHitsByHeavy++;
          }
          if (ringHitsByHeavy >= 2) {
            backrank_or_mate_conduit = true;
            backrankReason = `heavy_ring_lock_sq=${psq}`;
            break;
          }
        }
      }
    }
  }

  // 2. `en_prise_heavy`
  let en_prise_heavy = false;
  let enPriseSquare = -1;
  for (let sq = 0; sq < 64; sq++) {
    const p = cb[sq];
    if (p !== 4 && p !== 5) continue;
    const eAtt = staticAttackProfile(cb, sq, -1);
    if (eAtt.total === 0) continue;
    const oDef = staticAttackProfile(cb, sq, 1);
    if (oDef.total === 0) {
      en_prise_heavy = true;
      enPriseSquare = sq;
      break;
    }
    if (p === 5 && (eAtt.pawn + eAtt.knight + eAtt.bishop + eAtt.rook) > 0) {
      en_prise_heavy = true;
      enPriseSquare = sq;
      break;
    }
    if (p === 4 && (eAtt.pawn + eAtt.knight + eAtt.bishop) > 0) {
      en_prise_heavy = true;
      enPriseSquare = sq;
      break;
    }
  }

  // 3. `knight_fork_nexus`
  let knight_fork_nexus = false;
  let forkNexusSq = -1;
  for (let knSq = 0; knSq < 64; knSq++) {
    if (cb[knSq] !== -2) continue;
    const knR = knSq >> 3;
    const knC = knSq & 7;
    for (let i = 0; i < 8; i++) {
      const fr = knR + KNIGHT_D[i][0];
      const fc = knC + KNIGHT_D[i][1];
      if (!inB(fr, fc)) continue;
      const fSq = fr * 8 + fc;
      if (cb[fSq] < 0) continue; // occupied by own enemy piece
      const eDef = staticAttackProfile(cb, fSq, -1, { excludeSq: knSq }).total;
      const oDef = staticAttackProfile(cb, fSq, 1).total;
      if (eDef + 1 <= oDef) continue;
      let royals = 0;
      for (let j = 0; j < 8; j++) {
        const tr = fr + KNIGHT_D[j][0];
        const tc = fc + KNIGHT_D[j][1];
        if (!inB(tr, tc)) continue;
        const tp = cb[tr * 8 + tc];
        if (tp === 4 || tp === 5 || tp === 6) royals++;
      }
      if (royals >= 2) {
        knight_fork_nexus = true;
        forkNexusSq = fSq;
        break;
      }
    }
    if (knight_fork_nexus) break;
  }

  // 4. `slider_skewer_line`
  let slider_skewer_line = false;
  let skewerDetail = null;
  const ALL_RAYS = [...ORTHO_D, ...DIAG_D];
  for (let d = 0; d < ALL_RAYS.length; d++) {
    const dr = ALL_RAYS[d][0];
    const dc = ALL_RAYS[d][1];
    const isOrtho = d < 4;
    let nr = kr + dr;
    let nc = kc + dc;
    let firstSq = -1;
    let firstP = 0;
    let secondP = 0;
    while (inB(nr, nc)) {
      const sq = nr * 8 + nc;
      const p = cb[sq];
      if (p !== 0) {
        if (firstP === 0) {
          firstP = p;
          firstSq = sq;
        } else {
          secondP = p;
          break;
        }
      }
      nr += dr;
      nc += dc;
    }
    const isMatchingSlider = (p) => (isOrtho ? p === -4 || p === -5 : p === -3 || p === -5);
    // Collinear K ... ownPiece ... enemyMatchingSlider (heavy skewer or adjacent royal pin)
    if (firstP > 0 && isMatchingSlider(secondP)) {
      const distFirst = Math.max(Math.abs((firstSq >> 3) - kr), Math.abs((firstSq & 7) - kc));
      if (firstP === 4 || firstP === 5 || distFirst === 1) {
        slider_skewer_line = true;
        skewerDetail = `pinned_ray_sq=${firstSq}`;
        break;
      }
    }
    // Unblocked enemy slider sitting 1 step from launching direct check along an open ray from King
    let cr = kr + dr;
    let cc = kc + dc;
    while (inB(cr, cc)) {
      const csq = cr * 8 + cc;
      if (cb[csq] !== 0) break;
      const eAtt = staticAttackProfile(cb, csq, -1);
      const oDef = staticAttackProfile(cb, csq, 1);
      const oDefNoK = staticAttackProfile(cb, csq, 1, { excludeKing: true });
      const hasOrthoCheck = isOrtho && (eAtt.rook + eAtt.orthoQueen > 0);
      const hasDiagCheck = !isOrtho && (eAtt.bishop + eAtt.diagQueen > 0);
      if (Math.max(Math.abs(cr - kr), Math.abs(cc - kc)) === 1) {
        if ((hasOrthoCheck && eAtt.total > oDefNoK.total) || (hasDiagCheck && eAtt.total > oDef.total)) {
          slider_skewer_line = true;
          skewerDetail = `check_nexus_sq=${csq}`;
          break;
        }
      }
      cr += dr;
      cc += dc;
    }
    if (slider_skewer_line) break;
  }

  const hazards = {
    backrank_or_mate_conduit,
    en_prise_heavy,
    knight_fork_nexus,
    slider_skewer_line,
  };
  const activeKeys = CAUSAL_HAZARD_KEYS.filter((k) => hazards[k]);
  return {
    moverSide,
    kingSq: ksq,
    safeFlightTotal,
    safeFlightOffRank,
    hazards,
    anyHazard: activeKeys.length > 0,
    activeKeys,
    details: {
      backrankReason,
      enPriseSquare,
      forkNexusSq,
      skewerDetail,
    },
  };
}

// Exact unbiased 1-ply 684p post-move score cache
const _cpCache = new Map();
function evalDirectZeroTree684p(fen, uciMove) {
  const key = fen + "|" + uciMove;
  if (_cpCache.has(key)) return _cpCache.get(key);
  const res = evalPostMoveCp684p(fen, uciMove, 6);
  _cpCache.set(key, res);
  return res;
}

/**
 * Ray-Gated Hermione Structural Intron Store (`PIN-06`).
 * Carries a canonical static causal hazard key (`causalKey`) alongside each taught
 * structural intron, and requires causal predicate verification on `postBoard`
 * before firing a Cortex trap penalty.
 */
export class M1GatedIntronStore {
  constructor() {
    this.clerk = new Map(); // exact post-move Zobrist hex -> { fen, moveUci, trapType, causalKey, label, outcome }
    this.introns = [];
    this.stats = {
      taught: 0,
      antiparallelGuards: 0,
      clerkHits: 0,
      ungatedCortexHits: 0,
      gatedCortexHits: 0,
      gateSuppressedHits: 0,
      totalBytes: 0,
    };
  }

  _postMoveInfo(fen, uciMove) {
    const st = parseFENState(fen);
    const legal = genLegalMoves(st);
    const m = legal.find((x) => moveToUCI(x) === uciMove);
    if (!m) throw new Error(`Illegal move ${uciMove} for FEN ${fen}`);
    const persp = st.stm;
    const movedPieceAbs = Math.abs(st.b[m.from]);
    makeMoveInPlace(st, m);
    return {
      postHash: computeZobristHash(st).toString(16),
      postBoard: st.b,
      persp,
      moveObj: m,
      movedPieceAbs,
    };
  }

  teachTrap({ fen, trapMove, trapType = "tactical_trap", label = "", parentId = null }) {
    const { postHash, postBoard, persp, moveObj, movedPieceAbs } = this._postMoveInfo(fen, trapMove);
    const causalKey = trapTypeToCausalKey(trapType);
    const causal = computeZeroTreeCausalHazard(postBoard, persp);
    const motifs = extractMoveMotifs(postBoard, persp, moveObj, movedPieceAbs);
    const { vec, bloom } = encodeMotifs(motifs);

    this.clerk.set(postHash, {
      fen,
      moveUci: trapMove,
      trapType,
      causalKey,
      label,
      outcome: "trap",
    });

    const wSlow = new Float32Array(vec);
    const wFast = new Float32Array(vec);
    let existing = null;
    for (const it of this.introns) {
      if (it.trapType === trapType && it.causalKey === causalKey && dot(it.wSlow, vec) >= 0.90) {
        existing = it;
        break;
      }
    }
    if (existing) {
      const d = dot(existing.wFast, vec);
      if (d < ANTIPARALLEL_LIMIT) {
        this.stats.antiparallelGuards++;
      } else {
        for (let i = 0; i < DIM; i++) existing.wFast[i] += FAST_LR * vec[i];
        l2Normalize(existing.wFast);
      }
      for (let i = 0; i < BLOOM_BYTES; i++) existing.bloom[i] |= bloom[i];
      existing.hits++;
      this.stats.taught++;
      return {
        id: existing.id,
        merged: true,
        postHash,
        causalKey,
        taughtHazardActive: causal.hazards[causalKey],
        byteFootprint: existing.byteFootprint,
      };
    }

    const intron = {
      id: `m1:${postHash.slice(0, 12)}`,
      parentId,
      trapType,
      causalKey,
      label,
      postHash,
      wSlow,
      wFast,
      bloom,
      hits: 1,
      misses: 0,
      born: this.introns.length,
      byteFootprint: M1_INTRON_BYTES_PER_ENTRY,
    };
    this.introns.push(intron);
    this.stats.taught++;
    this.stats.totalBytes = this.introns.length * M1_INTRON_BYTES_PER_ENTRY;
    return {
      id: intron.id,
      merged: false,
      postHash,
      causalKey,
      taughtHazardActive: causal.hazards[causalKey],
      byteFootprint: intron.byteFootprint,
    };
  }

  /**
   * Score an already-computed static post-move state `{ postBoard, persp, moveObj, movedPieceAbs, postHash }`.
   * Used by both `scoreCandidateMove` and `createM1FieldOperator` (`0` forward lookahead).
   */
  scorePostMoveState({ postBoard, persp, moveObj, movedPieceAbs, postHash, moveUci = null }) {
    const clerkEntry = postHash ? this.clerk.get(postHash) || null : null;
    if (clerkEntry) this.stats.clerkHits++;

    const causal = computeZeroTreeCausalHazard(postBoard, persp);
    const motifs = extractMoveMotifs(postBoard, persp, moveObj, movedPieceAbs);
    const { vec, uniqueTokens } = encodeMotifs(motifs);

    let bestUngatedScore = -1;
    let bestUngatedCos = -1;
    let bestUngatedBloom = 0;
    let bestUngatedIntron = null;

    let bestGatedScore = -1;
    let bestGatedCos = -1;
    let bestGatedBloom = 0;
    let bestGatedIntron = null;

    let guarded = 0;

    for (const it of this.introns) {
      const cosFast = dot(it.wFast, vec);
      const cosSlow = dot(it.wSlow, vec);
      if (cosFast < ANTIPARALLEL_LIMIT) guarded++;
      const bl = bloomOverlap(it.bloom, uniqueTokens);
      const score = ALPHA * cosFast + (1 - ALPHA) * cosSlow + BLOOM_BONUS * bl;

      if (score > bestUngatedScore) {
        bestUngatedScore = score;
        bestUngatedCos = cosSlow;
        bestUngatedBloom = bl;
        bestUngatedIntron = it;
      }

      if (cosSlow >= RECALL_THRESHOLD && causal.hazards[it.causalKey]) {
        if (score > bestGatedScore) {
          bestGatedScore = score;
          bestGatedCos = cosSlow;
          bestGatedBloom = bl;
          bestGatedIntron = it;
        }
      }
    }

    const ungatedCortexFlag = bestUngatedIntron !== null && bestUngatedCos >= RECALL_THRESHOLD;
    const cortexFlag = bestGatedIntron !== null;

    if (ungatedCortexFlag) this.stats.ungatedCortexHits++;
    if (cortexFlag) this.stats.gatedCortexHits++;
    if (ungatedCortexFlag && !cortexFlag) this.stats.gateSuppressedHits++;

    const activeIntron = bestGatedIntron ?? bestUngatedIntron;
    const activeCos = bestGatedIntron ? bestGatedCos : bestUngatedCos;
    const activeBloom = bestGatedIntron ? bestGatedBloom : bestUngatedBloom;
    const activeScore = bestGatedIntron ? bestGatedScore : bestUngatedScore;

    return {
      move: moveUci ?? (moveObj ? moveToUCI(moveObj) : null),
      postHash,
      clerkHit: Boolean(clerkEntry),
      clerkLabel: clerkEntry?.label ?? null,
      cortexFlag,
      ungatedCortexFlag,
      gatePassed: cortexFlag,
      gateSuppressed: ungatedCortexFlag && !cortexFlag,
      causalHazard: causal,
      matchedCausalKey: activeIntron ? activeIntron.causalKey : null,
      matchedHazardActive: activeIntron ? Boolean(causal.hazards[activeIntron.causalKey]) : false,
      cosine: +Math.max(0, activeCos).toFixed(4),
      bloomOverlap: +activeBloom.toFixed(4),
      combinedScore: +Math.max(0, activeScore).toFixed(4),
      matchedIntron: activeIntron ? activeIntron.id : null,
      matchedTrapType: activeIntron ? activeIntron.trapType : null,
      antiparallelSeen: guarded,
    };
  }

  scoreCandidateMove(fen, uciMove) {
    const info = this._postMoveInfo(fen, uciMove);
    return this.scorePostMoveState({ ...info, moveUci: uciMove });
  }

  decidePair(fen, safeMove, trapMove, mode = "m1_gated") {
    const baseSafe = evalDirectZeroTree684p(fen, safeMove).cp;
    const baseTrap = evalDirectZeroTree684p(fen, trapMove).cp;

    const qSafe = this.scoreCandidateMove(fen, safeMove);
    const qTrap = this.scoreCandidateMove(fen, trapMove);

    let penSafe = 0;
    let penTrap = 0;

    if (mode === "none") {
      // Pure 684p 0-Tree baseline
    } else if (mode === "ungated_hermione") {
      if (qSafe.clerkHit) penSafe += 5000;
      else if (qSafe.ungatedCortexFlag) penSafe += Math.round(qSafe.combinedScore * 2000);
      if (qTrap.clerkHit) penTrap += 5000;
      else if (qTrap.ungatedCortexFlag) penTrap += Math.round(qTrap.combinedScore * 2000);
    } else if (mode === "m1_cortex_only") {
      if (qSafe.cortexFlag) penSafe += Math.round(qSafe.combinedScore * 2000);
      if (qTrap.cortexFlag) penTrap += Math.round(qTrap.combinedScore * 2000);
    } else if (mode === "m1_gated") {
      if (qSafe.clerkHit) penSafe += 5000;
      else if (qSafe.cortexFlag) penSafe += Math.round(qSafe.combinedScore * 2000);
      if (qTrap.clerkHit) penTrap += 5000;
      else if (qTrap.cortexFlag) penTrap += Math.round(qTrap.combinedScore * 2000);
    } else {
      throw new Error(`Unknown M1 decidePair mode: ${mode}`);
    }

    const totalSafe = baseSafe - penSafe;
    const totalTrap = baseTrap - penTrap;
    const chosen =
      totalSafe > totalTrap
        ? safeMove
        : totalTrap > totalSafe
          ? trapMove
          : baseSafe >= baseTrap
            ? safeMove
            : trapMove;

    return {
      chosen,
      avoidedTrap: chosen === safeMove,
      baseSafeCp: baseSafe,
      baseTrapCp: baseTrap,
      qSafe,
      qTrap,
    };
  }

  summary() {
    return {
      intronCount: this.introns.length,
      clerkEntries: this.clerk.size,
      bytesPerIntron: M1_INTRON_BYTES_PER_ENTRY,
      totalIntronBytes: this.introns.length * M1_INTRON_BYTES_PER_ENTRY,
      totalIntronKB: +((this.introns.length * M1_INTRON_BYTES_PER_ENTRY) / 1024).toFixed(2),
      ...this.stats,
    };
  }
}

/**
 * Create a FieldOperator compatible with `notree_core/contracts.mjs` (`runZeroTreeDecision`).
 * Regime: `[CORE + ASSOCIATIVE MEMORY · 0-TREE]`.
 *
 * Expects `projection.canonicalState` (or `projection.stencil`) from a chess DomainAdapter
 * to provide the static 1-step post-move state `{ board, persp, moveObj, movedPieceAbs, postHash, preFen, moveUci }`.
 * Lower trauma score wins (`argmin`).
 */
export function createM1FieldOperator({
  store,
  ticks = 6,
  useClerk = true,
  clerkPenaltyTrauma = 50.0,
  cortexPenaltyScale = 20.0,
  name = "M1-GatedIntrons-0Tree",
} = {}) {
  if (!store || typeof store.scorePostMoveState !== "function") {
    throw new TypeError("createM1FieldOperator requires an M1GatedIntronStore instance as `store`.");
  }
  const op = {
    name,
    regime: REGIMES.CORE_MEM_0TREE,
    scoreCandidate(proj) {
      const cs = proj.canonicalState ?? {};
      const stc = proj.stencil ?? {};
      const preFen = cs.preFen ?? stc.preFen;
      const moveUci = cs.moveUci ?? proj.actionId;

      let baseTrauma;
      let rho = 0;
      if (typeof cs.baseTrauma === "number" && Number.isFinite(cs.baseTrauma)) {
        baseTrauma = cs.baseTrauma;
        rho = cs.rho ?? 0;
      } else if (typeof preFen === "string" && moveUci) {
        const res = evalPostMoveCp684p(preFen, moveUci, ticks);
        baseTrauma = res.trauma;
        rho = res.rho;
      } else {
        throw new Error(
          "M1 FieldOperator projection requires either `canonicalState.baseTrauma` or `(preFen, moveUci)`."
        );
      }

      let memQuery;
      if (cs.postBoard && cs.moveObj) {
        memQuery = store.scorePostMoveState({
          postBoard: cs.postBoard,
          persp: cs.persp,
          moveObj: cs.moveObj,
          movedPieceAbs: cs.movedPieceAbs,
          postHash: cs.postHash,
          moveUci,
        });
      } else if (typeof preFen === "string" && moveUci) {
        memQuery = store.scoreCandidateMove(preFen, moveUci);
      } else {
        throw new Error(
          "M1 FieldOperator projection requires `(postBoard, moveObj)` or `(preFen, moveUci)`."
        );
      }

      let memPenalty = 0;
      if (useClerk && memQuery.clerkHit) {
        memPenalty += clerkPenaltyTrauma;
      } else if (memQuery.cortexFlag) {
        memPenalty += memQuery.combinedScore * cortexPenaltyScale;
      }

      return {
        score: +(baseTrauma + memPenalty).toFixed(6),
        rho,
        diagnostics: {
          baseTrauma,
          memPenalty: +memPenalty.toFixed(4),
          clerkHit: memQuery.clerkHit,
          cortexFlag: memQuery.cortexFlag,
          ungatedCortexFlag: memQuery.ungatedCortexFlag,
          matchedCausalKey: memQuery.matchedCausalKey,
          activeHazards: memQuery.causalHazard.activeKeys,
        },
      };
    },
  };
  return assertFieldOperator(op);
}

function validateSuiteCases() {
  for (const c of VERIFIED_TRAP_SUITE) {
    for (const [tag, fen] of [
      ["base", c.base],
      ["perturbed", c.perturbed],
      ["blocker", c.blocker],
    ]) {
      const st = parseFENState(fen);
      if (inCheck(st, -st.stm)) {
        throw new Error(`[${c.id}/${tag}] illegal position: side-not-to-move in check (${fen})`);
      }
      const legal = genLegalMoves(st).map(moveToUCI);
      if (!legal.includes(c.safeMove)) {
        throw new Error(`[${c.id}/${tag}] safeMove ${c.safeMove} illegal in ${fen}`);
      }
      if (!legal.includes(c.trapMove)) {
        throw new Error(`[${c.id}/${tag}] trapMove ${c.trapMove} illegal in ${fen}`);
      }
    }
  }
}

/**
 * Create a lightweight strict 0-Tree Chess pair adapter for verifying `createM1FieldOperator`
 * directly under `notree_core/contracts.mjs`'s `runZeroTreeDecision` AntiSmugglingFirewall.
 */
function createPairChessAdapter() {
  const adapter = {
    name: "chess-0tree-pair-adapter",
    canonicalize(state) {
      return Object.freeze({
        preFen: state.preFen,
        moveUci: state.moveUci,
        postBoard: new Int8Array(state.postBoard),
        persp: state.persp,
        moveObj: Object.freeze({ ...state.moveObj }),
        movedPieceAbs: state.movedPieceAbs,
        postHash: state.postHash,
      });
    },
    buildStencil(state) {
      return Object.freeze({
        preFen: state.preFen,
        causal: computeZeroTreeCausalHazard(state.postBoard, state.persp),
      });
    },
    ratchetState(state) {
      return Object.freeze({ halfmove: state.halfmove, fullmove: state.fullmove });
    },
    immediateCandidates(input) {
      const st = parseFENState(input.fen);
      const legal = genLegalMoves(st);
      const wanted = input.candidateMoves ?? legal.map(moveToUCI);
      const cands = [];
      for (const uci of wanted) {
        const m = legal.find((x) => moveToUCI(x) === uci);
        if (!m) continue;
        const stCopy = parseFENState(input.fen);
        const persp = stCopy.stm;
        const movedPieceAbs = Math.abs(stCopy.b[m.from]);
        makeMoveInPlace(stCopy, m);
        cands.push({
          actionId: uci,
          state: {
            preFen: input.fen,
            moveUci: uci,
            postBoard: stCopy.b,
            persp,
            moveObj: m,
            movedPieceAbs,
            postHash: computeZobristHash(stCopy).toString(16),
            halfmove: stCopy.halfmove,
            fullmove: stCopy.fullmove,
          },
        });
      }
      return cands;
    },
  };
  return assertDomainAdapter(adapter);
}

/**
 * Execute the full 54-board `VERIFIED_TRAP_SUITE` side-by-side comparison:
 * Ungated Hermione (`branch 10`) vs `M1-GatedIntrons` (`PIN-06`), plus contract firewall verification.
 */
export function runM1GatedBenchmark() {
  validateSuiteCases();

  const ungatedStore = new HermioneStructuralIntronStore();
  const gatedStore = new M1GatedIntronStore();

  for (const c of VERIFIED_TRAP_SUITE) {
    ungatedStore.teachTrap({ fen: c.base, trapMove: c.trapMove, trapType: c.trapType, label: c.label });
    gatedStore.teachTrap({ fen: c.base, trapMove: c.trapMove, trapType: c.trapType, label: c.label });
  }

  const n = VERIFIED_TRAP_SUITE.length;
  const pct = (x) => +((x / n) * 100).toFixed(1);

  const metrics = {
    baseline684p: { testAAvoided: 0, testBAvoided: 0 },
    ungatedHermione: {
      testAAvoided: 0,
      testAHits: 0,
      testASafeFalseFlag: 0,
      testBAvoided: 0,
      testBHits: 0,
      testBSafeFalseFlag: 0,
      testCPhantomScars: 0,
    },
    m1Gated: {
      testAAvoided: 0,
      testACortexOnlyAvoided: 0,
      testAHits: 0,
      testASafeFalseFlag: 0,
      testBAvoided: 0,
      testBHits: 0,
      testBSafeFalseFlag: 0,
      testCPhantomScars: 0,
      testCClerkFalseAlarms: 0,
      safeAnyCausalHazard: 0,
      contractFirewallVerifiedCount: 0,
    },
  };

  const adapter = createPairChessAdapter();
  const m1Op = createM1FieldOperator({ store: gatedStore });

  const perCase = [];
  for (const c of VERIFIED_TRAP_SUITE) {
    // Stateless 684p baseline
    const baseA = gatedStore.decidePair(c.base, c.safeMove, c.trapMove, "none");
    const baseB = gatedStore.decidePair(c.perturbed, c.safeMove, c.trapMove, "none");
    if (baseA.avoidedTrap) metrics.baseline684p.testAAvoided++;
    if (baseB.avoidedTrap) metrics.baseline684p.testBAvoided++;

    // Ungated Branch 10 Hermione
    const uA = ungatedStore.decidePair(c.base, c.safeMove, c.trapMove, "intron");
    const uB = ungatedStore.decidePair(c.perturbed, c.safeMove, c.trapMove, "intron");
    const uC = ungatedStore.scoreCandidateMove(c.blocker, c.trapMove);
    if (uA.avoidedTrap) metrics.ungatedHermione.testAAvoided++;
    if (uA.qTrap.clerkHit || uA.qTrap.cortexFlag) metrics.ungatedHermione.testAHits++;
    if (uA.qSafe.cortexFlag) metrics.ungatedHermione.testASafeFalseFlag++;
    if (uB.avoidedTrap) metrics.ungatedHermione.testBAvoided++;
    if (uB.qTrap.cortexFlag) metrics.ungatedHermione.testBHits++;
    if (uB.qSafe.cortexFlag) metrics.ungatedHermione.testBSafeFalseFlag++;
    if (uC.cortexFlag) metrics.ungatedHermione.testCPhantomScars++;

    // M1 Ray-Gated Hermione
    const gA = gatedStore.decidePair(c.base, c.safeMove, c.trapMove, "m1_gated");
    const gACortex = gatedStore.decidePair(c.base, c.safeMove, c.trapMove, "m1_cortex_only");
    const gB = gatedStore.decidePair(c.perturbed, c.safeMove, c.trapMove, "m1_gated");
    const gC = gatedStore.scoreCandidateMove(c.blocker, c.trapMove);

    if (gA.avoidedTrap) metrics.m1Gated.testAAvoided++;
    if (gACortex.avoidedTrap) metrics.m1Gated.testACortexOnlyAvoided++;
    if (gA.qTrap.clerkHit || gA.qTrap.cortexFlag) metrics.m1Gated.testAHits++;
    if (gA.qSafe.cortexFlag) metrics.m1Gated.testASafeFalseFlag++;
    if (gB.avoidedTrap) metrics.m1Gated.testBAvoided++;
    if (gB.qTrap.cortexFlag) metrics.m1Gated.testBHits++;
    if (gB.qSafe.cortexFlag) metrics.m1Gated.testBSafeFalseFlag++;
    if (gC.cortexFlag) metrics.m1Gated.testCPhantomScars++;
    if (gC.clerkHit) metrics.m1Gated.testCClerkFalseAlarms++;
    if (gA.qSafe.causalHazard.anyHazard) metrics.m1Gated.safeAnyCausalHazard++;

    // Contract & AntiSmugglingFirewall verification via runZeroTreeDecision
    const fwDec = runZeroTreeDecision(adapter, m1Op, {
      fen: c.perturbed,
      candidateMoves: [c.safeMove, c.trapMove],
    });
    assert.equal(fwDec.treePlies, 0);
    assert.equal(fwDec.regime, REGIMES.CORE_MEM_0TREE);
    if (fwDec.actionId === c.safeMove) metrics.m1Gated.contractFirewallVerifiedCount++;

    perCase.push({
      id: c.id,
      trapType: c.trapType,
      causalKey: trapTypeToCausalKey(c.trapType),
      safeMove: c.safeMove,
      trapMove: c.trapMove,
      ungatedTestAAvoided: uA.avoidedTrap,
      m1TestAAvoided: gA.avoidedTrap,
      m1TestACortexOnlyAvoided: gACortex.avoidedTrap,
      ungatedTestBAvoided: uB.avoidedTrap,
      m1TestBAvoided: gB.avoidedTrap,
      ungatedPhantomScar: uC.cortexFlag,
      m1PhantomScar: gC.cortexFlag,
      m1BlockerCausalActive: gC.matchedHazardActive,
      m1SafeAnyHazard: gA.qSafe.causalHazard.activeKeys,
      m1SafeCortexFlag: gA.qSafe.cortexFlag,
    });
  }

  return {
    regime: REGIMES.CORE_MEM_0TREE,
    operatorName: m1Op.name,
    treePlies: 0,
    cases: n,
    boardsVerified: n * 3,
    summary: gatedStore.summary(),
    baseline684p: {
      ...metrics.baseline684p,
      testAAvoidPct: pct(metrics.baseline684p.testAAvoided),
      testBAvoidPct: pct(metrics.baseline684p.testBAvoided),
    },
    ungatedHermione: {
      ...metrics.ungatedHermione,
      testAAvoidPct: pct(metrics.ungatedHermione.testAAvoided),
      testBAvoidPct: pct(metrics.ungatedHermione.testBAvoided),
      testCPhantomScarPct: pct(metrics.ungatedHermione.testCPhantomScars),
      testASafeFalseFlagPct: pct(metrics.ungatedHermione.testASafeFalseFlag),
    },
    m1Gated: {
      ...metrics.m1Gated,
      testAAvoidPct: pct(metrics.m1Gated.testAAvoided),
      testACortexOnlyAvoidPct: pct(metrics.m1Gated.testACortexOnlyAvoided),
      testBAvoidPct: pct(metrics.m1Gated.testBAvoided),
      testCPhantomScarPct: pct(metrics.m1Gated.testCPhantomScars),
      testASafeFalseFlagPct: pct(metrics.m1Gated.testASafeFalseFlag),
    },
    perCase,
  };
}

// CLI execution & self-test assertions
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = runM1GatedBenchmark();
  const u = res.ungatedHermione;
  const m1 = res.m1Gated;
  const b = res.baseline684p;

  console.log("=== PIN-06: M1 Ray-Gated Hermione Introns vs Ungated Branch 10 ===");
  console.log(`Regime: ${res.regime} | Operator: ${res.operatorName} | treePlies=${res.treePlies}`);
  console.log(`Dataset: ${res.cases} trap pairs (${res.boardsVerified} verified legal FENs) | Footprint: ${res.summary.intronCount} introns (${res.summary.totalIntronKB} KB)`);
  console.log("");
  console.log("Metric                             | 684p Baseline | Ungated (b10) | M1-Gated (PIN-06)");
  console.log("-----------------------------------+---------------+---------------+------------------");
  console.log(`Test A (Seen) Avoided              | ${String(b.testAAvoided).padStart(2)}/18 (${b.testAAvoidPct.toFixed(1).padStart(5)}%) | ${String(u.testAAvoided).padStart(2)}/18 (${u.testAAvoidPct.toFixed(1).padStart(5)}%) | ${String(m1.testAAvoided).padStart(2)}/18 (${m1.testAAvoidPct.toFixed(1).padStart(5)}%) [cortex-only: ${m1.testACortexOnlyAvoided}/18]`);
  console.log(`Test A Safe-Move False Flags       |  -            | ${String(u.testASafeFalseFlag).padStart(2)}/18 (${u.testASafeFalseFlagPct.toFixed(1).padStart(5)}%) | ${String(m1.testASafeFalseFlag).padStart(2)}/18 (${m1.testASafeFalseFlagPct.toFixed(1).padStart(5)}%)`);
  console.log(`Test B (Flank-Shift) Avoided       | ${String(b.testBAvoided).padStart(2)}/18 (${b.testBAvoidPct.toFixed(1).padStart(5)}%) | ${String(u.testBAvoided).padStart(2)}/18 (${u.testBAvoidPct.toFixed(1).padStart(5)}%) | ${String(m1.testBAvoided).padStart(2)}/18 (${m1.testBAvoidPct.toFixed(1).padStart(5)}%)`);
  console.log(`Test C (Blocker) Phantom Scars     |  -            | ${String(u.testCPhantomScars).padStart(2)}/18 (${u.testCPhantomScarPct.toFixed(1).padStart(5)}%) | ${String(m1.testCPhantomScars).padStart(2)}/18 (${m1.testCPhantomScarPct.toFixed(1).padStart(5)}%)`);
  console.log(`AntiSmugglingFirewall (Test B)     |  -            |  -            | ${m1.contractFirewallVerifiedCount}/18 verified treePlies=0`);

  console.log("\nHonest edge-case diagnostics:");
  for (const row of res.perCase) {
    if (!row.m1TestACortexOnlyAvoided || !row.m1TestBAvoided || row.m1PhantomScar || row.m1SafeAnyHazard.length > 0) {
      console.log(
        `  [${row.id}] key=${row.causalKey} | A_cortex=${row.m1TestACortexOnlyAvoided} B=${row.m1TestBAvoided} ` +
        `C_scar=${row.m1PhantomScar} | safeAnyHazard=${JSON.stringify(row.m1SafeAnyHazard)} safeFlag=${row.m1SafeCortexFlag}`
      );
    }
  }

  // Self-test assertions
  assert.equal(res.treePlies, 0, "Must be strict 0-Tree");
  assert.ok(m1.testAAvoided >= 17, `Expected Test A avoided >= 17/18, got ${m1.testAAvoided}/18`);
  assert.ok(m1.testACortexOnlyAvoided >= 17, `Expected Test A cortex-only avoided >= 17/18, got ${m1.testACortexOnlyAvoided}/18`);
  assert.ok(m1.testBAvoided >= 16, `Expected Test B avoided >= 16/18, got ${m1.testBAvoided}/18`);
  assert.ok(m1.testCPhantomScars <= 2, `Expected Test C phantom scars <= 2/18, got ${m1.testCPhantomScars}/18`);
  assert.equal(m1.testASafeFalseFlag, 0, "Expected 0 safe-move cortex false flags on Test A");
  assert.equal(m1.testBSafeFalseFlag, 0, "Expected 0 safe-move cortex false flags on Test B");
  assert.equal(m1.contractFirewallVerifiedCount, m1.testBAvoided, "Contract firewall wrapper must match Test B decisions");
  console.log("\nPASS: notree_core/operators/m1_gated_introns.mjs ALL ASSERTIONS PASSED");
}
