#!/usr/bin/env node
/**
 * notree_core/operators/v3_kr_hysteresis.mjs
 * PIN-05 / PARK-03 — Zero-Tree Decaying Hysteresis + Quotient-Rank Funnel on K+R vs K
 * Regime: [CORE · 0-TREE]
 *
 * Resolves PARK-03 (pure viability barrier achieving 100% safety / 0% conversion
 * on cyclic safe plateaus) without ANY game-tree lookahead (`treePlies === 0`):
 *   - Enforced directly by `runZeroTreeDecision` from `../contracts.mjs`
 *   - 6-tick contractive 8x8 spatial pressure field (rho < 1)
 *   - Exponentially growing, temporally decaying visit hysteresis on canonical
 *     Z2+D4 quotient state keys so cycles become exponentially expensive
 *   - Monotone static box-area (flood + rectangle) & King-opposition funnel
 *   - Immediate static hanging-Rook & stalemate avoidance
 */

import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  REGIMES,
  assertDomainAdapter,
  assertFieldOperator,
  runZeroTreeDecision,
} from "../contracts.mjs";

const KING_D = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ORTHO_D = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const chebDist = (a, b) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));

export function sqToAlg(sq) {
  return String.fromCharCode(97 + (sq & 7)) + (8 - (sq >> 3));
}

export function rookAttacksClear(wr, sq, wk) {
  if (wr < 0 || wr === sq) return false;
  const r1 = wr >> 3;
  const c1 = wr & 7;
  const r2 = sq >> 3;
  const c2 = sq & 7;
  if (r1 !== r2 && c1 !== c2) return false;
  const wkr = wk >> 3;
  const wkc = wk & 7;
  if (r1 === r2) {
    if (wkr === r1 && ((wkc > c1 && wkc < c2) || (wkc < c1 && wkc > c2))) return false;
    return true;
  }
  if (wkc === c1 && ((wkr > r1 && wkr < r2) || (wkr < r1 && wkr > r2))) return false;
  return true;
}

/**
 * Exact canonical D4 dihedral quotient key over all 8 symmetries of the 8x8 board
 * (horizontal flip, vertical flip, diagonal transpose).
 */
export function canonicalD4Key(wk, wr, bk) {
  let best = null;
  for (let t = 0; t < 8; t++) {
    const mapSq = (sq) => {
      if (sq < 0) return -1;
      let r = sq >> 3;
      let c = sq & 7;
      if (t & 1) r = 7 - r;
      if (t & 2) c = 7 - c;
      if (t & 4) {
        const tmp = r;
        r = c;
        c = tmp;
      }
      return r * 8 + c;
    };
    const k =
      String(mapSq(wk)).padStart(2, "0") +
      ":" +
      String(mapSq(wr)).padStart(2, "0") +
      ":" +
      String(mapSq(bk)).padStart(2, "0");
    if (best === null || k < best) best = k;
  }
  return best;
}

/**
 * Pure static geometric count of defender King's safe adjacent squares on `postBoard`.
 * Zero move-tree search — evaluates only the 8 Moore squares around `bk`.
 */
export function computeStaticBkSafeMobility(wk, wr, bk) {
  const bkr = bk >> 3;
  const bkc = bk & 7;
  let mob = 0;
  for (let i = 0; i < 8; i++) {
    const nr = bkr + KING_D[i][0];
    const nc = bkc + KING_D[i][1];
    if (!inB(nr, nc)) continue;
    const nbk = nr * 8 + nc;
    if (chebDist(nbk, wk) <= 1) continue;
    if (nbk === wr) {
      if (chebDist(wk, wr) > 1) mob++; // Rook is undefended and capturable
      continue;
    }
    if (rookAttacksClear(wr, nbk, wk)) continue;
    mob++;
  }
  return mob;
}

/**
 * Pure static Rook-cutoff cage area (both rectangular Rook quadrant & flood-fill cavity)
 * computed directly from the static post-move board `(wk, wr, bk)`.
 */
