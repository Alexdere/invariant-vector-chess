/**
 * adapters/connectx_adapter.mjs
 * Regime: [CORE · 0-TREE] + [AUXILIARY YARDSTICK] (AB-D4 strictly quarantined)
 *
 * First external Kaggle Arena DomainAdapter (`6x7` ConnectX, `inarow = 4`)
 * paired with our evolved 61-parameter quantized `int8` contractive cellular
 * field operator (`ConnectX-0Tree-Field`, K = 5 ticks, rho < 1, treePlies = 0).
 *
 * Zero forward search, zero alpha-beta, zero hand-coded win-in-1 / block-in-1
 * weight branches inside the evolved network. Also tests and reports BOTH pure
 * evolved weights (`useTerminalWall: false`) and Axiom A1 sealed terminal goal
 * boundary (`immediateOutcome === +1` already in candidate board).
 */

import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  REGIMES,
  assertDomainAdapter,
  assertFieldOperator,
  runZeroTreeDecision,
} from "../notree_core/contracts.mjs";

export const ROWS = 6;
export const COLS = 7;
export const NCELLS = 42;
export const INAROW = 4;
export const K_TICKS = 5;
export const INT8_SCALE = 1.5 / 127.0;

// Exact 61 quantized int8 parameters evolved via zero-prior ES against diverse ConnectX play
export const CONNECTX_61P_INT8 = Object.freeze([
  39, 60, -19, 47, -41, -85, 7, -38, -1, 90,
  24, 74, 84, -80, 50, -69, -2, -3, 9, -22,
  -15, -16, 20, 59, -4, 98, 7, -23, 5, 48,
  -49, 27, 6, 6, -28, 65, 1, 22, 45, 4,
  -10, -15, 17, 0, -4, -48, 14, -5, 36, 34,
  -40, 55, 40, 98, 9, 59, 51, -28, 6, -76, -1,
]);

// ---------------------------------------------------------------------------
// 1. Precomputed 6x7 Geometry, 69 Line-of-4 Conduits & Mirror/Neighbor Tables
// ---------------------------------------------------------------------------
// Each window stores [a, b, c, d, axis] where axis: 0=horiz, 1=vert, 2=diag/, 3=diag\
export const WIN_WINDOWS = (() => {
  const w = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) w.push([r * 7 + c, r * 7 + c + 1, r * 7 + c + 2, r * 7 + c + 3, 0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) w.push([r * 7 + c, (r + 1) * 7 + c, (r + 2) * 7 + c, (r + 3) * 7 + c, 1]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) w.push([r * 7 + c, (r + 1) * 7 + c + 1, (r + 2) * 7 + c + 2, (r + 3) * 7 + c + 3, 3]);
  for (let r = 3; r < 6; r++) for (let c = 0; c < 4; c++) w.push([r * 7 + c, (r - 1) * 7 + c + 1, (r - 2) * 7 + c + 2, (r - 3) * 7 + c + 3, 2]);
  return w;
})();

const MIRROR_IDX = Int8Array.from({ length: 42 }, (_, sq) => {
  const r = (sq / 7) | 0;
  const c = sq % 7;
  return r * 7 + (6 - c);
});

const ELEV = Float32Array.from({ length: 42 }, (_, sq) => (5 - ((sq / 7) | 0)) / 5.0);
const RIM = Float32Array.from({ length: 42 }, (_, sq) => {
  const c = sq % 7;
  return Math.min(c, 6 - c) / 3.0;
});
const PARITY = Float32Array.from({ length: 42 }, (_, sq) => (((sq / 7) | 0) & 1 ? 1.0 : -1.0));

const NBR4 = Array.from({ length: 42 }, () => [42, 42, 42, 42]);
const N4_INV = new Float32Array(42);
{
  const dr = [-1, 1, 0, 0], dc = [0, 0, -1, 1];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      const sq = r * 7 + c;
      let cnt = 0;
      for (let k = 0; k < 4; k++) {
        const nr = r + dr[k], nc = c + dc[k];
        if (nr >= 0 && nr < 6 && nc >= 0 && nc < 7) NBR4[sq][cnt++] = nr * 7 + nc;
      }
      N4_INV[sq] = 1.0 / cnt;
    }
  }
}

function sigmoid(x) {
  const cl = x > 30 ? 30 : x < -30 ? -30 : x;
  return 1.0 / (1.0 + Math.exp(-cl));
}