export function computeStaticRookCage(wk, wr, bk) {
  const wrr = wr >> 3;
  const wrc = wr & 7;
  const bkr = bk >> 3;
  const bkc = bk & 7;

  let boxH = 8;
  let boxW = 8;
  if (bkr < wrr) boxH = wrr;
  else if (bkr > wrr) boxH = 7 - wrr;
  if (bkc < wrc) boxW = wrc;
  else if (bkc > wrc) boxW = 7 - wrc;

  const vis = new Uint8Array(64);
  const q = [bk];
  vis[bk] = 1;
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    const ur = u >> 3;
    const uc = u & 7;
    for (let i = 0; i < 8; i++) {
      const nr = ur + KING_D[i][0];
      const nc = uc + KING_D[i][1];
      if (!inB(nr, nc)) continue;
      const v = nr * 8 + nc;
      if (vis[v] || chebDist(v, wk) <= 1) continue;
      if (v === wr && chebDist(wk, wr) <= 1) continue;
      if (v !== wr && rookAttacksClear(wr, v, wk)) continue;
      vis[v] = 1;
      q.push(v);
    }
  }

  return {
    boxH,
    boxW,
    rectArea: boxH * boxW,
    floodArea: q.length,
  };
}

/**
 * 6-tick contractive 8x8 spatial pressure field (`rho < 1`).
 * Measures uncontained escape pressure around the lone enemy King vs
 * attacker King + Rook barrier + board rim confinement.
 */
export function runKRPressureField6Ticks(wk, wr, bk, lambda = 0.255) {
  const s = new Float64Array(64);
  const bkr = bk >> 3;
  const bkc = bk & 7;

  for (let sq = 0; sq < 64; sq++) {
    const r = sq >> 3;
    const c = sq & 7;
    if (r === 0 || r === 7 || c === 0 || c === 7) s[sq] -= 0.12;
    if (chebDist(sq, wk) <= 1) s[sq] -= 0.25;
    if (rookAttacksClear(wr, sq, wk)) s[sq] -= 0.35;
  }
  s[wk] -= 0.65;
  s[bk] += 1.0;

  for (let i = 0; i < 8; i++) {
    const nr = bkr + KING_D[i][0];
    const nc = bkc + KING_D[i][1];
    if (!inB(nr, nc)) continue;
    const nsq = nr * 8 + nc;
    if (chebDist(nsq, wk) > 1 && !rookAttacksClear(wr, nsq, wk)) {
      s[nsq] += 0.45;
    }
  }

  let v = new Float64Array(64);
  let vn = new Float64Array(64);
  const oneMinusLam = 1.0 - lambda;
  let d1 = 0.0;
  let dk = 0.0;

  for (let t = 0; t < 6; t++) {
    let diffSq = 0.0;
    for (let sq = 0; sq < 64; sq++) {
      const r = sq >> 3;
      const c = sq & 7;
      let sumNb = 0.0;
      let cnt = 0;
      for (let i = 0; i < 8; i++) {
        const nr = r + KING_D[i][0];
        const nc = c + KING_D[i][1];
        if (inB(nr, nc)) {
          sumNb += v[nr * 8 + nc];
          cnt++;
        }
      }
      const nv = oneMinusLam * v[sq] + lambda * Math.tanh(0.65 * (sumNb / cnt) + s[sq]);
      vn[sq] = nv;
      const diff = nv - v[sq];
      diffSq += diff * diff;
    }
    const tmp = v;
    v = vn;
    vn = tmp;
    if (t === 0) d1 = Math.sqrt(diffSq);
    if (t === 5) dk = Math.sqrt(diffSq);
  }

  let pressure = 0.25 * v[bk];
  for (let i = 0; i < 8; i++) {
    const nr = bkr + KING_D[i][0];
    const nc = bkc + KING_D[i][1];
    if (inB(nr, nc)) pressure += Math.max(0.0, v[nr * 8 + nc]);
  }
  const rho = d1 > 1e-12 ? dk / d1 : 0.0;
  return { pressure, rho };
}

function genAttackerMoves(s) {
  const out = [];
  const wkr = s.wk >> 3;
  const wkc = s.wk & 7;
  for (let i = 0; i < 8; i++) {
    const nr = wkr + KING_D[i][0];
    const nc = wkc + KING_D[i][1];
    if (!inB(nr, nc)) continue;
    const nwk = nr * 8 + nc;
    if (nwk === s.wr || chebDist(nwk, s.bk) <= 1) continue;
    out.push({
      actionId: `K${sqToAlg(s.wk)}${sqToAlg(nwk)}`,
      wk: nwk,
      wr: s.wr,
      bk: s.bk,
    });
  }
  const wrr = s.wr >> 3;
  const wrc = s.wr & 7;
  for (let d = 0; d < 4; d++) {
    let nr = wrr + ORTHO_D[d][0];
    let nc = wrc + ORTHO_D[d][1];
    while (inB(nr, nc)) {
      const nwr = nr * 8 + nc;
      if (nwr === s.wk || nwr === s.bk) break;
      out.push({
        actionId: `R${sqToAlg(s.wr)}${sqToAlg(nwr)}`,
        wk: s.wk,
        wr: nwr,
        bk: s.bk,
      });
      nr += ORTHO_D[d][0];
      nc += ORTHO_D[d][1];
    }
  }
  return out;
}

function genDefenderMoves(s) {
  const out = [];
  const bkr = s.bk >> 3;
  const bkc = s.bk & 7;
  for (let i = 0; i < 8; i++) {
    const nr = bkr + KING_D[i][0];
    const nc = bkc + KING_D[i][1];
    if (!inB(nr, nc)) continue;
    const nbk = nr * 8 + nc;
    if (chebDist(nbk, s.wk) <= 1) continue;
    if (nbk === s.wr) {
      if (chebDist(s.wk, s.wr) > 1) {
        out.push({ wk: s.wk, wr: -1, bk: nbk, capturedRook: true });
      }
      continue;
    }
    if (rookAttacksClear(s.wr, nbk, s.wk)) continue;
    out.push({ wk: s.wk, wr: s.wr, bk: nbk, capturedRook: false });
  }
  return out;
}

/**
 * Strict 0-Tree K+R vs K DomainAdapter (`notree_core/contracts.mjs`).
 * Exposes ONLY immediate 1-step post-move static projections (zero `step` handles).
 */
export function createKREndgameAdapter() {
  const adapter = {
    name: "kr-vs-k-0tree",
    canonicalize(post) {
      return Object.freeze({
        wk: post.wk,
        wr: post.wr,
        bk: post.bk,
        d4Key: canonicalD4Key(post.wk, post.wr, post.bk),
        rawKey: `${post.wk}:${post.wr}:${post.bk}`,
      });
    },
    buildStencil(post) {
      const inCheck = rookAttacksClear(post.wr, post.bk, post.wk);
      const bkSafeMobility = computeStaticBkSafeMobility(post.wk, post.wr, post.bk);
      const hangingRook = chebDist(post.bk, post.wr) <= 1 && chebDist(post.wk, post.wr) > 1;
      const cage = computeStaticRookCage(post.wk, post.wr, post.bk);
      const dr = Math.abs((post.wk >> 3) - (post.bk >> 3));
      const dc = Math.abs((post.wk & 7) - (post.bk & 7));
      const bkr = post.bk >> 3;
      const bkc = post.bk & 7;
      return Object.freeze({
        inCheck,
        bkSafeMobility,
        hangingRook,
        floodArea: cage.floodArea,
        rectArea: cage.rectArea,
        kManh: dr + dc,
        kCheb: Math.max(dr, dc),
        isDirectOpposition: (dr === 2 && dc === 0) || (dc === 2 && dr === 0),
        isKnightStance: (dr === 2 && dc === 1) || (dr === 1 && dc === 2),
        rBkCheb: chebDist(post.wr, post.bk),
        bkEdgeDist: Math.min(bkr, 7 - bkr, bkc, 7 - bkc),
      });
    },
    ratchetState(post) {
      return Object.freeze({
        halfmove: post.halfmove ?? 0,
        whitePlies: post.whitePlies ?? 0,
      });
    },
    immediateCandidates(state) {
      const moves = genAttackerMoves(state);
      return moves.map((m) => ({
        actionId: m.actionId,
        state: {
          wk: m.wk,
          wr: m.wr,
          bk: m.bk,
          halfmove: (state.halfmove ?? 0) + 1,
          whitePlies: (state.whitePlies ?? 0) + 1,
        },
      }));
    },
  };
  return assertDomainAdapter(adapter);
}