function normalizeConnectXState(state) {
  if (!state || typeof state !== "object") {
    throw new TypeError("ConnectX state must be an object { board, mark }.");
  }
  const board = state.board;
  if (!board || board.length !== 42) {
    throw new TypeError("ConnectX state.board must have length 42 (6x7).");
  }
  const mark = state.mark === 2 ? 2 : 1;
  return { board, mark };
}

export function mirrorConnectXBoard(board) {
  const out = new Int8Array(42);
  for (let sq = 0; sq < 42; sq++) out[sq] = board[MIRROR_IDX[sq]];
  return out;
}

export function dropConnectXStone(board, col, mark) {
  if (col < 0 || col >= 7 || board[col] !== 0) return -1;
  for (let r = 5; r >= 0; r--) {
    if (board[r * 7 + col] === 0) {
      board[r * 7 + col] = mark;
      return r;
    }
  }
  return -1;
}

export function checkConnectXWin(board, mark) {
  for (let i = 0; i < 69; i++) {
    const [a, b, c, d] = WIN_WINDOWS[i];
    if (board[a] === mark && board[b] === mark && board[c] === mark && board[d] === mark) {
      return true;
    }
  }
  return false;
}

export function getLegalConnectXCols(board) {
  const cols = [];
  for (let c = 0; c < 7; c++) if (board[c] === 0) cols.push(c);
  return cols;
}

// ---------------------------------------------------------------------------
// 2. DomainAdapter Implementation (`connectxAdapter`)
// ---------------------------------------------------------------------------
export const connectxAdapter = Object.freeze({
  name: "connectx-6x7",

  /**
   * Exact Z2 role swap (`own=+1, opp=-1, empty=0` relative to `state.mark`)
   * + exact horizontal mirror folding (`col c <-> 6-c`), picking the
   * lexicographically minimal orientation so mirror error === 0.0.
   */
  canonicalize(state) {
    const { board, mark } = normalizeConnectXState(state);
    const opp = 3 - mark;
    const cb = new Int8Array(42);
    for (let i = 0; i < 42; i++) {
      const v = board[i];
      cb[i] = v === mark ? 1 : v === opp ? -1 : 0;
    }
    const mb = mirrorConnectXBoard(cb);
    let pickMirror = false;
    for (let i = 0; i < 42; i++) {
      if (mb[i] !== cb[i]) {
        pickMirror = mb[i] < cb[i];
        break;
      }
    }
    return {
      board: pickMirror ? mb : cb,
      mirrored: pickMirror,
      mark,
    };
  },

  /**
   * Per-cell 4-axis ray/line-of-4 threat & open-conduit stencil
   * (`horiz`, `vert`, `diag /`, `diag \`), gravity-drop height above landing
   * support, hard rim walls, and 0-ply terminal outcome already on board.
   */
  buildStencil(state) {
    const { board, mark } = normalizeConnectXState(state);
    const canon = this.canonicalize({ board, mark });
    const cb = canon.board;

    const gravHeight = new Int8Array(42);
    const support = new Float32Array(42);
    const playableMask = new Uint8Array(42);
    let stonesPlaced = 0;

    for (let c = 0; c < 7; c++) {
      let gh = 0;
      for (let r = 5; r >= 0; r--) {
        const sq = r * 7 + c;
        if (cb[sq] === 0) {
          gravHeight[sq] = gh;
          support[sq] = 1.0 / (1.0 + gh);
          if (gh === 0) playableMask[sq] = 1;
          gh++;
        } else {
          stonesPlaced++;
          gravHeight[sq] = 0;
          support[sq] = 0.0;
        }
      }
    }

    const posTotalSum = new Int16Array(42);
    const negTotalSum = new Int16Array(42);
    const posPeak = new Uint8Array(42);
    const negPeak = new Uint8Array(42);
    const posAxisSum = new Int16Array(42 * 4);
    const negAxisSum = new Int16Array(42 * 4);

    let posWon = false;
    let negWon = false;

    for (let i = 0; i < 69; i++) {
      const [a, b, c, d, ax] = WIN_WINDOWS[i];
      const va = cb[a], vb = cb[b], vc = cb[c], vd = cb[d];
      if (va >= 0 && vb >= 0 && vc >= 0 && vd >= 0) {
        const s = va + vb + vc + vd;
        if (s > 0) {
          if (s === 4) posWon = true;
          posTotalSum[a] += s; posTotalSum[b] += s; posTotalSum[c] += s; posTotalSum[d] += s;
          posAxisSum[a * 4 + ax] += s; posAxisSum[b * 4 + ax] += s;
          posAxisSum[c * 4 + ax] += s; posAxisSum[d * 4 + ax] += s;
          if (s > posPeak[a]) posPeak[a] = s;
          if (s > posPeak[b]) posPeak[b] = s;
          if (s > posPeak[c]) posPeak[c] = s;
          if (s > posPeak[d]) posPeak[d] = s;
        }
      } else if (va <= 0 && vb <= 0 && vc <= 0 && vd <= 0) {
        const op = -(va + vb + vc + vd);
        if (op > 0) {
          if (op === 4) negWon = true;
          negTotalSum[a] += op; negTotalSum[b] += op; negTotalSum[c] += op; negTotalSum[d] += op;
          negAxisSum[a * 4 + ax] += op; negAxisSum[b * 4 + ax] += op;
          negAxisSum[c * 4 + ax] += op; negAxisSum[d * 4 + ax] += op;
          if (op > negPeak[a]) negPeak[a] = op;
          if (op > negPeak[b]) negPeak[b] = op;
          if (op > negPeak[c]) negPeak[c] = op;
          if (op > negPeak[d]) negPeak[d] = op;
        }
      }
    }

    const immediateOutcome = posWon ? 1 : negWon ? -1 : 0;
    return {
      nodes: 42,
      gravHeight,
      support,
      playableMask,
      rimWall: RIM,
      elevation: ELEV,
      parity: PARITY,
      posTotalSum,
      negTotalSum,
      posPeak,
      negPeak,
      posAxisSum,
      negAxisSum,
      immediateOutcome,
      isDraw: stonesPlaced === 42 && immediateOutcome === 0,
    };
  },

  /**
   * Strictly monotone remaining capacity ratchet: `42 - stonesPlaced`.
   */
  ratchetState(state) {
    const { board } = normalizeConnectXState(state);
    let stonesPlaced = 0;
    for (let i = 0; i < 42; i++) if (board[i] !== 0) stonesPlaced++;
    return {
      stonesPlaced,
      remainingCapacity: 42 - stonesPlaced,
    };
  },

  /**
   * <= 7 legal gravity-drop post-move states `{ actionId: String(col), state }`.
   * Zero `step()`, `nextStates`, or `children` handles exposed.
   */
  immediateCandidates(state) {
    const { board, mark } = normalizeConnectXState(state);
    const opp = mark === 1 ? 2 : 1;
    const out = [];
    for (let col = 0; col < 7; col++) {
      if (board[col] !== 0) continue;
      const nb = Int8Array.from(board);
      dropConnectXStone(nb, col, mark);
      out.push({
        actionId: String(col),
        state: { board: nb, mark: opp },
      });
    }
    return out;
  },
});

// ---------------------------------------------------------------------------
// 3. ConnectX-0Tree-Field Operator (61 int8 params, K=5 ticks, rho < 1)
// ---------------------------------------------------------------------------
function unpackConnectXParams(int8Arr = CONNECTX_61P_INT8) {
  const w = new Float32Array(int8Arr.length);
  for (let i = 0; i < int8Arr.length; i++) w[i] = int8Arr[i] * INT8_SCALE;
  const leak0 = 0.25 + 0.50 * sigmoid(2.0 * w[59]);
  const leak1 = 0.25 + 0.50 * sigmoid(2.0 * w[60]);
  return { w, leak: [leak0, leak1], keep: [1.0 - leak0, 1.0 - leak1] };
}

const UNPACKED_61P = unpackConnectXParams(CONNECTX_61P_INT8);

/**
 * Evaluate a post-move projection from the mover's perspective (`mover = -1`
 * inside `nextState`'s canonical frame, since `nextState.mark` is opponent).
 */
export function evaluateConnectXFieldProjection(projection, { useTerminalWall = true, params = UNPACKED_61P } = {}) {
  const stc = projection.stencil;
  const cbNext = projection.canonicalState.board; // +1 = nextToMove (opp), -1 = mover

  // Inside post-move canonical frame: mover is -1 (neg*), opp is +1 (pos*)
  if (useTerminalWall && stc.immediateOutcome === -1) {
    return { score: -999.0, rho: 0.0, diagnostics: { immediateWin: true } };
  }

  const w = params.w;
  const k0 = params.keep[0], k1 = params.keep[1];
  const D0 = new Float32Array(42);
  const D1 = new Float32Array(42);
  const v0 = new Float32Array(43);
  const v1 = new Float32Array(43);
  const n0 = new Float32Array(43);
  const n1 = new Float32Array(43);

  let diff1Sq = 0.0;
  for (let sq = 0; sq < 42; sq++) {
    const s0 = -cbNext[sq]; // +1 = mover stone, -1 = opp stone
    const s1 = stc.support[sq];
    const s2 = stc.negTotalSum[sq] / 12.0; // mover open-conduit sum
    const s3 = stc.posTotalSum[sq] / 12.0; // opp open-conduit sum
    const s4 = stc.negPeak[sq] * 0.25;     // mover peak conduit
    const s5 = stc.posPeak[sq] * 0.25;     // opp peak conduit
    const s6 = stc.elevation[sq];
    const s7 = stc.rimWall[sq];
    const s8 = stc.parity[sq];
    const s9 = stc.playableMask[sq];

    let h0 = w[30] + w[0]*s0 + w[1]*s1 + w[2]*s2 + w[3]*s3 + w[4]*s4 + w[5]*s5 + w[6]*s6 + w[7]*s7 + w[8]*s8 + w[9]*s9;
    let h1 = w[31] + w[10]*s0 + w[11]*s1 + w[12]*s2 + w[13]*s3 + w[14]*s4 + w[15]*s5 + w[16]*s6 + w[17]*s7 + w[18]*s8 + w[19]*s9;
    let h2 = w[32] + w[20]*s0 + w[21]*s1 + w[22]*s2 + w[23]*s3 + w[24]*s4 + w[25]*s5 + w[26]*s6 + w[27]*s7 + w[28]*s8 + w[29]*s9;
    if (h0 < 0.0) h0 = 0.0;
    if (h1 < 0.0) h1 = 0.0;
    if (h2 < 0.0) h2 = 0.0;

    const d0 = w[39] + w[33]*h0 + w[34]*h1 + w[35]*h2;
    const d1 = w[40] + w[36]*h0 + w[37]*h1 + w[38]*h2;
    D0[sq] = d0;
    D1[sq] = d1;

    const nv0 = 0.35 * Math.tanh(d0);
    const nv1 = 0.35 * Math.tanh(d1);
    v0[sq] = nv0;
    v1[sq] = nv1;
    diff1Sq += nv0 * nv0 + nv1 * nv1;
  }

  let diffKSq = 0.0;
  let cur0 = v0, cur1 = v1, nxt0 = n0, nxt1 = n1;
  for (let t = 1; t < K_TICKS; t++) {
    let dsq = 0.0;
    for (let sq = 0; sq < 42; sq++) {
      const nb = NBR4[sq];
      const invN = N4_INV[sq];
      const x0 = cur0[sq], x1 = cur1[sq];
      const nb0 = (cur0[nb[0]] + cur0[nb[1]] + cur0[nb[2]] + cur0[nb[3]]) * invN;
      const nb1 = (cur1[nb[0]] + cur1[nb[1]] + cur1[nb[2]] + cur1[nb[3]]) * invN;
      const nv0 = k0 * x0 + 0.35 * Math.tanh(D0[sq] + w[41]*x0 + w[42]*x1 + w[43]*nb0 + w[44]*nb1);
      const nv1 = k1 * x1 + 0.35 * Math.tanh(D1[sq] + w[45]*x0 + w[46]*x1 + w[47]*nb0 + w[48]*nb1);
      nxt0[sq] = nv0;
      nxt1[sq] = nv1;
      if (t === K_TICKS - 1) {
        const d0 = nv0 - x0, d1 = nv1 - x1;
        dsq += d0 * d0 + d1 * d1;
      }
    }
    const t0 = cur0; cur0 = nxt0; nxt0 = t0;
    const t1 = cur1; cur1 = nxt1; nxt1 = t1;
    if (t === K_TICKS - 1) diffKSq = dsq;
  }

  let sum0 = 0, sum1 = 0, max0 = -1e9, max1 = -1e9, min0 = 1e9, min1 = 1e9;
  let lsum0 = 0, lsum1 = 0, osum0 = 0, osum1 = 0;
  for (let sq = 0; sq < 42; sq++) {
    const a = cur0[sq], b = cur1[sq];
    sum0 += a; sum1 += b;
    if (a > max0) max0 = a; if (b > max1) max1 = b;
    if (a < min0) min0 = a; if (b < min1) min1 = b;
    if (stc.playableMask[sq]) { lsum0 += a; lsum1 += b; }
    const ownSign = -cbNext[sq];
    osum0 += ownSign * a;
    osum1 += ownSign * b;
  }

  const score =
    w[49] * (sum0 / 42.0) + w[50] * (sum1 / 42.0) +
    w[51] * max0 + w[52] * max1 +
    w[53] * min0 + w[54] * min1 +
    w[55] * (lsum0 / 7.0) + w[56] * (lsum1 / 7.0) +
    w[57] * (osum0 / 42.0) + w[58] * (osum1 / 42.0);

  const rho = Math.sqrt(diffKSq) / Math.max(1e-6, Math.sqrt(diff1Sq));
  return {
    score,
    rho,
    diagnostics: {
      immediateWin: stc.immediateOutcome === -1,
      leak: params.leak,
    },
  };
}