/**
 * Create a strict 0-Tree FieldOperator for `K+R vs K`.
 *
 * Modes:
 *   - `"v3"` (default): `V3-Hysteresis-0Tree` (`PIN-05`) — 6-tick contractive field
 *     + exponentially penalized decaying visit hysteresis on canonical Z2+D4 quotient
 *     keys + static box-area & King-opposition funnel + stalemate avoidance.
 *   - `"baseline"`: `Memoryless-Viability-0Tree` (`PARK-03` baseline) — keeps Rook
 *     safe and avoids stalemate via the same 6-tick contractive field, WITHOUT
 *     visit hysteresis or cage-area / opposition shrinkage.
 */
export function createV3KROperator(opts = {}) {
  const mode = opts.mode ?? "v3";
  const lambda = opts.lambda ?? 0.255;
  const d4Decay = opts.d4Decay ?? 0.90;
  const rawDecay = opts.rawDecay ?? 0.92;
  const name =
    opts.name ?? (mode === "baseline" ? "Memoryless-Viability-0Tree" : "V3-Hysteresis-0Tree");

  const hystD4 = new Map();
  const hystRaw = new Map();

  const operator = {
    name,
    regime: REGIMES.CORE_0TREE,
    mode,
    resetEpisode() {
      hystD4.clear();
      hystRaw.clear();
    },
    recordVisit(postStateOrCanon) {
      if (mode === "baseline") return;
      const wk = postStateOrCanon.wk;
      const wr = postStateOrCanon.wr;
      const bk = postStateOrCanon.bk;
      const d4 = postStateOrCanon.d4Key ?? canonicalD4Key(wk, wr, bk);
      const raw = postStateOrCanon.rawKey ?? `${wk}:${wr}:${bk}`;

      for (const [k, v] of hystD4) {
        const nv = v * d4Decay;
        if (nv < 1e-4) hystD4.delete(k);
        else hystD4.set(k, nv);
      }
      for (const [k, v] of hystRaw) {
        const nv = v * rawDecay;
        if (nv < 1e-4) hystRaw.delete(k);
        else hystRaw.set(k, nv);
      }
      hystD4.set(d4, (hystD4.get(d4) || 0) + 1.0);
      hystRaw.set(raw, (hystRaw.get(raw) || 0) + 1.0);
    },
    scoreCandidate(proj) {
      const cs = proj.canonicalState;
      const st = proj.stencil;
      const fld = runKRPressureField6Ticks(cs.wk, cs.wr, cs.bk, lambda);

      if (st.bkSafeMobility === 0 && st.inCheck) {
        return {
          score: -10000,
          rho: fld.rho,
          diagnostics: { terminal: "checkmate", floodArea: st.floodArea },
        };
      }
      if (st.bkSafeMobility === 0 && !st.inCheck) {
        return {
          score: 10000,
          rho: fld.rho,
          diagnostics: { terminal: "stalemate", floodArea: st.floodArea },
        };
      }
      if (st.hangingRook) {
        return {
          score: 9000,
          rho: fld.rho,
          diagnostics: { hazard: "hanging_rook", floodArea: st.floodArea },
        };
      }

      if (mode === "baseline") {
        // Pure memoryless viability barrier (PARK-03): keeps Rook safe & avoids stalemate
        // on equi-viable plateaus, without visit hysteresis or cage-shrinkage steering.
        const closePen = st.rBkCheb <= 2 ? 0.5 : 0.0;
        return {
          score: closePen,
          rho: fld.rho,
          diagnostics: { mode: "baseline", floodArea: st.floodArea },
        };
      }

      // V3-Hysteresis-0Tree: exponential visit penalty + monotone box-area & opposition funnel
      const vD4 = hystD4.get(cs.d4Key) || 0;
      const vRaw = hystRaw.get(cs.rawKey) || 0;
      const visitPenalty = 8.0 * Math.expm1(1.8 * vD4) + 12.0 * Math.expm1(2.2 * vRaw);
      const checkPen = st.inCheck ? 3.5 : 0.0;
      const closeRookPen = st.rBkCheb <= 2 ? (3 - st.rBkCheb) * 1.4 : 0.0;
      const oppBonus = st.isDirectOpposition ? 1.4 : st.isKnightStance ? 0.6 : 0.0;

      const score =
        0.85 * st.floodArea +
        0.35 * st.rectArea +
        2.2 * st.kManh +
        1.6 * st.bkEdgeDist +
        0.65 * fld.pressure +
        checkPen +
        closeRookPen -
        oppBonus +
        visitPenalty;

      return {
        score: +score.toFixed(6),
        rho: fld.rho,
        diagnostics: {
          mode: "v3",
          floodArea: st.floodArea,
          rectArea: st.rectArea,
          kManh: st.kManh,
          visitPenalty: +visitPenalty.toFixed(4),
          fieldPressure: +fld.pressure.toFixed(4),
        },
      };
    },
  };

  return assertFieldOperator(operator);
}