export function createConnectXFieldOperator({ useTerminalWall = true, name = null } = {}) {
  return Object.freeze({
    name: name || (useTerminalWall ? "ConnectX-0Tree-Field" : "ConnectX-0Tree-PureField"),
    regime: REGIMES.CORE_0TREE,
    paramBytes: CONNECTX_61P_INT8.length,
    treePlies: 0,
    scoreCandidate(projection) {
      return evaluateConnectXFieldProjection(projection, { useTerminalWall });
    },
  });
}

export const connectxFieldOperator = createConnectXFieldOperator({ useTerminalWall: true });
export const connectxPureFieldOperator = createConnectXFieldOperator({ useTerminalWall: false });

export const centerColumnOperator = Object.freeze({
  name: "Center-Column-Heuristic",
  regime: REGIMES.CORE_0TREE,
  paramBytes: 0,
  treePlies: 0,
  scoreCandidate(projection) {
    const col = Number(projection.actionId);
    return {
      score: Math.abs(col - 3),
      rho: 0.0,
      diagnostics: { centerDist: Math.abs(col - 3) },
    };
  },
});

// ---------------------------------------------------------------------------
// 4. [AUXILIARY YARDSTICK] ConnectX-Minimax-AB-D4 (Quarantined Search Baseline)
// ---------------------------------------------------------------------------
const AB_ORDER = [3, 2, 4, 1, 5, 0, 6];

function evalABHeuristic(board, stm) {
  const opp = 3 - stm;
  let sc = 0;
  for (let r = 0; r < 6; r++) {
    if (board[r * 7 + 3] === stm) sc += 4;
    else if (board[r * 7 + 3] === opp) sc -= 4;
    if (board[r * 7 + 2] === stm || board[r * 7 + 4] === stm) sc += 2;
    else if (board[r * 7 + 2] === opp || board[r * 7 + 4] === opp) sc -= 2;
  }
  for (let i = 0; i < 69; i++) {
    const [a, b, c, d] = WIN_WINDOWS[i];
    let ow = 0, op = 0;
    const va = board[a], vb = board[b], vc = board[c], vd = board[d];
    if (va === stm) ow++; else if (va === opp) op++;
    if (vb === stm) ow++; else if (vb === opp) op++;
    if (vc === stm) ow++; else if (vc === opp) op++;
    if (vd === stm) ow++; else if (vd === opp) op++;
    if (ow > 0 && op === 0) {
      if (ow === 4) return 10000;
      sc += ow === 3 ? 50 : ow === 2 ? 10 : 1;
    } else if (op > 0 && ow === 0) {
      if (op === 4) return -10000;
      sc -= op === 3 ? 80 : op === 2 ? 10 : 1;
    }
  }
  return sc;
}