/**
 * Generate a deterministic 40-position open-board `K+R vs K` benchmark suite
 * with unique D4 canonical keys and well-separated non-trivial starting geometry.
 */
export function generateKRBenchmarkSuite(count = 40, seed = 0x5f3759df) {
  let rng = seed >>> 0;
  const rand = () => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) / 4294967296;
  };

  const suite = [];
  const seenD4 = new Set();
  while (suite.length < count) {
    const wk = Math.floor(rand() * 64);
    const wr = Math.floor(rand() * 64);
    const bkR = 1 + Math.floor(rand() * 6);
    const bkC = 1 + Math.floor(rand() * 6);
    const bk = bkR * 8 + bkC;

    if (wk === wr || wk === bk || wr === bk) continue;
    if (chebDist(wk, bk) < 3 || chebDist(wr, bk) < 3 || chebDist(wk, wr) < 2) continue;
    if (rookAttacksClear(wr, bk, wk)) continue;

    const d4 = canonicalD4Key(wk, wr, bk);
    if (seenD4.has(d4)) continue;
    seenD4.add(d4);

    suite.push({
      id: `kr_${String(suite.length + 1).padStart(2, "0")}`,
      wk,
      wr,
      bk,
      d4Key: d4,
      label: `WK=${sqToAlg(wk)} WR=${sqToAlg(wr)} BK=${sqToAlg(bk)}`,
    });
  }
  return suite;
}

/**
 * Stubborn fleeing lone-King defender:
 *   1. Captures an undefended Rook immediately if legal.
 *   2. Otherwise maximizes King distance from center + legal King degree
 *      (or `adversarial_cage` mode maximizing Rook flood-fill cage + distance from WK).
 */
function pickStubbornDefenderMove(state, defenderMode = "flee_center_deg") {
  const moves = genDefenderMoves(state);
  if (moves.length === 0) return null;
  for (const m of moves) {
    if (m.capturedRook) return m;
  }
  let best = moves[0];
  let bestVal = -Infinity;
  for (const m of moves) {
    const r = m.bk >> 3;
    const c = m.bk & 7;
    const centerDist = Math.abs(r - 3.5) + Math.abs(c - 3.5);
    const deg = computeStaticBkSafeMobility(m.wk, m.wr, m.bk);
    let val;
    if (defenderMode === "flee_center_deg") {
      val = centerDist + deg;
    } else {
      const cage = computeStaticRookCage(m.wk, m.wr, m.bk);
      val = cage.floodArea + 0.5 * chebDist(m.bk, m.wk) + 0.3 * deg;
    }
    if (val > bestVal) {
      bestVal = val;
      best = m;
    }
  }
  return best;
}