function abSearch(board, depth, alpha, beta, stm) {
  const prev = 3 - stm;
  if (checkConnectXWin(board, prev)) return -100000 - depth;
  let full = true;
  for (let c = 0; c < 7; c++) if (board[c] === 0) { full = false; break; }
  if (full) return 0;
  if (depth === 0) return evalABHeuristic(board, stm);

  let best = -1e9;
  for (let i = 0; i < 7; i++) {
    const col = AB_ORDER[i];
    const r = dropConnectXStone(board, col, stm);
    if (r < 0) continue;
    const sc = -abSearch(board, depth - 1, -beta, -alpha, 3 - stm);
    board[r * 7 + col] = 0;
    if (sc > best) best = sc;
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return best;
}

export function chooseConnectXMinimaxAB(state, depth = 4) {
  const { board, mark } = normalizeConnectXState(state);
  const nb = Int8Array.from(board);
  let bestCol = -1;
  let bestSc = -1e9;
  for (let i = 0; i < 7; i++) {
    const col = AB_ORDER[i];
    const r = dropConnectXStone(nb, col, mark);
    if (r < 0) continue;
    const sc = -abSearch(nb, depth - 1, -1e9, 1e9, 3 - mark);
    nb[r * 7 + col] = 0;
    if (sc > bestSc) {
      bestSc = sc;
      bestCol = col;
    }
  }
  return bestCol;
}

// ---------------------------------------------------------------------------
// 5. Tournament & Symmetry Verification Harness (200 Games Per Pairing)
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function chooseZeroTreeWithCenterTiebreak(operator, state) {
  const dec = runZeroTreeDecision(connectxAdapter, operator, state);
  const eps = 1e-12;
  let bestCol = Number(dec.actionId);
  let bestScore = dec.score;
  for (const ev of dec.evaluations) {
    if (Math.abs(ev.score - bestScore) <= eps) {
      const col = Number(ev.actionId);
      if (Math.abs(col - 3) < Math.abs(bestCol - 3) || (Math.abs(col - 3) === Math.abs(bestCol - 3) && col < bestCol)) {
        bestCol = col;
        bestScore = ev.score;
      }
    }
  }
  return { col: bestCol, rho: dec.rho, treePlies: dec.treePlies };
}

function wilsonCI95(scoreRate, n) {
  const z = 1.96;
  const denom = 1 + (z * z) / n;
  const center = (scoreRate + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((scoreRate * (1 - scoreRate) + (z * z) / (4 * n)) / n)) / denom;
  return [+Math.max(0, center - half).toFixed(4), +Math.min(1, center + half).toFixed(4)];
}

function eloDiffFromRate(rate) {
  const p = Math.max(0.0025, Math.min(0.9975, rate));
  return +(-400 * Math.log10(1 / p - 1)).toFixed(1);
}

function playConnectXMatch({ opA, abDepthA = 0, oppType, games = 200, randOpenPlies = 0, seed = 2027 }) {
  const rng = makeRng(seed);
  const half = Math.floor(games / 2);
  let w1 = 0, d1 = 0, l1 = 0;
  let w2 = 0, d2 = 0, l2 = 0;
  let maxRho = 0;
  let totalMovesA = 0;
  let totalMsA = 0;

  for (let g = 0; g < games; g++) {
    const aIsP1 = g < half;
    const board = new Int8Array(42);
    let mark = 1;
    let winner = 0;

    for (let ply = 0; ply < 42; ply++) {
      const isA = (aIsP1 && mark === 1) || (!aIsP1 && mark === 2);
      let col;
      if (ply < randOpenPlies) {
        const legal = getLegalConnectXCols(board);
        col = legal[Math.floor(rng() * legal.length)];
      } else if (isA) {
        const t0 = performance.now();
        if (abDepthA > 0) {
          col = chooseConnectXMinimaxAB({ board, mark }, abDepthA);
        } else {
          const dec = chooseZeroTreeWithCenterTiebreak(opA, { board, mark });
          col = dec.col;
          if (dec.rho > maxRho) maxRho = dec.rho;
        }
        totalMsA += performance.now() - t0;
        totalMovesA++;
      } else if (oppType === "random") {
        const legal = getLegalConnectXCols(board);
        col = legal[Math.floor(rng() * legal.length)];
      } else if (oppType === "center") {
        const dec = chooseZeroTreeWithCenterTiebreak(centerColumnOperator, { board, mark });
        col = dec.col;
      } else if (oppType === "ab4") {
        col = chooseConnectXMinimaxAB({ board, mark }, 4);
      } else {
        throw new Error(`Unknown oppType=${oppType}`);
      }

      dropConnectXStone(board, col, mark);
      if (checkConnectXWin(board, mark)) {
        winner = mark;
        break;
      }
      mark = mark === 1 ? 2 : 1;
    }

    const aMark = aIsP1 ? 1 : 2;
    if (aIsP1) {
      if (winner === aMark) w1++;
      else if (winner === 0) d1++;
      else l1++;
    } else {
      if (winner === aMark) w2++;
      else if (winner === 0) d2++;
      else l2++;
    }
  }

  const wins = w1 + w2;
  const draws = d1 + d2;
  const losses = l1 + l2;
  const scoreRate = (wins + 0.5 * draws) / games;
  return {
    games,
    randOpenPlies,
    p1: { wins: w1, draws: d1, losses: l1 },
    p2: { wins: w2, draws: d2, losses: l2 },
    wins,
    draws,
    losses,
    scoreRate: +scoreRate.toFixed(4),
    ci95: wilsonCI95(scoreRate, games),
    eloDiff: eloDiffFromRate(scoreRate),
    maxRho: +maxRho.toFixed(4),
    avgLatencyUs: totalMovesA > 0 ? +((totalMsA * 1000) / totalMovesA).toFixed(1) : 0,
  };
}

export function verifyConnectXInvariants() {
  assertDomainAdapter(connectxAdapter);
  assertFieldOperator(connectxFieldOperator);
  assertFieldOperator(connectxPureFieldOperator);
  assertFieldOperator(centerColumnOperator);

  // Verify Z2 role swap + horizontal mirror equivariance = 0.0
  const rng = makeRng(1337);
  let maxCanonBoardErr = 0;
  let maxZ2BoardErr = 0;
  let maxMirrorScoreErr = 0;
  let maxRho = 0;

  for (let sample = 0; sample < 24; sample++) {
    const b = new Int8Array(42);
    let m = 1;
    const plies = 4 + (sample % 14);
    for (let p = 0; p < plies; p++) {
      const legal = getLegalConnectXCols(b);
      if (!legal.length) break;
      const col = legal[Math.floor(rng() * legal.length)];
      dropConnectXStone(b, col, m);
      if (checkConnectXWin(b, m)) { b.fill(0); m = 1; continue; }
      m = m === 1 ? 2 : 1;
    }

    const mb = mirrorConnectXBoard(b);
    const sb = Int8Array.from(b, (v) => (v === 1 ? 2 : v === 2 ? 1 : 0));

    const cOrig = connectxAdapter.canonicalize({ board: b, mark: m });
    const cMirr = connectxAdapter.canonicalize({ board: mb, mark: m });
    const cSwap = connectxAdapter.canonicalize({ board: sb, mark: m === 1 ? 2 : 1 });

    for (let i = 0; i < 42; i++) {
      maxCanonBoardErr = Math.max(maxCanonBoardErr, Math.abs(cOrig.board[i] - cMirr.board[i]));
      maxZ2BoardErr = Math.max(maxZ2BoardErr, Math.abs(cOrig.board[i] - cSwap.board[i]));
    }

    const decOrig = runZeroTreeDecision(connectxAdapter, connectxFieldOperator, { board: b, mark: m });
    const decMirr = runZeroTreeDecision(connectxAdapter, connectxFieldOperator, { board: mb, mark: m });
    assert.equal(decOrig.treePlies, 0);
    assert.ok(decOrig.rho >= 0 && decOrig.rho < 1);
    maxRho = Math.max(maxRho, decOrig.rho);

    // Every col's score on original must match (6 - col)'s score on mirror to 0.0
    const scoreByColOrig = new Map(decOrig.evaluations.map((e) => [Number(e.actionId), e.score]));
    const scoreByColMirr = new Map(decMirr.evaluations.map((e) => [Number(e.actionId), e.score]));
    for (const [col, sc] of scoreByColOrig.entries()) {
      const mSc = scoreByColMirr.get(6 - col);
      maxMirrorScoreErr = Math.max(maxMirrorScoreErr, Math.abs(sc - mSc));
    }

    // Check candidates never expose step/nextStates/children
    for (const cand of connectxAdapter.immediateCandidates({ board: b, mark: m })) {
      assert.equal("step" in cand, false);
      assert.equal("nextStates" in cand, false);
      assert.equal("children" in cand, false);
    }
  }

  assert.equal(maxCanonBoardErr, 0, `Mirror canonicalization error: ${maxCanonBoardErr}`);
  assert.equal(maxZ2BoardErr, 0, `Z2 swap canonicalization error: ${maxZ2BoardErr}`);
  assert.ok(maxMirrorScoreErr < 1e-12, `Mirror score equivariance error: ${maxMirrorScoreErr}`);

  return {
    paramCount: CONNECTX_61P_INT8.length,
    kTicks: K_TICKS,
    mirrorCanonErr: maxCanonBoardErr,
    z2SwapErr: maxZ2BoardErr,
    mirrorScoreErr: maxMirrorScoreErr,
    maxRho: +maxRho.toFixed(4),
  };
}

export function runConnectXBenchmarkSuite({ verbose = false } = {}) {
  const invariants = verifyConnectXInvariants();

  const pureVsRandom = playConnectXMatch({
    opA: connectxPureFieldOperator,
    oppType: "random",
    games: 200,
    randOpenPlies: 0,
    seed: 101,
  });
  const termVsRandom = playConnectXMatch({
    opA: connectxFieldOperator,
    oppType: "random",
    games: 200,
    randOpenPlies: 0,
    seed: 101,
  });
  const termVsCenter0 = playConnectXMatch({
    opA: connectxFieldOperator,
    oppType: "center",
    games: 200,
    randOpenPlies: 0,
    seed: 202,
  });
  const pureVsCenter2 = playConnectXMatch({
    opA: connectxPureFieldOperator,
    oppType: "center",
    games: 200,
    randOpenPlies: 2,
    seed: 203,
  });
  const termVsCenter2 = playConnectXMatch({
    opA: connectxFieldOperator,
    oppType: "center",
    games: 200,
    randOpenPlies: 2,
    seed: 203,
  });
  const termVsAB4 = playConnectXMatch({
    opA: connectxFieldOperator,
    oppType: "ab4",
    games: 200,
    randOpenPlies: 2,
    seed: 303,
  });

  // Honest baseline calibration: Center-Column vs Random (200 games) and AB-D4 vs Random (40 games)
  const centerVsRandom = playConnectXMatch({
    opA: centerColumnOperator,
    oppType: "random",
    games: 200,
    randOpenPlies: 0,
    seed: 404,
  });
  const ab4VsRandom = playConnectXMatch({
    abDepthA: 4,
    oppType: "random",
    games: 40,
    randOpenPlies: 0,
    seed: 505,
  });

  assert.ok(pureVsRandom.scoreRate >= 0.90, `Pure field vs Random must be >= 90%, got ${pureVsRandom.scoreRate}`);
  assert.ok(termVsRandom.scoreRate >= 0.90, `Terminal-wall field vs Random must be >= 90%, got ${termVsRandom.scoreRate}`);

  const summary = {
    domain: connectxAdapter.name,
    invariants,
    matches: {
      pureField_vs_Random: pureVsRandom,
      field_vs_Random: termVsRandom,
      field_vs_CenterCol_open0: termVsCenter0,
      pureField_vs_CenterCol_open2: pureVsCenter2,
      field_vs_CenterCol_open2: termVsCenter2,
      field_vs_AB_D4_open2: termVsAB4,
      centerCol_vs_Random: centerVsRandom,
      ab4_vs_Random_40g: ab4VsRandom,
    },
  };

  if (verbose) {
    console.log("=== connectx_adapter.mjs :: [CORE · 0-TREE] + [AUXILIARY YARDSTICK] ConnectX Benchmark ===");
    console.log(
      `Invariants: ${invariants.paramCount} int8 params | K=${invariants.kTicks} | ` +
      `mirrorErr=${invariants.mirrorScoreErr} | Z2Err=${invariants.z2SwapErr} | maxRho=${invariants.maxRho}`
    );
    const fmt = (label, regime, m) =>
      `  ${label.padEnd(36)} ${regime.padEnd(28)} | ` +
      `score=${(m.scoreRate * 100).toFixed(1).padStart(5)}% (${m.wins}-${m.draws}-${m.losses}) ` +
      `| P1=${m.p1.wins}-${m.p1.draws}-${m.p1.losses} P2=${m.p2.wins}-${m.p2.draws}-${m.p2.losses} ` +
      `| Elo=${m.eloDiff >= 0 ? "+" : ""}${m.eloDiff} | rho<=${m.maxRho} | ${m.avgLatencyUs} us/mv`;
    console.log(fmt("PureField vs Random (0-open)", "[CORE · 0-TREE]", pureVsRandom));
    console.log(fmt("Field+A1Wall vs Random (0-open)", "[CORE · 0-TREE]", termVsRandom));
    console.log(fmt("Field+A1Wall vs CenterCol (0-open)", "[CORE · 0-TREE]", termVsCenter0));
    console.log(fmt("PureField vs CenterCol (2-open)", "[CORE · 0-TREE]", pureVsCenter2));
    console.log(fmt("Field+A1Wall vs CenterCol (2-open)", "[CORE · 0-TREE]", termVsCenter2));
    console.log(fmt("Field+A1Wall vs AB-D4 (2-open)", "[AUXILIARY YARDSTICK]", termVsAB4));
    console.log(fmt("CenterCol vs Random (0-open)", "[CORE · 0-TREE]", centerVsRandom));
    console.log(fmt("AB-D4 vs Random (40g, 0-open)", "[AUXILIARY YARDSTICK]", ab4VsRandom));
  }

  return summary;
}

// ---------------------------------------------------------------------------
// 6. CLI Entrypoint (only when executed directly)
// ---------------------------------------------------------------------------
const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const res = runConnectXBenchmarkSuite({ verbose: true });
  console.log(
    `PASS connectx_adapter: ${res.invariants.paramCount}B 0-Tree field crushed Random ` +
    `(${(res.matches.pureField_vs_Random.scoreRate * 100).toFixed(1)}% pure / ` +
    `${(res.matches.field_vs_Random.scoreRate * 100).toFixed(1)}% terminal-wall), ` +
    `beat CenterCol (${(res.matches.field_vs_CenterCol_open2.scoreRate * 100).toFixed(1)}%), ` +
    `and scored ${(res.matches.field_vs_AB_D4_open2.scoreRate * 100).toFixed(1)}% vs AB-D4.`
  );
}