function playSingleKRGame(adapter, operator, startPos, defenderMode = "flee_center_deg") {
  operator.resetEpisode();
  let state = {
    wk: startPos.wk,
    wr: startPos.wr,
    bk: startPos.bk,
    halfmove: 0,
    whitePlies: 0,
  };

  const repCounts = new Map();
  let result = "draw_100_ply_cap";
  let maxRho = 0;
  let treePliesObserved = 0;
  let decisions = 0;

  for (let wStep = 0; wStep < 100; wStep++) {
    const wRepKey = `${state.wk}:${state.wr}:${state.bk}:W`;
    const wCount = (repCounts.get(wRepKey) || 0) + 1;
    repCounts.set(wRepKey, wCount);
    if (wCount >= 3) {
      result = "draw_3fold";
      break;
    }
    if (state.halfmove >= 100) {
      result = "draw_50move";
      break;
    }

    const dec = runZeroTreeDecision(adapter, operator, state);
    decisions++;
    if (dec.treePlies !== 0) treePliesObserved = dec.treePlies;
    if (dec.rho !== null && dec.rho > maxRho) maxRho = dec.rho;

    const chosenCand = adapter
      .immediateCandidates(state)
      .find((c) => c.actionId === dec.actionId);
    assert.ok(chosenCand, `Missing candidate for chosen actionId=${dec.actionId}`);

    operator.recordVisit(adapter.canonicalize(chosenCand.state));
    state = chosenCand.state;

    // Check Black reply availability / checkmate / stalemate
    const bMoves = genDefenderMoves(state);
    if (bMoves.length === 0) {
      result = rookAttacksClear(state.wr, state.bk, state.wk) ? "checkmate" : "stalemate";
      break;
    }

    const bRepKey = `${state.wk}:${state.wr}:${state.bk}:B`;
    const bCount = (repCounts.get(bRepKey) || 0) + 1;
    repCounts.set(bRepKey, bCount);
    if (bCount >= 3) {
      result = "draw_3fold";
      break;
    }
    if (state.halfmove >= 100) {
      result = "draw_50move";
      break;
    }

    const bm = pickStubbornDefenderMove(state, defenderMode);
    if (bm.capturedRook) {
      result = "rook_lost";
      break;
    }
    state = {
      wk: bm.wk,
      wr: bm.wr,
      bk: bm.bk,
      halfmove: state.halfmove + 1,
      whitePlies: state.whitePlies,
    };
  }

  return {
    id: startPos.id,
    result,
    whitePlies: state.whitePlies,
    totalHalfmoves: state.halfmove,
    decisions,
    maxRho: +maxRho.toFixed(4),
    treePlies: treePliesObserved,
  };
}

function evaluateSuiteForOperator(adapter, operator, suite, defenderMode) {
  const counts = {
    checkmate: 0,
    stalemate: 0,
    rook_lost: 0,
    draw_3fold: 0,
    draw_50move: 0,
    draw_100_ply_cap: 0,
  };
  let winPliesSum = 0;
  let maxRho = 0;
  let maxTreePlies = 0;
  let totalDecisions = 0;
  const games = [];

  for (const pos of suite) {
    const g = playSingleKRGame(adapter, operator, pos, defenderMode);
    counts[g.result] = (counts[g.result] || 0) + 1;
    if (g.result === "checkmate") winPliesSum += g.whitePlies;
    if (g.maxRho > maxRho) maxRho = g.maxRho;
    if (g.treePlies > maxTreePlies) maxTreePlies = g.treePlies;
    totalDecisions += g.decisions;
    games.push(g);
  }

  const n = suite.length;
  return {
    operatorName: operator.name,
    regime: operator.regime,
    defenderMode,
    games: n,
    totalDecisions,
    treePlies: maxTreePlies,
    maxRho: +maxRho.toFixed(4),
    counts,
    checkmatePct: +((counts.checkmate / n) * 100).toFixed(1),
    rookLossPct: +((counts.rook_lost / n) * 100).toFixed(1),
    stalematePct: +((counts.stalemate / n) * 100).toFixed(1),
    meanAttackerPliesToMate: counts.checkmate > 0 ? +(winPliesSum / counts.checkmate).toFixed(2) : null,
    sampleGames: games.slice(0, 6),
  };
}

/**
 * Run the full 40-position open-board `K+R vs K` strict 0-Tree benchmark comparing
 * `Memoryless-Viability-0Tree` vs `V3-Hysteresis-0Tree`.
 */
export function runV3KRBenchmark() {
  const adapter = createKREndgameAdapter();
  const suite = generateKRBenchmarkSuite(40, 0x5f3759df);

  const baselineOp = createV3KROperator({ mode: "baseline" });
  const v3Op = createV3KROperator({ mode: "v3" });

  const baselineFlee = evaluateSuiteForOperator(adapter, baselineOp, suite, "flee_center_deg");
  const v3Flee = evaluateSuiteForOperator(adapter, v3Op, suite, "flee_center_deg");
  const baselineCage = evaluateSuiteForOperator(adapter, baselineOp, suite, "adversarial_cage");
  const v3Cage = evaluateSuiteForOperator(adapter, v3Op, suite, "adversarial_cage");

  return {
    regime: REGIMES.CORE_0TREE,
    treePlies: Math.max(baselineFlee.treePlies, v3Flee.treePlies, baselineCage.treePlies, v3Cage.treePlies),
    suiteSize: suite.length,
    baselineFlee,
    v3Flee,
    baselineCage,
    v3Cage,
  };
}

// CLI execution & self-test assertions
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = runV3KRBenchmark();

  console.log("=== PIN-05: V3-Hysteresis-0Tree vs Memoryless-Viability-0Tree (K+R vs K) ===");
  console.log(`Regime: ${res.regime} | Suite: ${res.suiteSize} open-board positions | treePlies=${res.treePlies}`);
  console.log("");
  console.log("Defender: Stubborn Fleeing (capture undefended R, else max distFromCenter + degree)");
  console.log(
    `  Baseline (${res.baselineFlee.operatorName}): mate=${res.baselineFlee.counts.checkmate}/${res.suiteSize} (${res.baselineFlee.checkmatePct}%), ` +
      `rookLoss=${res.baselineFlee.counts.rook_lost}, stalemate=${res.baselineFlee.counts.stalemate}, ` +
      `3fold=${res.baselineFlee.counts.draw_3fold}, 50move=${res.baselineFlee.counts.draw_50move}, maxRho=${res.baselineFlee.maxRho}`
  );
  console.log(
    `  V3-Hyst  (${res.v3Flee.operatorName}):        mate=${res.v3Flee.counts.checkmate}/${res.suiteSize} (${res.v3Flee.checkmatePct}%), ` +
      `rookLoss=${res.v3Flee.counts.rook_lost}, stalemate=${res.v3Flee.counts.stalemate}, ` +
      `3fold=${res.v3Flee.counts.draw_3fold}, 50move=${res.v3Flee.counts.draw_50move}, avgPlies=${res.v3Flee.meanAttackerPliesToMate}, maxRho=${res.v3Flee.maxRho}`
  );
  console.log("");
  console.log("Defender: Adversarial Cage-Maximizer (secondary robustness check)");
  console.log(
    `  Baseline (${res.baselineCage.operatorName}): mate=${res.baselineCage.counts.checkmate}/${res.suiteSize} (${res.baselineCage.checkmatePct}%), ` +
      `rookLoss=${res.baselineCage.counts.rook_lost}, 3fold=${res.baselineCage.counts.draw_3fold}`
  );
  console.log(
    `  V3-Hyst  (${res.v3Cage.operatorName}):        mate=${res.v3Cage.counts.checkmate}/${res.suiteSize} (${res.v3Cage.checkmatePct}%), ` +
      `rookLoss=${res.v3Cage.counts.rook_lost}, stalemate=${res.v3Cage.counts.stalemate}, avgPlies=${res.v3Cage.meanAttackerPliesToMate}`
  );

  // Self-test assertions
  assert.equal(res.treePlies, 0, "Strict 0-Tree invariant violated");
  assert.ok(res.v3Flee.maxRho < 1.0 && res.baselineFlee.maxRho < 1.0, "Contraction factor rho must be < 1");
  assert.equal(res.baselineFlee.counts.rook_lost, 0, "Baseline must suffer 0% Rook losses");
  assert.equal(res.v3Flee.counts.rook_lost, 0, "V3 must suffer 0% Rook losses");
  assert.equal(res.v3Cage.counts.rook_lost, 0, "V3 (cage defender) must suffer 0% Rook losses");
  assert.ok(
    res.v3Flee.checkmatePct >= 85.0,
    `Expected V3 checkmate conversion >= 85%, got ${res.v3Flee.checkmatePct}%`
  );
  assert.ok(
    res.v3Cage.checkmatePct >= 85.0,
    `Expected V3 (cage defender) checkmate conversion >= 85%, got ${res.v3Cage.checkmatePct}%`
  );
  assert.ok(
    res.v3Flee.checkmatePct > res.baselineFlee.checkmatePct + 50.0,
    "V3-Hysteresis must strongly outperform Memoryless baseline"
  );

  console.log("\nPASS: notree_core/operators/v3_kr_hysteresis.mjs ALL ASSERTIONS PASSED");
}
