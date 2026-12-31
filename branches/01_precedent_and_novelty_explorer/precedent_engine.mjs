/**
 * precedent_engine.mjs
 * Zero-dependency ES module connecting Invariant Vector Chess (684-param Z2 NCA)
 * positions, moves, and engine lines to 5 Precedent & Truth Sources:
 *   1. Offline CC0 ECO opening index (data/eco_openings_cc0.json)
 *   2. Local open-source PGN & Polyglot (.bin) indexer with spec-exact Polyglot Zobrist hashing
 *   3. Live Lichess OTB Masters API (explorer.lichess.ovh/masters)
 *   4. Live 7-piece Syzygy Endgame Tablebase API (tablebase.lichess.ovh/standard)
 *   5. Optional authenticated Lichess Billions Human/Player Explorer (LICHESS_API_TOKEN)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ECO_PATH = path.join(__dirname, "data", "eco_openings_cc0.json");
export const DEFAULT_CACHE_PATH = path.join(__dirname, "data", ".api_cache.json");

// ============================================================================
// 1. EXACT 684-PARAM Z2-EQUIVARIANT INVARIANT VECTOR AUTOMATON CONSTANTS
// ============================================================================
export const W_COUNT = 684;
export const NCA_TICKS = 6;
export const FILES = "abcdefgh";
export const PIECE_NAMES = ["Empty", "P", "N", "B", "R", "Q", "K"];
const PIECE_SYM = {
  1: "P", 2: "N", 3: "B", 4: "R", 5: "Q", 6: "K",
  "-1": "p", "-2": "n", "-3": "b", "-4": "r", "-5": "q", "-6": "k",
};
const SAN_PIECE_MAP = { N: 2, B: 3, R: 4, Q: 5, K: 6 };
const PROMO_MAP = { Q: 5, R: 4, B: 3, N: 2, q: 5, r: 4, b: 3, n: 2 };
const PROMO_CHAR = ["", "", "n", "b", "r", "q"];
const KNIGHT_D = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING_D   = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ROOK_D   = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const BISH_D   = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ALL_RAY_D = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];

// Exact C++20 Zero-Assumption Coherent Champion (Gen 70 INT8, 912 ASCII chars)
export const CHAMPION_B64 = "DhwOGeT3/eUPFxcHDPHt9djlCAcACAQCAQIT+wsE9PUOGfEOAt/uLRL2//rf+BwOCPYE/e4WGN4MyhQYzOgMEgv3AhoPAhUQIiXgJRfUBRvsDRQE+OwBCBXt/QLxGRUM8/f78gr/8RD2BQYMCuUPBuzn+hP/CfjeDhkHCvcUAhUO5w4R9NoM6/H3J+fy9xHyAwwZAw//CgcMBQv+zR4ACPb0Bv4AIC4MAu8XCwcAKPoJ9wACAAAZ8e4CABIBF/HzDgL+3wkY9A8O9fX5/Qb7EO0CEQ8W1xIK3hr24hP+6SINFPcH8DEeIAcH/x8a/QL15A4D9P0cAukVAN8HARLyD+/rAxQNAR8KGxIb+/rtEQgL9BTz5wgKHfv4C/X92P7jC/zy4Rbs/wYFDAQdEe8IAv7w8A3tFAkZDuUGKAAj+fH18hkKDgQK8fAN/uT18wD+Avj4BQjM7vERB/ktGCH63+YC/P8aAvbvG/saBxUbzfMLABT0BekWJRUaAgEm6+v5AvsR/+4a/fnxB/UT/AkVCAAMHgbnBhT3CBgCE+gS8tnP/P8FCyUTEwj7/DDqLQn6AQoA+vL98vMW3v4U/N4Q/+78GPzz6RHv8hcjAgwbAAUK4QP7+fHxAPXb7wMOxwEY5/zq1ffs/AwG4wgiB/H2/BLwFwoCC/n17QoV4PwB8w0KAP34AgQD+wUM/xUWLxPt+BMMEg0F9AHO9dch5grU6gvYDs0p6BPiFwgFAR3vAP3y7f0W3OYU7RME7Sj1Kg/6Bfrz1fPuAxEMGO4TAuwqAhfxCP/9Hvoi+wz2KwgR7Q8OARwSDxrx7/vq5AIE3xH9+RHxHhDt9swFEPgV/+T65u3/G/YB1/8OAAUD6vMD/goJGQcG/t8H7t3o/gok6+fy6SL9FB0cJAX5HQSt";

function sigmoid(x) { return 1.0 / (1.0 + Math.exp(-Math.max(-30, Math.min(30, x)))); }
function softplus(x) { return x > 20 ? x : Math.log1p(Math.exp(x)); }
function inB(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }

export function decodeGenomeB64(b64, outArr) {
  const raw = Buffer.from(b64.trim(), "base64").toString("binary");
  const out = outArr || new Float32Array(W_COUNT);
  out.fill(0);
  const scale = 1.5 / 127.0;
  for (let i = 0; i < Math.min(raw.length, W_COUNT); i++) {
    let v = raw.charCodeAt(i);
    if (v > 127) v -= 256;
    out[i] = v * scale;
  }
  return out;
}

export function unpackGenomeMeta(g) {
  const charges = new Float32Array(7);
  for (let t = 1; t <= 6; t++) charges[t] = 0.15 + 1.35 * sigmoid(2.0 * g[663 + t]);
  const leak = 0.08 + 0.35 * sigmoid(2.0 * g[682]);
  const xray = 0.10 + 0.40 * sigmoid(2.0 * g[683]);
  return { charges, leak, xray };
}

// ============================================================================
// 2. BOUNDED-SPACE CHESS CORE (FEN, 4-field EPD, SAN, UCI, Perft)
// ============================================================================
export const STARTPOS_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function initState() {
  const back = [4, 2, 3, 5, 6, 3, 2, 4];
  const b = new Int8Array(64);
  for (let x = 0; x < 8; x++) {
    b[x] = -back[x];
    b[8 + x] = -1;
    b[48 + x] = 1;
    b[56 + x] = back[x];
  }
  return { b, turn: 1, castle: 15, ep: -1, halfmove: 0, fullmove: 1 };
}

export function parseFEN(fen) {
  const parts = fen.trim().split(/\s+/);
  const rows = parts[0].split("/");
  if (rows.length !== 8) throw new Error(`Invalid FEN ranks: ${fen}`);
  const map = { P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6, p: -1, n: -2, b: -3, r: -4, q: -5, k: -6 };
  const b = new Int8Array(64);
  for (let r = 0; r < 8; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= "1" && ch <= "8") c += parseInt(ch, 10);
      else if (map[ch] !== undefined) b[r * 8 + c++] = map[ch];
      else throw new Error(`Invalid FEN char '${ch}' in ${fen}`);
    }
    if (c !== 8) throw new Error(`Invalid FEN rank width at rank ${8 - r}: ${fen}`);
  }
  const turn = parts[1] === "b" ? -1 : 1;
  let castle = 0;
  const cs = parts[2] || "-";
  if (cs.includes("K")) castle |= 1;
  if (cs.includes("Q")) castle |= 2;
  if (cs.includes("k")) castle |= 4;
  if (cs.includes("q")) castle |= 8;
  let ep = -1;
  if (parts[3] && parts[3] !== "-") {
    const f = FILES.indexOf(parts[3][0]);
    const rk = 8 - parseInt(parts[3][1], 10);
    if (f >= 0 && rk >= 0 && rk < 8) ep = rk * 8 + f;
  }
  const halfmove = parseInt(parts[4] || "0", 10) || 0;
  const fullmove = parseInt(parts[5] || "1", 10) || 1;
  return { b, turn, castle, ep, halfmove, fullmove };
}

export function toEPD(st) {
  let out = "";
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = st.b[r * 8 + c];
      if (p === 0) empty++;
      else { if (empty) { out += empty; empty = 0; } out += PIECE_SYM[p]; }
    }
    if (empty) out += empty;
    if (r < 7) out += "/";
  }
  let cs = "";
  if (st.castle & 1) cs += "K";
  if (st.castle & 2) cs += "Q";
  if (st.castle & 4) cs += "k";
  if (st.castle & 8) cs += "q";
  if (!cs) cs = "-";
  const epStr = st.ep >= 0 ? (FILES[st.ep & 7] + (8 - (st.ep >> 3))) : "-";
  return `${out} ${st.turn === 1 ? "w" : "b"} ${cs} ${epStr}`;
}

export function toFEN(st) {
  return `${toEPD(st)} ${st.halfmove} ${st.fullmove}`;
}

export function fenToEPD(fen) {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(" ");
}

export function countPieces(st) {
  let cnt = 0;
  for (let i = 0; i < 64; i++) if (st.b[i] !== 0) cnt++;
  return cnt;
}

export function isSquareAttacked(b, sq, bySide) {
  const r = sq >> 3, c = sq & 7;
  const pr = r + bySide;
  if (inB(pr, c - 1) && b[pr * 8 + c - 1] === bySide) return true;
  if (inB(pr, c + 1) && b[pr * 8 + c + 1] === bySide) return true;
  for (let i = 0; i < 8; i++) {
    const nr = r + KNIGHT_D[i][0], nc = c + KNIGHT_D[i][1];
    if (inB(nr, nc) && b[nr * 8 + nc] === 2 * bySide) return true;
  }
  for (let i = 0; i < 8; i++) {
    const nr = r + KING_D[i][0], nc = c + KING_D[i][1];
    if (inB(nr, nc) && b[nr * 8 + nc] === 6 * bySide) return true;
  }
  for (let d = 0; d < 4; d++) {
    const dr = ROOK_D[d][0], dc = ROOK_D[d][1];
    for (let k = 1; k < 8; k++) {
      const nr = r + dr * k, nc = c + dc * k;
      if (!inB(nr, nc)) break;
      const p = b[nr * 8 + nc];
      if (p !== 0) { if (p === 4 * bySide || p === 5 * bySide) return true; break; }
    }
  }
  for (let d = 0; d < 4; d++) {
    const dr = BISH_D[d][0], dc = BISH_D[d][1];
    for (let k = 1; k < 8; k++) {
      const nr = r + dr * k, nc = c + dc * k;
      if (!inB(nr, nc)) break;
      const p = b[nr * 8 + nc];
      if (p !== 0) { if (p === 3 * bySide || p === 5 * bySide) return true; break; }
    }
  }
  return false;
}

export function applyMove(st, m) {
  const b = new Int8Array(st.b);
  const p = b[m.f], ap = Math.abs(p), s = st.turn;
  const captured = b[m.t] !== 0 || !!m.epCap;
  let castle = st.castle, ep = -1;
  b[m.t] = m.promo ? m.promo * s : p;
  b[m.f] = 0;
  if (m.epCap) b[m.t + s * 8] = 0;
  if (ap === 1 && Math.abs(m.t - m.f) === 16) ep = (m.f + m.t) >> 1;
  if (m.castle === 1) { b[m.t - 1] = b[m.t + 1]; b[m.t + 1] = 0; }
  if (m.castle === 2) { b[m.t + 1] = b[m.t - 2]; b[m.t - 2] = 0; }
  if (m.f === 60 || m.t === 60) castle &= ~3;
  if (m.f === 63 || m.t === 63) castle &= ~1;
  if (m.f === 56 || m.t === 56) castle &= ~2;
  if (m.f === 4  || m.t === 4)  castle &= ~12;
  if (m.f === 7  || m.t === 7)  castle &= ~4;
  if (m.f === 0  || m.t === 0)  castle &= ~8;
  const halfmove = (ap === 1 || captured) ? 0 : (st.halfmove + 1);
  const fullmove = st.fullmove + (s === -1 ? 1 : 0);
  return { b, turn: -s, castle, ep, halfmove, fullmove };
}

export function legalMoves(st) {
  const pseudo = [], b = st.b, s = st.turn;
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p * s <= 0) continue;
    const ap = Math.abs(p), r = sq >> 3, c = sq & 7;
    if (ap === 1) {
      const dir = -s, nr = r + dir;
      const promoRank = s === 1 ? 0 : 7;
      const startRank = s === 1 ? 6 : 1;
      if (inB(nr, c) && b[nr * 8 + c] === 0) {
        if (nr === promoRank) {
          for (const pr of [5, 4, 3, 2]) pseudo.push({ f: sq, t: nr * 8 + c, promo: pr });
        } else {
          pseudo.push({ f: sq, t: nr * 8 + c });
          if (r === startRank && b[(r + 2 * dir) * 8 + c] === 0) pseudo.push({ f: sq, t: (r + 2 * dir) * 8 + c });
        }
      }
      for (const dc of [-1, 1]) {
        if (!inB(nr, c + dc)) continue;
        const tsq = nr * 8 + c + dc;
        if (b[tsq] * s < 0) {
          if (nr === promoRank) {
            for (const pr of [5, 4, 3, 2]) pseudo.push({ f: sq, t: tsq, promo: pr });
          } else pseudo.push({ f: sq, t: tsq });
        } else if (tsq === st.ep) pseudo.push({ f: sq, t: tsq, epCap: true });
      }
    } else if (ap === 2 || ap === 6) {
      const dirs = ap === 2 ? KNIGHT_D : KING_D;
      for (let i = 0; i < 8; i++) {
        const nr = r + dirs[i][0], nc = c + dirs[i][1];
        if (!inB(nr, nc)) continue;
        const tsq = nr * 8 + nc;
        if (b[tsq] * s <= 0) pseudo.push({ f: sq, t: tsq });
      }
      if (ap === 6) {
        if (s === 1 && sq === 60 && !isSquareAttacked(b, 60, -1)) {
          if ((st.castle & 1) && !b[61] && !b[62] && !isSquareAttacked(b, 61, -1) && !isSquareAttacked(b, 62, -1)) pseudo.push({ f: 60, t: 62, castle: 1 });
          if ((st.castle & 2) && !b[59] && !b[58] && !b[57] && !isSquareAttacked(b, 59, -1) && !isSquareAttacked(b, 58, -1)) pseudo.push({ f: 60, t: 58, castle: 2 });
        }
        if (s === -1 && sq === 4 && !isSquareAttacked(b, 4, 1)) {
          if ((st.castle & 4) && !b[5] && !b[6] && !isSquareAttacked(b, 5, 1) && !isSquareAttacked(b, 6, 1)) pseudo.push({ f: 4, t: 6, castle: 1 });
          if ((st.castle & 8) && !b[3] && !b[2] && !b[1] && !isSquareAttacked(b, 3, 1) && !isSquareAttacked(b, 2, 1)) pseudo.push({ f: 4, t: 2, castle: 2 });
        }
      }
    } else {
      const dirs = ap === 4 ? ROOK_D : (ap === 3 ? BISH_D : ALL_RAY_D);
      for (let d = 0; d < dirs.length; d++) {
        const dr = dirs[d][0], dc = dirs[d][1];
        for (let k = 1; k < 8; k++) {
          const nr = r + dr * k, nc = c + dc * k;
          if (!inB(nr, nc)) break;
          const tsq = nr * 8 + nc, tp = b[tsq];
          if (tp === 0) pseudo.push({ f: sq, t: tsq });
          else { if (tp * s < 0) pseudo.push({ f: sq, t: tsq }); break; }
        }
      }
    }
  }
  const leg = [];
  for (let i = 0; i < pseudo.length; i++) {
    const m = pseudo[i];
    const nxt = applyMove(st, m);
    let ksq = -1;
    for (let sq = 0; sq < 64; sq++) if (nxt.b[sq] === 6 * s) { ksq = sq; break; }
    if (ksq !== -1 && !isSquareAttacked(nxt.b, ksq, -s)) {
      leg.push({ f: m.f, t: m.t, promo: m.promo || 0, epCap: !!m.epCap, castle: m.castle || 0, nxt });
    }
  }
  return leg;
}

export function getGameStatus(st) {
  const mvs = legalMoves(st);
  if (mvs.length === 0) {
    const ksq = st.b.indexOf(6 * st.turn);
    return isSquareAttacked(st.b, ksq, -st.turn)
      ? { over: true, reason: `Checkmate! ${st.turn === 1 ? "Black" : "White"} wins.`, winner: -st.turn }
      : { over: true, reason: "Draw by Stalemate.", winner: 0 };
  }
  return { over: false, reason: "", winner: 0 };
}

export function moveUCI(m) {
  return `${FILES[m.f & 7]}${8 - (m.f >> 3)}${FILES[m.t & 7]}${8 - (m.t >> 3)}${m.promo ? PROMO_CHAR[m.promo] : ""}`;
}

export function moveToSAN(st, m, allLegal = null) {
  const moves = allLegal || legalMoves(st);
  let san = "";
  if (m.castle === 1) san = "O-O";
  else if (m.castle === 2) san = "O-O-O";
  else {
    const ap = Math.abs(st.b[m.f]);
    const isCap = st.b[m.t] !== 0 || !!m.epCap;
    const toStr = `${FILES[m.t & 7]}${8 - (m.t >> 3)}`;
    if (ap === 1) {
      san = isCap ? `${FILES[m.f & 7]}x${toStr}` : toStr;
      if (m.promo) san += `=${PIECE_NAMES[m.promo]}`;
    } else {
      san = PIECE_NAMES[ap];
      const peers = moves.filter((x) => x.t === m.t && x.f !== m.f && Math.abs(st.b[x.f]) === ap);
      if (peers.length > 0) {
        const sameFile = peers.some((x) => (x.f & 7) === (m.f & 7));
        const sameRank = peers.some((x) => (x.f >> 3) === (m.f >> 3));
        if (!sameFile) san += FILES[m.f & 7];
        else if (!sameRank) san += String(8 - (m.f >> 3));
        else san += `${FILES[m.f & 7]}${8 - (m.f >> 3)}`;
      }
      if (isCap) san += "x";
      san += toStr;
    }
  }
  const nxt = m.nxt || applyMove(st, m);
  const oppK = nxt.b.indexOf(6 * nxt.turn);
  if (oppK !== -1 && isSquareAttacked(nxt.b, oppK, -nxt.turn)) {
    const oppMoves = legalMoves(nxt);
    san += oppMoves.length === 0 ? "#" : "+";
  }
  return san;
}

const SAN_RE = /^(?:(O-O-O|O-O|0-0-0|0-0)|([NBRQK])?([a-h])?([1-8])?(x)?([a-h])([1-8])(?:=([NBRQ]))?)[+#!?]*$/;
const UCI_RE = /^([a-h])([1-8])([a-h])([1-8])([nbrq])?$/i;

export function parseMove(st, token, cachedLegal = null) {
  const tok = token.trim();
  const moves = cachedLegal || legalMoves(st);
  const sm = SAN_RE.exec(tok);
  if (sm) {
    if (sm[1]) {
      const want = sm[1].length === 5 ? 2 : 1;
      const hit = moves.find((m) => m.castle === want);
      if (!hit) throw new Error(`Illegal castle '${tok}' at ${toEPD(st)}`);
      return hit;
    }
    const wantAp = sm[2] ? SAN_PIECE_MAP[sm[2]] : 1;
    const fromF = sm[3] ? FILES.indexOf(sm[3]) : -1;
    const fromR = sm[4] ? (8 - parseInt(sm[4], 10)) : -1;
    const toSq = (8 - parseInt(sm[7], 10)) * 8 + FILES.indexOf(sm[6]);
    const wantPromo = sm[8] ? PROMO_MAP[sm[8]] : 0;
    const matches = moves.filter((m) =>
      m.t === toSq &&
      Math.abs(st.b[m.f]) === wantAp &&
      m.promo === wantPromo &&
      (fromF === -1 || (m.f & 7) === fromF) &&
      (fromR === -1 || (m.f >> 3) === fromR)
    );
    if (matches.length !== 1) throw new Error(`SAN '${tok}' matched ${matches.length} moves at ${toEPD(st)}`);
    return matches[0];
  }
  const um = UCI_RE.exec(tok);
  if (um) {
    const fSq = (8 - parseInt(um[2], 10)) * 8 + FILES.indexOf(um[1]);
    const tSq = (8 - parseInt(um[4], 10)) * 8 + FILES.indexOf(um[3]);
    const wantPromo = um[5] ? PROMO_MAP[um[5]] : 0;
    const hit = moves.find((m) => m.f === fSq && m.t === tSq && m.promo === wantPromo);
    if (!hit) throw new Error(`Illegal UCI '${tok}' at ${toEPD(st)}`);
    return hit;
  }
  throw new Error(`Unparseable move token: '${tok}'`);
}

export function perft(st, depth) {
  if (depth === 0) return 1;
  const mvs = legalMoves(st);
  if (depth === 1) return mvs.length;
  let nodes = 0;
  for (let i = 0; i < mvs.length; i++) nodes += perft(mvs[i].nxt, depth - 1);
  return nodes;
}

// ============================================================================
// 3. EXACT 684-PARAM CPU NCA EVALUATOR & CHAMPION MOVE SELECTOR
// ============================================================================
function canonicalizeBoard(b, persp) {
  const cb = new Int8Array(64);
  if (persp === 1) cb.set(b);
  else {
    for (let r = 0; r < 8; r++) {
      const srcOff = (7 - r) * 8, dstOff = r * 8;
      for (let c = 0; c < 8; c++) cb[dstOff + c] = -b[srcOff + c];
    }
  }
  return cb;
}

function localDeg(cb, sq) {
  const p = cb[sq];
  if (p === 0) return 0.0;
  const sig = p > 0 ? 1 : -1, ap = Math.abs(p), r = sq >> 3, c = sq & 7;
  let deg = 0;
  if (ap === 1) {
    const dir = -sig, nr = r + dir;
    if (inB(nr, c) && cb[nr * 8 + c] === 0) {
      deg++;
      const startRank = sig === 1 ? 6 : 1;
      if (r === startRank && cb[(r + 2 * dir) * 8 + c] === 0) deg++;
    }
    if (inB(nr, c - 1) && cb[nr * 8 + c - 1] * sig < 0) deg++;
    if (inB(nr, c + 1) && cb[nr * 8 + c + 1] * sig < 0) deg++;
  } else if (ap === 2 || ap === 6) {
    const dirs = ap === 2 ? KNIGHT_D : KING_D;
    for (let i = 0; i < 8; i++) {
      const nr = r + dirs[i][0], nc = c + dirs[i][1];
      if (inB(nr, nc) && cb[nr * 8 + nc] * sig <= 0) deg++;
    }
  } else {
    const dirs = ap === 4 ? ROOK_D : (ap === 3 ? BISH_D : ALL_RAY_D);
    for (let d = 0; d < dirs.length; d++) {
      const dr = dirs[d][0], dc = dirs[d][1];
      for (let k = 1; k < 8; k++) {
        const nr = r + dr * k, nc = c + dc * k;
        if (!inB(nr, nc)) break;
        const tp = cb[nr * 8 + nc];
        if (tp === 0) deg++;
        else { if (tp * sig < 0) deg++; break; }
      }
    }
  }
  return deg / 8.0;
}

export function runNCACPU(board, persp, genome, ticks = NCA_TICKS) {
  const cb = canonicalizeBoard(board, persp);
  const { charges, leak, xray } = unpackGenomeMeta(genome);
  let v = new Float32Array(512);
  let vNext = new Float32Array(512);
  const inVec = new Float32Array(32);
  const hid = new Float32Array(16);

  for (let sq = 0; sq < 64; sq++) {
    const p = cb[sq], sig = p > 0 ? 1 : (p < 0 ? -1 : 0), ap = Math.abs(p);
    const g = ap > 0 ? charges[ap] : 0.0;
    const off = sq * 8;
    v[off + 0] = sig * g * 0.5;
    v[off + 1] = (ap === 6) ? (sig > 0 ? -1.0 : 1.0) : 0.0;
    v[off + 2] = (sig > 0) ? localDeg(cb, sq) * 0.35 : 0.0;
    v[off + 3] = (sig < 0) ? localDeg(cb, sq) * 0.35 : 0.0;
  }

  let tick1Norm = 0.0, cohResidual = 0.0;
  for (let t = 0; t < ticks; t++) {
    let stepDiffSq = 0.0;
    for (let sq = 0; sq < 64; sq++) {
      const r = sq >> 3, c = sq & 7, off = sq * 8;
      for (let ch = 0; ch < 8; ch++) inVec[ch] = v[off + ch];

      let a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0, a7 = 0;
      if (r + 1 < 8) {
        if (c - 1 >= 0 && cb[(r + 1) * 8 + (c - 1)] === 1) {
          const o = ((r + 1) * 8 + (c - 1)) * 8;
          a0 += v[o]*1.1; a1 += v[o+1]*1.1; a2 += v[o+2]*1.1; a3 += v[o+3]*1.1; a4 += v[o+4]*1.1; a5 += v[o+5]*1.1; a6 += v[o+6]*1.1; a7 += v[o+7]*1.1;
        }
        if (c + 1 < 8 && cb[(r + 1) * 8 + (c + 1)] === 1) {
          const o = ((r + 1) * 8 + (c + 1)) * 8;
          a0 += v[o]*1.1; a1 += v[o+1]*1.1; a2 += v[o+2]*1.1; a3 += v[o+3]*1.1; a4 += v[o+4]*1.1; a5 += v[o+5]*1.1; a6 += v[o+6]*1.1; a7 += v[o+7]*1.1;
        }
      }
      if (r - 1 >= 0) {
        if (c - 1 >= 0 && cb[(r - 1) * 8 + (c - 1)] === -1) {
          const o = ((r - 1) * 8 + (c - 1)) * 8;
          a0 += v[o]*1.1; a1 += v[o+1]*1.1; a2 += v[o+2]*1.1; a3 += v[o+3]*1.1; a4 += v[o+4]*1.1; a5 += v[o+5]*1.1; a6 += v[o+6]*1.1; a7 += v[o+7]*1.1;
        }
        if (c + 1 < 8 && cb[(r - 1) * 8 + (c + 1)] === -1) {
          const o = ((r - 1) * 8 + (c + 1)) * 8;
          a0 += v[o]*1.1; a1 += v[o+1]*1.1; a2 += v[o+2]*1.1; a3 += v[o+3]*1.1; a4 += v[o+4]*1.1; a5 += v[o+5]*1.1; a6 += v[o+6]*1.1; a7 += v[o+7]*1.1;
        }
      }
      for (let i = 0; i < 8; i++) {
        const nr = r + KNIGHT_D[i][0], nc = c + KNIGHT_D[i][1];
        if (inB(nr, nc)) {
          const nsq = nr * 8 + nc, wt = Math.abs(cb[nsq]) === 2 ? 1.0 : 0.10, o = nsq * 8;
          a0 += v[o]*wt; a1 += v[o+1]*wt; a2 += v[o+2]*wt; a3 += v[o+3]*wt; a4 += v[o+4]*wt; a5 += v[o+5]*wt; a6 += v[o+6]*wt; a7 += v[o+7]*wt;
        }
      }
      for (let i = 0; i < 8; i++) {
        const nr = r + KING_D[i][0], nc = c + KING_D[i][1];
        if (inB(nr, nc)) {
          const nsq = nr * 8 + nc, wt = Math.abs(cb[nsq]) === 6 ? 0.9 : 0.14, o = nsq * 8;
          a0 += v[o]*wt; a1 += v[o+1]*wt; a2 += v[o+2]*wt; a3 += v[o+3]*wt; a4 += v[o+4]*wt; a5 += v[o+5]*wt; a6 += v[o+6]*wt; a7 += v[o+7]*wt;
        }
      }
      inVec[8]=a0*0.22; inVec[9]=a1*0.22; inVec[10]=a2*0.22; inVec[11]=a3*0.22;
      inVec[12]=a4*0.22; inVec[13]=a5*0.22; inVec[14]=a6*0.22; inVec[15]=a7*0.22;

      let r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, r5 = 0, r6 = 0, r7 = 0;
      for (let d = 0; d < 8; d++) {
        const dr = ALL_RAY_D[d][0], dc = ALL_RAY_D[d][1];
        let atten = 1.0;
        const isOrtho = d < 4;
        for (let k = 1; k < 8; k++) {
          const nr = r + dr * k, nc = c + dc * k;
          if (!inB(nr, nc)) break;
          const nsq = nr * 8 + nc, np = Math.abs(cb[nsq]);
          const boost = ((isOrtho && (np === 4 || np === 5)) || (!isOrtho && (np === 3 || np === 5))) ? 1.0 : 0.22;
          const wt = atten * boost, o = nsq * 8;
          r0 += v[o]*wt; r1 += v[o+1]*wt; r2 += v[o+2]*wt; r3 += v[o+3]*wt; r4 += v[o+4]*wt; r5 += v[o+5]*wt; r6 += v[o+6]*wt; r7 += v[o+7]*wt;
          if (np !== 0) { atten *= xray; if (atten < 0.06) break; }
        }
      }
      inVec[16]=r0*0.18; inVec[17]=r1*0.18; inVec[18]=r2*0.18; inVec[19]=r3*0.18;
      inVec[20]=r4*0.18; inVec[21]=r5*0.18; inVec[22]=r6*0.18; inVec[23]=r7*0.18;

      const upOff = r > 0 ? (r - 1) * 64 + c * 8 : -1;
      const dnOff = r < 7 ? (r + 1) * 64 + c * 8 : -1;
      for (let ch = 0; ch < 8; ch++) {
        const vUp = upOff >= 0 ? v[upOff + ch] : 0.0;
        const vDn = dnOff >= 0 ? v[dnOff + ch] : 0.0;
        inVec[24 + ch] = 0.5 * (inVec[8 + ch] + inVec[16 + ch] - inVec[ch]) + 0.35 * (vUp - vDn);
      }

      for (let h = 0; h < 16; h++) {
        let acc = genome[512 + h];
        for (let i = 0; i < 32; i++) acc += inVec[i] * genome[i * 16 + h];
        hid[h] = acc > 0.0 ? acc : 0.0;
      }
      const p = cb[sq], sig = p > 0 ? 1 : (p < 0 ? -1 : 0), ap = Math.abs(p);
      const g = ap > 0 ? charges[ap] : 0.0;
      let sqDiff = 0.0;
      for (let o = 0; o < 8; o++) {
        let acc = genome[656 + o];
        for (let h = 0; h < 16; h++) acc += hid[h] * genome[528 + h * 8 + o];
        let nv = (1.0 - leak) * v[off + o] + 0.35 * Math.tanh(acc);
        if (nv > 2.5) nv = 2.5;
        else if (nv < -2.5) nv = -2.5;
        if (o === 1 && ap === 6) nv = sig > 0 ? -1.0 : 1.0;
        if (o === 0 && ap !== 0) nv = 0.5 * nv + 0.5 * sig * g * 0.5;
        vNext[off + o] = nv;
        const d = nv - v[off + o];
        sqDiff += d * d;
      }
      stepDiffSq += sqDiff;
    }
    const tmp = v; v = vNext; vNext = tmp;
    if (t === 0) tick1Norm = Math.sqrt(stepDiffSq);
    if (t === ticks - 1) cohResidual = stepDiffSq / 64.0;
  }

  const u8 = 0.5 + softplus(genome[678]);
  const u9 = 0.3 + softplus(genome[679]);
  const u10 = 0.3 + softplus(genome[680]);
  const u11 = 0.5 + softplus(genome[681]);
  let trauma = 0.0;
  for (let sq = 0; sq < 64; sq++) {
    const off = sq * 8, p = cb[sq], sig = p > 0 ? 1 : (p < 0 ? -1 : 0), ap = Math.abs(p);
    const g = ap > 0 ? charges[ap] : 0.0;
    let err = 0.0;
    for (let j = 0; j < 8; j++) err += 0.25 * genome[670 + j] * v[off + j];
    const f8 = (v[off + 1] < -0.15) ? Math.abs(v[off + 1]) * Math.max(0.0, v[off + 3] - 0.8 * v[off + 2]) : 0.0;
    const f9 = (v[off + 1] >  0.15) ? v[off + 1] * v[off + 2] : 0.0;
    const f10 = (sig > 0 && ap !== 6) ? g * Math.max(0.0, v[off + 3] - 0.85 * v[off + 2]) : 0.0;
    const f11 = -sig * g;
    err += u8 * f8 - u9 * f9 + u10 * f10 + u11 * f11;
    trauma += err;
  }
  const rho = Math.sqrt(cohResidual * 64.0) / (tick1Norm + 1e-6);
  return { trauma, cohResidual, rho };
}

export function evaluatePositionCPU(board, persp, genome, ticks = NCA_TICKS) {
  return runNCACPU(board, persp, genome, ticks).trauma;
}

export function selectChampionMove(st, genome, mode = "2ply") {
  const persp = st.turn;
  const moves = legalMoves(st);
  if (moves.length === 0) return null;
  let chosen = moves[0], bestScore = Infinity;

  if (mode === "1ply") {
    for (let i = 0; i < moves.length; i++) {
      const sc = evaluatePositionCPU(moves[i].nxt.b, persp, genome, NCA_TICKS);
      if (sc < bestScore) { bestScore = sc; chosen = moves[i]; }
    }
  } else {
    for (let i = 0; i < moves.length; i++) {
      const reps = legalMoves(moves[i].nxt);
      let worst;
      if (reps.length === 0) {
        const oppK = moves[i].nxt.b.indexOf(-6 * persp);
        if (isSquareAttacked(moves[i].nxt.b, oppK, persp)) {
          return { move: moves[i], uci: moveUCI(moves[i]), san: moveToSAN(st, moves[i], moves), trauma: -999 };
        }
        worst = 0.0;
      } else {
        worst = -Infinity;
        for (let j = 0; j < reps.length; j++) {
          const sc = evaluatePositionCPU(reps[j].nxt.b, persp, genome, NCA_TICKS);
          if (sc > worst) worst = sc;
        }
      }
      if (worst < bestScore) { bestScore = worst; chosen = moves[i]; }
    }
  }
  return { move: chosen, uci: moveUCI(chosen), san: moveToSAN(st, chosen, moves), trauma: bestScore };
}

// ============================================================================
// 4. SOURCE 1 — OFFLINE CC0 ECO OPENING INDEX (lichess-org/chess-openings)
// ============================================================================
export class EcoIndex {
  constructor(payload = null) {
    this.meta = null;
    this.openings = new Map();
    if (payload) this.loadObject(payload);
  }
  loadObject(payload) {
    const src = payload.openings || payload;
    this.meta = payload.openings
      ? { source_url: payload.source_url, license: payload.license, count: payload.count }
      : { source_url: "custom", license: "unknown", count: Object.keys(src).length };
    this.openings.clear();
    for (const [epd, val] of Object.entries(src)) {
      this.openings.set(epd, val);
    }
    return this;
  }
  static fromFile(filePath = DEFAULT_ECO_PATH) {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return new EcoIndex(raw);
  }
  get size() { return this.openings.size; }
  lookup(epdOrFen) {
    return this.openings.get(fenToEPD(epdOrFen)) || null;
  }
  findLastKnown(epdHistory) {
    for (let i = epdHistory.length - 1; i >= 0; i--) {
      const hit = this.lookup(epdHistory[i]);
      if (hit) return { ...hit, matchedPly: i };
    }
    return null;
  }
}

// ============================================================================
// 5. SOURCE 2A — LOCAL OPEN-SOURCE PGN INDEXER (multi-game -> 4-field EPD map)
// ============================================================================
export function parsePGNText(pgnText) {
  const games = [];
  const raw = pgnText.replace(/\r\n/g, "\n");
  const chunks = raw.split(/\n\s*\n(?=\[Event\s)/);
  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const tags = {};
    const tagRe = /\[(\w+)\s+"([^"]*)"\]/g;
    let tm;
    while ((tm = tagRe.exec(trimmed)) !== null) tags[tm[1]] = tm[2];
    const bodyRaw = trimmed.replace(/\[[^\]]*\]/g, " ");
    // Remove brace comments, semicolon comments, nested RAV parentheses, NAGs, move numbers
    let body = bodyRaw.replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ");
    while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, " ");
    body = body.replace(/\$\d+/g, " ").replace(/\d+\.+/g, " ");
    const tokens = body.split(/\s+/).filter((t) => t && !["*", "1-0", "0-1", "1/2-1/2"].includes(t));
    if (tokens.length === 0 && Object.keys(tags).length === 0) continue;
    games.push({ tags, tokens });
  }
  return games;
}

export class PgnIndex {
  constructor() {
    this.byEpd = new Map();
    this.gamesCount = 0;
    this.parseErrors = [];
  }
  indexText(pgnText, label = "inline.pgn") {
    const games = parsePGNText(pgnText);
    let indexed = 0;
    for (let gi = 0; gi < games.length; gi++) {
      const { tags, tokens } = games[gi];
      const dateStr = tags.Date || "";
      const year = (dateStr.match(/^(\d{4})/) || [])[1] || "?";
      const meta = {
        white: tags.White || "?",
        black: tags.Black || "?",
        year,
        event: tags.Event || label,
        result: tags.Result || "*",
        eco: tags.ECO || null,
      };
      let st = tags.FEN ? parseFEN(tags.FEN) : initState();
      const pending = [];
      let failed = false;
      for (let ply = 0; ply < tokens.length; ply++) {
        const epd = toEPD(st);
        const leg = legalMoves(st);
        let mv;
        try {
          mv = parseMove(st, tokens[ply], leg);
        } catch (err) {
          this.parseErrors.push({ game: gi + 1, event: meta.event, ply: ply + 1, token: tokens[ply], error: err.message });
          failed = true;
          break;
        }
        const san = moveToSAN(st, mv, leg);
        pending.push([epd, { ...meta, nextMove: san, nextUci: moveUCI(mv), ply: ply + 1 }]);
        st = mv.nxt;
      }
      if (!failed) {
        // Also record final terminal position with nextMove: null
        pending.push([toEPD(st), { ...meta, nextMove: null, nextUci: null, ply: tokens.length }]);
        for (const [epd, rec] of pending) {
          if (!this.byEpd.has(epd)) this.byEpd.set(epd, []);
          this.byEpd.get(epd).push(rec);
        }
        indexed++;
        this.gamesCount++;
      }
    }
    return { indexed, errors: this.parseErrors.length };
  }
  static fromFile(filePath) {
    const idx = new PgnIndex();
    idx.indexText(fs.readFileSync(filePath, "utf8"), path.basename(filePath));
    return idx;
  }
  lookup(epdOrFen) {
    return this.byEpd.get(fenToEPD(epdOrFen)) || [];
  }
}

// ============================================================================
// 6. SOURCE 2B — STANDARD POLYGLOT (.bin) OPENING BOOK READER & ZOBRIST HASH
// ============================================================================
export const POLYGLOT_RANDOM = [
  0x9D39247E33776D41n, 0x2AF7398005AAA5C7n, 0x44DB015024623547n, 0x9C15F73E62A76AE2n, 0x75834465489C0C89n, 0x3290AC3A203001BFn,
  0x0FBBAD1F61042279n, 0xE83A908FF2FB60CAn, 0x0D7E765D58755C10n, 0x1A083822CEAFE02Dn, 0x9605D5F0E25EC3B0n, 0xD021FF5CD13A2ED5n,
  0x40BDF15D4A672E32n, 0x011355146FD56395n, 0x5DB4832046F3D9E5n, 0x239F8B2D7FF719CCn, 0x05D1A1AE85B49AA1n, 0x679F848F6E8FC971n,
  0x7449BBFF801FED0Bn, 0x7D11CDB1C3B7ADF0n, 0x82C7709E781EB7CCn, 0xF3218F1C9510786Cn, 0x331478F3AF51BBE6n, 0x4BB38DE5E7219443n,
  0xAA649C6EBCFD50FCn, 0x8DBD98A352AFD40Bn, 0x87D2074B81D79217n, 0x19F3C751D3E92AE1n, 0xB4AB30F062B19ABFn, 0x7B0500AC42047AC4n,
  0xC9452CA81A09D85Dn, 0x24AA6C514DA27500n, 0x4C9F34427501B447n, 0x14A68FD73C910841n, 0xA71B9B83461CBD93n, 0x03488B95B0F1850Fn,
  0x637B2B34FF93C040n, 0x09D1BC9A3DD90A94n, 0x3575668334A1DD3Bn, 0x735E2B97A4C45A23n, 0x18727070F1BD400Bn, 0x1FCBACD259BF02E7n,
  0xD310A7C2CE9B6555n, 0xBF983FE0FE5D8244n, 0x9F74D14F7454A824n, 0x51EBDC4AB9BA3035n, 0x5C82C505DB9AB0FAn, 0xFCF7FE8A3430B241n,
  0x3253A729B9BA3DDEn, 0x8C74C368081B3075n, 0xB9BC6C87167C33E7n, 0x7EF48F2B83024E20n, 0x11D505D4C351BD7Fn, 0x6568FCA92C76A243n,
  0x4DE0B0F40F32A7B8n, 0x96D693460CC37E5Dn, 0x42E240CB63689F2Fn, 0x6D2BDCDAE2919661n, 0x42880B0236E4D951n, 0x5F0F4A5898171BB6n,
  0x39F890F579F92F88n, 0x93C5B5F47356388Bn, 0x63DC359D8D231B78n, 0xEC16CA8AEA98AD76n, 0x5355F900C2A82DC7n, 0x07FB9F855A997142n,
  0x5093417AA8A7ED5En, 0x7BCBC38DA25A7F3Cn, 0x19FC8A768CF4B6D4n, 0x637A7780DECFC0D9n, 0x8249A47AEE0E41F7n, 0x79AD695501E7D1E8n,
  0x14ACBAF4777D5776n, 0xF145B6BECCDEA195n, 0xDABF2AC8201752FCn, 0x24C3C94DF9C8D3F6n, 0xBB6E2924F03912EAn, 0x0CE26C0B95C980D9n,
  0xA49CD132BFBF7CC4n, 0xE99D662AF4243939n, 0x27E6AD7891165C3Fn, 0x8535F040B9744FF1n, 0x54B3F4FA5F40D873n, 0x72B12C32127FED2Bn,
  0xEE954D3C7B411F47n, 0x9A85AC909A24EAA1n, 0x70AC4CD9F04F21F5n, 0xF9B89D3E99A075C2n, 0x87B3E2B2B5C907B1n, 0xA366E5B8C54F48B8n,
  0xAE4A9346CC3F7CF2n, 0x1920C04D47267BBDn, 0x87BF02C6B49E2AE9n, 0x092237AC237F3859n, 0xFF07F64EF8ED14D0n, 0x8DE8DCA9F03CC54En,
  0x9C1633264DB49C89n, 0xB3F22C3D0B0B38EDn, 0x390E5FB44D01144Bn, 0x5BFEA5B4712768E9n, 0x1E1032911FA78984n, 0x9A74ACB964E78CB3n,
  0x4F80F7A035DAFB04n, 0x6304D09A0B3738C4n, 0x2171E64683023A08n, 0x5B9B63EB9CEFF80Cn, 0x506AACF489889342n, 0x1881AFC9A3A701D6n,
  0x6503080440750644n, 0xDFD395339CDBF4A7n, 0xEF927DBCF00C20F2n, 0x7B32F7D1E03680ECn, 0xB9FD7620E7316243n, 0x05A7E8A57DB91B77n,
  0xB5889C6E15630A75n, 0x4A750A09CE9573F7n, 0xCF464CEC899A2F8An, 0xF538639CE705B824n, 0x3C79A0FF5580EF7Fn, 0xEDE6C87F8477609Dn,
  0x799E81F05BC93F31n, 0x86536B8CF3428A8Cn, 0x97D7374C60087B73n, 0xA246637CFF328532n, 0x043FCAE60CC0EBA0n, 0x920E449535DD359En,
  0x70EB093B15B290CCn, 0x73A1921916591CBDn, 0x56436C9FE1A1AA8Dn, 0xEFAC4B70633B8F81n, 0xBB215798D45DF7AFn, 0x45F20042F24F1768n,
  0x930F80F4E8EB7462n, 0xFF6712FFCFD75EA1n, 0xAE623FD67468AA70n, 0xDD2C5BC84BC8D8FCn, 0x7EED120D54CF2DD9n, 0x22FE545401165F1Cn,
  0xC91800E98FB99929n, 0x808BD68E6AC10365n, 0xDEC468145B7605F6n, 0x1BEDE3A3AEF53302n, 0x43539603D6C55602n, 0xAA969B5C691CCB7An,
  0xA87832D392EFEE56n, 0x65942C7B3C7E11AEn, 0xDED2D633CAD004F6n, 0x21F08570F420E565n, 0xB415938D7DA94E3Cn, 0x91B859E59ECB6350n,
  0x10CFF333E0ED804An, 0x28AED140BE0BB7DDn, 0xC5CC1D89724FA456n, 0x5648F680F11A2741n, 0x2D255069F0B7DAB3n, 0x9BC5A38EF729ABD4n,
  0xEF2F054308F6A2BCn, 0xAF2042F5CC5C2858n, 0x480412BAB7F5BE2An, 0xAEF3AF4A563DFE43n, 0x19AFE59AE451497Fn, 0x52593803DFF1E840n,
  0xF4F076E65F2CE6F0n, 0x11379625747D5AF3n, 0xBCE5D2248682C115n, 0x9DA4243DE836994Fn, 0x066F70B33FE09017n, 0x4DC4DE189B671A1Cn,
  0x51039AB7712457C3n, 0xC07A3F80C31FB4B4n, 0xB46EE9C5E64A6E7Cn, 0xB3819A42ABE61C87n, 0x21A007933A522A20n, 0x2DF16F761598AA4Fn,
  0x763C4A1371B368FDn, 0xF793C46702E086A0n, 0xD7288E012AEB8D31n, 0xDE336A2A4BC1C44Bn, 0x0BF692B38D079F23n, 0x2C604A7A177326B3n,
  0x4850E73E03EB6064n, 0xCFC447F1E53C8E1Bn, 0xB05CA3F564268D99n, 0x9AE182C8BC9474E8n, 0xA4FC4BD4FC5558CAn, 0xE755178D58FC4E76n,
  0x69B97DB1A4C03DFEn, 0xF9B5B7C4ACC67C96n, 0xFC6A82D64B8655FBn, 0x9C684CB6C4D24417n, 0x8EC97D2917456ED0n, 0x6703DF9D2924E97En,
  0xC547F57E42A7444En, 0x78E37644E7CAD29En, 0xFE9A44E9362F05FAn, 0x08BD35CC38336615n, 0x9315E5EB3A129ACEn, 0x94061B871E04DF75n,
  0xDF1D9F9D784BA010n, 0x3BBA57B68871B59Dn, 0xD2B7ADEEDED1F73Fn, 0xF7A255D83BC373F8n, 0xD7F4F2448C0CEB81n, 0xD95BE88CD210FFA7n,
  0x336F52F8FF4728E7n, 0xA74049DAC312AC71n, 0xA2F61BB6E437FDB5n, 0x4F2A5CB07F6A35B3n, 0x87D380BDA5BF7859n, 0x16B9F7E06C453A21n,
  0x7BA2484C8A0FD54En, 0xF3A678CAD9A2E38Cn, 0x39B0BF7DDE437BA2n, 0xFCAF55C1BF8A4424n, 0x18FCF680573FA594n, 0x4C0563B89F495AC3n,
  0x40E087931A00930Dn, 0x8CFFA9412EB642C1n, 0x68CA39053261169Fn, 0x7A1EE967D27579E2n, 0x9D1D60E5076F5B6Fn, 0x3810E399B6F65BA2n,
  0x32095B6D4AB5F9B1n, 0x35CAB62109DD038An, 0xA90B24499FCFAFB1n, 0x77A225A07CC2C6BDn, 0x513E5E634C70E331n, 0x4361C0CA3F692F12n,
  0xD941ACA44B20A45Bn, 0x528F7C8602C5807Bn, 0x52AB92BEB9613989n, 0x9D1DFA2EFC557F73n, 0x722FF175F572C348n, 0x1D1260A51107FE97n,
  0x7A249A57EC0C9BA2n, 0x04208FE9E8F7F2D6n, 0x5A110C6058B920A0n, 0x0CD9A497658A5698n, 0x56FD23C8F9715A4Cn, 0x284C847B9D887AAEn,
  0x04FEABFBBDB619CBn, 0x742E1E651C60BA83n, 0x9A9632E65904AD3Cn, 0x881B82A13B51B9E2n, 0x506E6744CD974924n, 0xB0183DB56FFC6A79n,
  0x0ED9B915C66ED37En, 0x5E11E86D5873D484n, 0xF678647E3519AC6En, 0x1B85D488D0F20CC5n, 0xDAB9FE6525D89021n, 0x0D151D86ADB73615n,
  0xA865A54EDCC0F019n, 0x93C42566AEF98FFBn, 0x99E7AFEABE000731n, 0x48CBFF086DDF285An, 0x7F9B6AF1EBF78BAFn, 0x58627E1A149BBA21n,
  0x2CD16E2ABD791E33n, 0xD363EFF5F0977996n, 0x0CE2A38C344A6EEDn, 0x1A804AADB9CFA741n, 0x907F30421D78C5DEn, 0x501F65EDB3034D07n,
  0x37624AE5A48FA6E9n, 0x957BAF61700CFF4En, 0x3A6C27934E31188An, 0xD49503536ABCA345n, 0x088E049589C432E0n, 0xF943AEE7FEBF21B8n,
  0x6C3B8E3E336139D3n, 0x364F6FFA464EE52En, 0xD60F6DCEDC314222n, 0x56963B0DCA418FC0n, 0x16F50EDF91E513AFn, 0xEF1955914B609F93n,
  0x565601C0364E3228n, 0xECB53939887E8175n, 0xBAC7A9A18531294Bn, 0xB344C470397BBA52n, 0x65D34954DAF3CEBDn, 0xB4B81B3FA97511E2n,
  0xB422061193D6F6A7n, 0x071582401C38434Dn, 0x7A13F18BBEDC4FF5n, 0xBC4097B116C524D2n, 0x59B97885E2F2EA28n, 0x99170A5DC3115544n,
  0x6F423357E7C6A9F9n, 0x325928EE6E6F8794n, 0xD0E4366228B03343n, 0x565C31F7DE89EA27n, 0x30F5611484119414n, 0xD873DB391292ED4Fn,
  0x7BD94E1D8E17DEBCn, 0xC7D9F16864A76E94n, 0x947AE053EE56E63Cn, 0xC8C93882F9475F5Fn, 0x3A9BF55BA91F81CAn, 0xD9A11FBB3D9808E4n,
  0x0FD22063EDC29FCAn, 0xB3F256D8ACA0B0B9n, 0xB03031A8B4516E84n, 0x35DD37D5871448AFn, 0xE9F6082B05542E4En, 0xEBFAFA33D7254B59n,
  0x9255ABB50D532280n, 0xB9AB4CE57F2D34F3n, 0x693501D628297551n, 0xC62C58F97DD949BFn, 0xCD454F8F19C5126An, 0xBBE83F4ECC2BDECBn,
  0xDC842B7E2819E230n, 0xBA89142E007503B8n, 0xA3BC941D0A5061CBn, 0xE9F6760E32CD8021n, 0x09C7E552BC76492Fn, 0x852F54934DA55CC9n,
  0x8107FCCF064FCF56n, 0x098954D51FFF6580n, 0x23B70EDB1955C4BFn, 0xC330DE426430F69Dn, 0x4715ED43E8A45C0An, 0xA8D7E4DAB780A08Dn,
  0x0572B974F03CE0BBn, 0xB57D2E985E1419C7n, 0xE8D9ECBE2CF3D73Fn, 0x2FE4B17170E59750n, 0x11317BA87905E790n, 0x7FBF21EC8A1F45ECn,
  0x1725CABFCB045B00n, 0x964E915CD5E2B207n, 0x3E2B8BCBF016D66Dn, 0xBE7444E39328A0ACn, 0xF85B2B4FBCDE44B7n, 0x49353FEA39BA63B1n,
  0x1DD01AAFCD53486An, 0x1FCA8A92FD719F85n, 0xFC7C95D827357AFAn, 0x18A6A990C8B35EBDn, 0xCCCB7005C6B9C28Dn, 0x3BDBB92C43B17F26n,
  0xAA70B5B4F89695A2n, 0xE94C39A54A98307Fn, 0xB7A0B174CFF6F36En, 0xD4DBA84729AF48ADn, 0x2E18BC1AD9704A68n, 0x2DE0966DAF2F8B1Cn,
  0xB9C11D5B1E43A07En, 0x64972D68DEE33360n, 0x94628D38D0C20584n, 0xDBC0D2B6AB90A559n, 0xD2733C4335C6A72Fn, 0x7E75D99D94A70F4Dn,
  0x6CED1983376FA72Bn, 0x97FCAACBF030BC24n, 0x7B77497B32503B12n, 0x8547EDDFB81CCB94n, 0x79999CDFF70902CBn, 0xCFFE1939438E9B24n,
  0x829626E3892D95D7n, 0x92FAE24291F2B3F1n, 0x63E22C147B9C3403n, 0xC678B6D860284A1Cn, 0x5873888850659AE7n, 0x0981DCD296A8736Dn,
  0x9F65789A6509A440n, 0x9FF38FED72E9052Fn, 0xE479EE5B9930578Cn, 0xE7F28ECD2D49EECDn, 0x56C074A581EA17FEn, 0x5544F7D774B14AEFn,
  0x7B3F0195FC6F290Fn, 0x12153635B2C0CF57n, 0x7F5126DBBA5E0CA7n, 0x7A76956C3EAFB413n, 0x3D5774A11D31AB39n, 0x8A1B083821F40CB4n,
  0x7B4A38E32537DF62n, 0x950113646D1D6E03n, 0x4DA8979A0041E8A9n, 0x3BC36E078F7515D7n, 0x5D0A12F27AD310D1n, 0x7F9D1A2E1EBE1327n,
  0xDA3A361B1C5157B1n, 0xDCDD7D20903D0C25n, 0x36833336D068F707n, 0xCE68341F79893389n, 0xAB9090168DD05F34n, 0x43954B3252DC25E5n,
  0xB438C2B67F98E5E9n, 0x10DCD78E3851A492n, 0xDBC27AB5447822BFn, 0x9B3CDB65F82CA382n, 0xB67B7896167B4C84n, 0xBFCED1B0048EAC50n,
  0xA9119B60369FFEBDn, 0x1FFF7AC80904BF45n, 0xAC12FB171817EEE7n, 0xAF08DA9177DDA93Dn, 0x1B0CAB936E65C744n, 0xB559EB1D04E5E932n,
  0xC37B45B3F8D6F2BAn, 0xC3A9DC228CAAC9E9n, 0xF3B8B6675A6507FFn, 0x9FC477DE4ED681DAn, 0x67378D8ECCEF96CBn, 0x6DD856D94D259236n,
  0xA319CE15B0B4DB31n, 0x073973751F12DD5En, 0x8A8E849EB32781A5n, 0xE1925C71285279F5n, 0x74C04BF1790C0EFEn, 0x4DDA48153C94938An,
  0x9D266D6A1CC0542Cn, 0x7440FB816508C4FEn, 0x13328503DF48229Fn, 0xD6BF7BAEE43CAC40n, 0x4838D65F6EF6748Fn, 0x1E152328F3318DEAn,
  0x8F8419A348F296BFn, 0x72C8834A5957B511n, 0xD7A023A73260B45Cn, 0x94EBC8ABCFB56DAEn, 0x9FC10D0F989993E0n, 0xDE68A2355B93CAE6n,
  0xA44CFE79AE538BBEn, 0x9D1D84FCCE371425n, 0x51D2B1AB2DDFB636n, 0x2FD7E4B9E72CD38Cn, 0x65CA5B96B7552210n, 0xDD69A0D8AB3B546Dn,
  0x604D51B25FBF70E2n, 0x73AA8A564FB7AC9En, 0x1A8C1E992B941148n, 0xAAC40A2703D9BEA0n, 0x764DBEAE7FA4F3A6n, 0x1E99B96E70A9BE8Bn,
  0x2C5E9DEB57EF4743n, 0x3A938FEE32D29981n, 0x26E6DB8FFDF5ADFEn, 0x469356C504EC9F9Dn, 0xC8763C5B08D1908Cn, 0x3F6C6AF859D80055n,
  0x7F7CC39420A3A545n, 0x9BFB227EBDF4C5CEn, 0x89039D79D6FC5C5Cn, 0x8FE88B57305E2AB6n, 0xA09E8C8C35AB96DEn, 0xFA7E393983325753n,
  0xD6B6D0ECC617C699n, 0xDFEA21EA9E7557E3n, 0xB67C1FA481680AF8n, 0xCA1E3785A9E724E5n, 0x1CFC8BED0D681639n, 0xD18D8549D140CAEAn,
  0x4ED0FE7E9DC91335n, 0xE4DBF0634473F5D2n, 0x1761F93A44D5AEFEn, 0x53898E4C3910DA55n, 0x734DE8181F6EC39An, 0x2680B122BAA28D97n,
  0x298AF231C85BAFABn, 0x7983EED3740847D5n, 0x66C1A2A1A60CD889n, 0x9E17E49642A3E4C1n, 0xEDB454E7BADC0805n, 0x50B704CAB602C329n,
  0x4CC317FB9CDDD023n, 0x66B4835D9EAFEA22n, 0x219B97E26FFC81BDn, 0x261E4E4C0A333A9Dn, 0x1FE2CCA76517DB90n, 0xD7504DFA8816EDBBn,
  0xB9571FA04DC089C8n, 0x1DDC0325259B27DEn, 0xCF3F4688801EB9AAn, 0xF4F5D05C10CAB243n, 0x38B6525C21A42B0En, 0x36F60E2BA4FA6800n,
  0xEB3593803173E0CEn, 0x9C4CD6257C5A3603n, 0xAF0C317D32ADAA8An, 0x258E5A80C7204C4Bn, 0x8B889D624D44885Dn, 0xF4D14597E660F855n,
  0xD4347F66EC8941C3n, 0xE699ED85B0DFB40Dn, 0x2472F6207C2D0484n, 0xC2A1E7B5B459AEB5n, 0xAB4F6451CC1D45ECn, 0x63767572AE3D6174n,
  0xA59E0BD101731A28n, 0x116D0016CB948F09n, 0x2CF9C8CA052F6E9Fn, 0x0B090A7560A968E3n, 0xABEEDDB2DDE06FF1n, 0x58EFC10B06A2068Dn,
  0xC6E57A78FBD986E0n, 0x2EAB8CA63CE802D7n, 0x14A195640116F336n, 0x7C0828DD624EC390n, 0xD74BBE77E6116AC7n, 0x804456AF10F5FB53n,
  0xEBE9EA2ADF4321C7n, 0x03219A39EE587A30n, 0x49787FEF17AF9924n, 0xA1E9300CD8520548n, 0x5B45E522E4B1B4EFn, 0xB49C3B3995091A36n,
  0xD4490AD526F14431n, 0x12A8F216AF9418C2n, 0x001F837CC7350524n, 0x1877B51E57A764D5n, 0xA2853B80F17F58EEn, 0x993E1DE72D36D310n,
  0xB3598080CE64A656n, 0x252F59CF0D9F04BBn, 0xD23C8E176D113600n, 0x1BDA0492E7E4586En, 0x21E0BD5026C619BFn, 0x3B097ADAF088F94En,
  0x8D14DEDB30BE846En, 0xF95CFFA23AF5F6F4n, 0x3871700761B3F743n, 0xCA672B91E9E4FA16n, 0x64C8E531BFF53B55n, 0x241260ED4AD1E87Dn,
  0x106C09B972D2E822n, 0x7FBA195410E5CA30n, 0x7884D9BC6CB569D8n, 0x0647DFEDCD894A29n, 0x63573FF03E224774n, 0x4FC8E9560F91B123n,
  0x1DB956E450275779n, 0xB8D91274B9E9D4FBn, 0xA2EBEE47E2FBFCE1n, 0xD9F1F30CCD97FB09n, 0xEFED53D75FD64E6Bn, 0x2E6D02C36017F67Fn,
  0xA9AA4D20DB084E9Bn, 0xB64BE8D8B25396C1n, 0x70CB6AF7C2D5BCF0n, 0x98F076A4F7A2322En, 0xBF84470805E69B5Fn, 0x94C3251F06F90CF3n,
  0x3E003E616A6591E9n, 0xB925A6CD0421AFF3n, 0x61BDD1307C66E300n, 0xBF8D5108E27E0D48n, 0x240AB57A8B888B20n, 0xFC87614BAF287E07n,
  0xEF02CDD06FFDB432n, 0xA1082C0466DF6C0An, 0x8215E577001332C8n, 0xD39BB9C3A48DB6CFn, 0x2738259634305C14n, 0x61CF4F94C97DF93Dn,
  0x1B6BACA2AE4E125Bn, 0x758F450C88572E0Bn, 0x959F587D507A8359n, 0xB063E962E045F54Dn, 0x60E8ED72C0DFF5D1n, 0x7B64978555326F9Fn,
  0xFD080D236DA814BAn, 0x8C90FD9B083F4558n, 0x106F72FE81E2C590n, 0x7976033A39F7D952n, 0xA4EC0132764CA04Bn, 0x733EA705FAE4FA77n,
  0xB4D8F77BC3E56167n, 0x9E21F4F903B33FD9n, 0x9D765E419FB69F6Dn, 0xD30C088BA61EA5EFn, 0x5D94337FBFAF7F5Bn, 0x1A4E4822EB4D7A59n,
  0x6FFE73E81B637FB3n, 0xDDF957BC36D8B9CAn, 0x64D0E29EEA8838B3n, 0x08DD9BDFD96B9F63n, 0x087E79E5A57D1D13n, 0xE328E230E3E2B3FBn,
  0x1C2559E30F0946BEn, 0x720BF5F26F4D2EAAn, 0xB0774D261CC609DBn, 0x443F64EC5A371195n, 0x4112CF68649A260En, 0xD813F2FAB7F5C5CAn,
  0x660D3257380841EEn, 0x59AC2C7873F910A3n, 0xE846963877671A17n, 0x93B633ABFA3469F8n, 0xC0C0F5A60EF4CDCFn, 0xCAF21ECD4377B28Cn,
  0x57277707199B8175n, 0x506C11B9D90E8B1Dn, 0xD83CC2687A19255Fn, 0x4A29C6465A314CD1n, 0xED2DF21216235097n, 0xB5635C95FF7296E2n,
  0x22AF003AB672E811n, 0x52E762596BF68235n, 0x9AEBA33AC6ECC6B0n, 0x944F6DE09134DFB6n, 0x6C47BEC883A7DE39n, 0x6AD047C430A12104n,
  0xA5B1CFDBA0AB4067n, 0x7C45D833AFF07862n, 0x5092EF950A16DA0Bn, 0x9338E69C052B8E7Bn, 0x455A4B4CFE30E3F5n, 0x6B02E63195AD0CF8n,
  0x6B17B224BAD6BF27n, 0xD1E0CCD25BB9C169n, 0xDE0C89A556B9AE70n, 0x50065E535A213CF6n, 0x9C1169FA2777B874n, 0x78EDEFD694AF1EEDn,
  0x6DC93D9526A50E68n, 0xEE97F453F06791EDn, 0x32AB0EDB696703D3n, 0x3A6853C7E70757A7n, 0x31865CED6120F37Dn, 0x67FEF95D92607890n,
  0x1F2B1D1F15F6DC9Cn, 0xB69E38A8965C6B65n, 0xAA9119FF184CCCF4n, 0xF43C732873F24C13n, 0xFB4A3D794A9A80D2n, 0x3550C2321FD6109Cn,
  0x371F77E76BB8417En, 0x6BFA9AAE5EC05779n, 0xCD04F3FF001A4778n, 0xE3273522064480CAn, 0x9F91508BFFCFC14An, 0x049A7F41061A9E60n,
  0xFCB6BE43A9F2FE9Bn, 0x08DE8A1C7797DA9Bn, 0x8F9887E6078735A1n, 0xB5B4071DBFC73A66n, 0x230E343DFBA08D33n, 0x43ED7F5A0FAE657Dn,
  0x3A88A0FBBCB05C63n, 0x21874B8B4D2DBC4Fn, 0x1BDEA12E35F6A8C9n, 0x53C065C6C8E63528n, 0xE34A1D250E7A8D6Bn, 0xD6B04D3B7651DD7En,
  0x5E90277E7CB39E2Dn, 0x2C046F22062DC67Dn, 0xB10BB459132D0A26n, 0x3FA9DDFB67E2F199n, 0x0E09B88E1914F7AFn, 0x10E8B35AF3EEAB37n,
  0x9EEDECA8E272B933n, 0xD4C718BC4AE8AE5Fn, 0x81536D601170FC20n, 0x91B534F885818A06n, 0xEC8177F83F900978n, 0x190E714FADA5156En,
  0xB592BF39B0364963n, 0x89C350C893AE7DC1n, 0xAC042E70F8B383F2n, 0xB49B52E587A1EE60n, 0xFB152FE3FF26DA89n, 0x3E666E6F69AE2C15n,
  0x3B544EBE544C19F9n, 0xE805A1E290CF2456n, 0x24B33C9D7ED25117n, 0xE74733427B72F0C1n, 0x0A804D18B7097475n, 0x57E3306D881EDB4Fn,
  0x4AE7D6A36EB5DBCBn, 0x2D8D5432157064C8n, 0xD1E649DE1E7F268Bn, 0x8A328A1CEDFE552Cn, 0x07A3AEC79624C7DAn, 0x84547DDC3E203C94n,
  0x990A98FD5071D263n, 0x1A4FF12616EEFC89n, 0xF6F7FD1431714200n, 0x30C05B1BA332F41Cn, 0x8D2636B81555A786n, 0x46C9FEB55D120902n,
  0xCCEC0A73B49C9921n, 0x4E9D2827355FC492n, 0x19EBB029435DCB0Fn, 0x4659D2B743848A2Cn, 0x963EF2C96B33BE31n, 0x74F85198B05A2E7Dn,
  0x5A0F544DD2B1FB18n, 0x03727073C2E134B1n, 0xC7F6AA2DE59AEA61n, 0x352787BAA0D7C22Fn, 0x9853EAB63B5E0B35n, 0xABBDCDD7ED5C0860n,
  0xCF05DAF5AC8D77B0n, 0x49CAD48CEBF4A71En, 0x7A4C10EC2158C4A6n, 0xD9E92AA246BF719En, 0x13AE978D09FE5557n, 0x730499AF921549FFn,
  0x4E4B705B92903BA4n, 0xFF577222C14F0A3An, 0x55B6344CF97AAFAEn, 0xB862225B055B6960n, 0xCAC09AFBDDD2CDB4n, 0xDAF8E9829FE96B5Fn,
  0xB5FDFC5D3132C498n, 0x310CB380DB6F7503n, 0xE87FBB46217A360En, 0x2102AE466EBB1148n, 0xF8549E1A3AA5E00Dn, 0x07A69AFDCC42261An,
  0xC4C118BFE78FEAAEn, 0xF9F4892ED96BD438n, 0x1AF3DBE25D8F45DAn, 0xF5B4B0B0D2DEEEB4n, 0x962ACEEFA82E1C84n, 0x046E3ECAAF453CE9n,
  0xF05D129681949A4Cn, 0x964781CE734B3C84n, 0x9C2ED44081CE5FBDn, 0x522E23F3925E319En, 0x177E00F9FC32F791n, 0x2BC60A63A6F3B3F2n,
  0x222BBFAE61725606n, 0x486289DDCC3D6780n, 0x7DC7785B8EFDFC80n, 0x8AF38731C02BA980n, 0x1FAB64EA29A2DDF7n, 0xE4D9429322CD065An,
  0x9DA058C67844F20Cn, 0x24C0E332B70019B0n, 0x233003B5A6CFE6ADn, 0xD586BD01C5C217F6n, 0x5E5637885F29BC2Bn, 0x7EBA726D8C94094Bn,
  0x0A56A5F0BFE39272n, 0xD79476A84EE20D06n, 0x9E4C1269BAA4BF37n, 0x17EFEE45B0DEE640n, 0x1D95B0A5FCF90BC6n, 0x93CBE0B699C2585Dn,
  0x65FA4F227A2B6D79n, 0xD5F9E858292504D5n, 0xC2B5A03F71471A6Fn, 0x59300222B4561E00n, 0xCE2F8642CA0712DCn, 0x7CA9723FBB2E8988n,
  0x2785338347F2BA08n, 0xC61BB3A141E50E8Cn, 0x150F361DAB9DEC26n, 0x9F6A419D382595F4n, 0x64A53DC924FE7AC9n, 0x142DE49FFF7A7C3Dn,
  0x0C335248857FA9E7n, 0x0A9C32D5EAE45305n, 0xE6C42178C4BBB92En, 0x71F1CE2490D20B07n, 0xF1BCC3D275AFE51An, 0xE728E8C83C334074n,
  0x96FBF83A12884624n, 0x81A1549FD6573DA5n, 0x5FA7867CAF35E149n, 0x56986E2EF3ED091Bn, 0x917F1DD5F8886C61n, 0xD20D8C88C8FFE65Fn,
  0x31D71DCE64B2C310n, 0xF165B587DF898190n, 0xA57E6339DD2CF3A0n, 0x1EF6E6DBB1961EC9n, 0x70CC73D90BC26E24n, 0xE21A6B35DF0C3AD7n,
  0x003A93D8B2806962n, 0x1C99DED33CB890A1n, 0xCF3145DE0ADD4289n, 0xD0E4427A5514FB72n, 0x77C621CC9FB3A483n, 0x67A34DAC4356550Bn,
  0xF8D626AAAF278509n
];

const POLYGLOT_PIECE_CODE = {
  "-1": 0, "1": 1,
  "-2": 2, "2": 3,
  "-3": 4, "3": 5,
  "-4": 6, "4": 7,
  "-5": 8, "5": 9,
  "-6": 10, "6": 11,
};

export function polyglotHash(st) {
  let h = 0n;
  const b = st.b;
  for (let r = 0; r < 8; r++) {
    const pRow = 7 - r;
    for (let c = 0; c < 8; c++) {
      const p = b[r * 8 + c];
      if (p !== 0) {
        const pc = POLYGLOT_PIECE_CODE[p];
        h ^= POLYGLOT_RANDOM[64 * pc + 8 * pRow + c];
      }
    }
  }
  if (st.castle & 1) h ^= POLYGLOT_RANDOM[768];
  if (st.castle & 2) h ^= POLYGLOT_RANDOM[769];
  if (st.castle & 4) h ^= POLYGLOT_RANDOM[770];
  if (st.castle & 8) h ^= POLYGLOT_RANDOM[771];
  // Polyglot spec: only hash en passant file if a side-to-move pawn can actually capture e.p.
  if (st.ep >= 0) {
    const epF = st.ep & 7;
    const pawnRank = st.turn === 1 ? 3 : 4; // 0-indexed from rank 8 (rank 5 for W, rank 4 for B)
    const ownPawn = st.turn;
    const canLeft = epF > 0 && b[pawnRank * 8 + epF - 1] === ownPawn;
    const canRight = epF < 7 && b[pawnRank * 8 + epF + 1] === ownPawn;
    if (canLeft || canRight) h ^= POLYGLOT_RANDOM[772 + epF];
  }
  if (st.turn === 1) h ^= POLYGLOT_RANDOM[780];
  return h;
}

export function decodePolyglotMove(rawMove, st = null) {
  const toFile = rawMove & 7;
  const toRow = (rawMove >> 3) & 7;
  const fromFile = (rawMove >> 6) & 7;
  const fromRow = (rawMove >> 9) & 7;
  const promoCode = (rawMove >> 12) & 7;
  const promoChar = ["", "n", "b", "r", "q"][promoCode] || "";
  let fStr = `${FILES[fromFile]}${fromRow + 1}`;
  let tStr = `${FILES[toFile]}${toRow + 1}`;
  // Decode Polyglot king-captures-rook castling quirk into standard UCI
  if (st) {
    const fSq = (7 - fromRow) * 8 + fromFile;
    const tSq = (7 - toRow) * 8 + toFile;
    const p = st.b[fSq];
    if (p === 6 && fStr === "e1" && tStr === "h1" && st.b[tSq] === 4) tStr = "g1";
    else if (p === 6 && fStr === "e1" && tStr === "a1" && st.b[tSq] === 4) tStr = "c1";
    else if (p === -6 && fStr === "e8" && tStr === "h8" && st.b[tSq] === -4) tStr = "g8";
    else if (p === -6 && fStr === "e8" && tStr === "a8" && st.b[tSq] === -4) tStr = "c8";
  } else {
    if (fStr === "e1" && tStr === "h1") tStr = "g1";
    else if (fStr === "e1" && tStr === "a1") tStr = "c1";
    else if (fStr === "e8" && tStr === "h8") tStr = "g8";
    else if (fStr === "e8" && tStr === "a8") tStr = "c8";
  }
  return `${fStr}${tStr}${promoChar}`;
}

export function encodePolyglotMove(fromSq, toSq, promo = 0, castleFlag = 0) {
  let f = fromSq, t = toSq;
  if (castleFlag === 1) t = fromSq + 3; // e1->h1 or e8->h8
  else if (castleFlag === 2) t = fromSq - 4; // e1->a1 or e8->a8
  const fromFile = f & 7, fromRow = 7 - (f >> 3);
  const toFile = t & 7, toRow = 7 - (t >> 3);
  const promoCode = promo === 2 ? 1 : promo === 3 ? 2 : promo === 4 ? 3 : promo === 5 ? 4 : 0;
  return (promoCode << 12) | (fromRow << 9) | (fromFile << 6) | (toRow << 3) | toFile;
}

export class PolyglotIndex {
  constructor() {
    this.entries = new Map(); // BigInt key -> [{ rawMove, weight, learn }]
    this.entryCount = 0;
  }
  loadBuffer(arrayBufferOrUint8) {
    const u8 = arrayBufferOrUint8 instanceof Uint8Array
      ? arrayBufferOrUint8
      : new Uint8Array(arrayBufferOrUint8);
    if (u8.byteLength % 16 !== 0) {
      throw new Error(`Invalid Polyglot buffer size (${u8.byteLength} bytes; must be multiple of 16)`);
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    this.entries.clear();
    this.entryCount = u8.byteLength / 16;
    for (let i = 0; i < u8.byteLength; i += 16) {
      const key = dv.getBigUint64(i, false);
      const rawMove = dv.getUint16(i + 8, false);
      const weight = dv.getUint16(i + 10, false);
      const learn = dv.getUint32(i + 12, false);
      if (!this.entries.has(key)) this.entries.set(key, []);
      this.entries.get(key).push({ rawMove, weight, learn });
    }
    for (const arr of this.entries.values()) arr.sort((a, b) => b.weight - a.weight);
    return this;
  }
  static fromFile(filePath) {
    const buf = fs.readFileSync(filePath);
    return new PolyglotIndex().loadBuffer(buf);
  }
  lookup(stateOrFen) {
    const st = typeof stateOrFen === "string" ? parseFEN(stateOrFen) : stateOrFen;
    const key = polyglotHash(st);
    const list = this.entries.get(key) || [];
    const totalWeight = list.reduce((s, e) => s + e.weight, 0);
    return {
      keyHex: "0x" + key.toString(16).padStart(16, "0"),
      totalWeight,
      entries: list.map((e) => ({
        ...e,
        uci: decodePolyglotMove(e.rawMove, st),
        pct: totalWeight > 0 ? +(100 * e.weight / totalWeight).toFixed(1) : 0,
      })),
    };
  }
}

// ============================================================================
// 7. POLITE HTTP CLIENT WITH RATE-LIMITING, DISK CACHE, AND 429 BACKOFF
// ============================================================================
export class PrecedentHttpClient {
  constructor({ minSpacingMs = 400, cachePath = null, maxRetries = 3, fetchImpl = fetch } = {}) {
    this.minSpacingMs = minSpacingMs;
    this.cachePath = cachePath;
    this.maxRetries = maxRetries;
    this.fetchImpl = fetchImpl;
    this.lastCallMs = 0;
    this.cache = new Map();
    this.stats = { networkCalls: 0, cacheHits: 0, retries429: 0 };
    if (cachePath && fs.existsSync(cachePath)) {
      try {
        const obj = JSON.parse(fs.readFileSync(cachePath, "utf8"));
        for (const [k, v] of Object.entries(obj)) this.cache.set(k, v);
      } catch (_) { /* ignore corrupt cache */ }
    }
  }
  saveCache() {
    if (!this.cachePath) return;
    fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
    const obj = Object.fromEntries(this.cache.entries());
    fs.writeFileSync(this.cachePath, JSON.stringify(obj), "utf8");
  }
  async getJson(url, { headers = {}, useCache = true } = {}) {
    if (useCache && this.cache.has(url)) {
      this.stats.cacheHits++;
      return { ok: true, status: 200, cached: true, data: this.cache.get(url) };
    }
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const wait = this.minSpacingMs - (Date.now() - this.lastCallMs);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.lastCallMs = Date.now();
      this.stats.networkCalls++;
      let resp;
      try {
        resp = await this.fetchImpl(url, {
          headers: { "User-Agent": "invariant-vector-chess/1.0", Accept: "application/json", ...headers },
        });
      } catch (err) {
        if (attempt === this.maxRetries) return { ok: false, status: 0, error: err.message, data: null };
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      if (resp.status === 429) {
        this.stats.retries429++;
        const retryAfter = parseInt(resp.headers?.get?.("retry-after") || "0", 10);
        const delay = retryAfter > 0 ? retryAfter * 1000 : 1200 * (attempt + 1);
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        return { ok: false, status: resp.status, error: body.slice(0, 200) || `HTTP ${resp.status}`, data: null };
      }
      const data = await resp.json();
      if (useCache) this.cache.set(url, data);
      return { ok: true, status: 200, cached: false, data };
    }
    return { ok: false, status: 429, error: "Exhausted 429 retries", data: null };
  }
}

// ============================================================================
// 8. SOURCES 3, 4, 5 — LICHESS MASTERS, SYZYGY TABLEBASE, OPTIONAL HUMAN/PLAYER
// ============================================================================
export function summarizeExplorerMoves(data, moveUci = null) {
  const totalPos = (data.white || 0) + (data.draws || 0) + (data.black || 0);
  const moves = (data.moves || []).map((m, idx) => {
    const tot = (m.white || 0) + (m.draws || 0) + (m.black || 0);
    return {
      rank: idx + 1,
      uci: m.uci,
      san: m.san,
      total: tot,
      white: m.white || 0,
      draws: m.draws || 0,
      black: m.black || 0,
      averageRating: m.averageRating || null,
      pctOfPos: totalPos > 0 ? +(100 * tot / totalPos).toFixed(2) : 0,
      opening: m.opening || null,
    };
  });
  let target = null;
  if (moveUci) {
    target = moves.find((m) => m.uci === moveUci) || null;
  }
  const citedGames = (data.topGames || []).map((g) => ({
    id: g.id,
    url: `https://lichess.org/${g.id}`,
    white: g.white?.name || "?",
    whiteRating: g.white?.rating || null,
    black: g.black?.name || "?",
    blackRating: g.black?.rating || null,
    winner: g.winner || "draw",
    year: g.year || null,
    month: g.month || null,
  }));
  return {
    totalGames: totalPos,
    white: data.white || 0,
    draws: data.draws || 0,
    black: data.black || 0,
    opening: data.opening || null,
    moves,
    citedGames,
    targetMove: target,
    targetSeen: !!target && target.total > 0,
    isMasterNovelty: moveUci ? (!target || target.total === 0) : totalPos === 0,
  };
}

export async function queryLichessMasters(fen, http, { moves = 12, topGames = 5, targetUci = null, since = null, until = null } = {}) {
  const qs = new URLSearchParams({ fen, moves: String(moves), topGames: String(topGames) });
  if (since) qs.set("since", String(since));
  if (until) qs.set("until", String(until));
  const url = `https://explorer.lichess.ovh/masters?${qs.toString()}`;
  const res = await http.getJson(url, { useCache: true });
  if (!res.ok) return { status: "error", error: res.error, httpStatus: res.status, url };
  const summary = summarizeExplorerMoves(res.data, targetUci);
  return {
    status: "ok",
    cached: res.cached,
    url,
    ...summary,
    noveltyFlag: summary.isMasterNovelty ? "MASTER THEORETICAL NOVELTY (TN)" : null,
  };
}

export async function querySyzygyTablebase(fen, http, { targetUci = null } = {}) {
  const st = parseFEN(fen);
  const pieces = countPieces(st);
  if (pieces > 7) {
    return { status: "skipped_too_many_pieces", pieces, threshold: 7 };
  }
  const qs = new URLSearchParams({ fen });
  const url = `https://tablebase.lichess.ovh/standard?${qs.toString()}`;
  const res = await http.getJson(url, { useCache: true });
  if (!res.ok) return { status: "error", pieces, error: res.error, httpStatus: res.status, url };
  const d = res.data;
  const best = (d.moves && d.moves[0]) || null;
  const target = targetUci ? (d.moves || []).find((m) => m.uci === targetUci) || null : null;
  const optimal = target && best ? target.category === best.category : null;
  return {
    status: "ok",
    cached: res.cached,
    pieces,
    category: d.category,
    dtz: d.dtz,
    dtm: d.dtm,
    checkmate: d.checkmate,
    stalemate: d.stalemate,
    insufficientMaterial: d.insufficient_material,
    bestMove: best ? { uci: best.uci, san: best.san, category: best.category, dtz: best.dtz, dtm: best.dtm } : null,
    targetMove: target ? { uci: target.uci, san: target.san, category: target.category, dtz: target.dtz, dtm: target.dtm, optimal } : null,
    url,
  };
}

export async function queryLichessHumanOrPlayer(fen, http, {
  token = process.env.LICHESS_API_TOKEN || "",
  player = null,
  color = "white",
  moves = 10,
  topGames = 4,
  targetUci = null,
} = {}) {
  if (!token) {
    return {
      status: "skipped_no_token",
      message: "Skipped explorer.lichess.ovh/lichess (HTTP 401 without Bearer token). Pass --token or set LICHESS_API_TOKEN to query billions of human/player games.",
    };
  }
  const endpoint = player ? "player" : "lichess";
  const qs = new URLSearchParams({ fen, moves: String(moves), topGames: String(topGames) });
  if (player) {
    qs.set("player", player);
    qs.set("color", color);
  }
  const url = `https://explorer.lichess.ovh/${endpoint}?${qs.toString()}`;
  const res = await http.getJson(url, {
    headers: { Authorization: `Bearer ${token}` },
    useCache: true,
  });
  if (!res.ok) return { status: "error", httpStatus: res.status, error: res.error, url };
  return { status: "ok", endpoint, cached: res.cached, ...summarizeExplorerMoves(res.data, targetUci) };
}

// ============================================================================
// 9. UNIFIED 5-SOURCE PRECEDENT QUERY
// ============================================================================
export async function queryAllPrecedents({
  fen,
  epdHistory = null,
  targetUci = null,
  ecoIndex = null,
  pgnIndex = null,
  polyglotIndex = null,
  http = null,
  offline = false,
  token = process.env.LICHESS_API_TOKEN || "",
  player = null,
  moves = 12,
  topGames = 5,
} = {}) {
  const st = parseFEN(fen);
  const epd = toEPD(st);
  const history = epdHistory || [epd];

  const ecoExact = ecoIndex ? ecoIndex.lookup(epd) : null;
  const ecoAncestor = ecoIndex ? ecoIndex.findLastKnown(history) : null;
  const pgnHits = pgnIndex ? pgnIndex.lookup(epd) : [];
  const polyHits = polyglotIndex ? polyglotIndex.lookup(st) : null;

  let masters = { status: "skipped_offline" };
  let tablebase = { status: countPieces(st) <= 7 ? "skipped_offline" : "skipped_too_many_pieces", pieces: countPieces(st) };
  let human = token
    ? { status: "skipped_offline" }
    : { status: "skipped_no_token", message: "Unset LICHESS_API_TOKEN — cleanly skipped human explorer (requires Bearer auth)." };

  if (!offline && http) {
    masters = await queryLichessMasters(fen, http, { moves, topGames, targetUci });
    tablebase = await querySyzygyTablebase(fen, http, { targetUci });
    if (token) {
      human = await queryLichessHumanOrPlayer(fen, http, {
        token,
        player,
        color: st.turn === 1 ? "white" : "black",
        moves: Math.min(moves, 10),
        topGames: Math.min(topGames, 4),
        targetUci,
      });
    }
  }

  return {
    fen,
    epd,
    pieces: countPieces(st),
    targetUci,
    sources: {
      eco: { exact: ecoExact, lastKnown: ecoAncestor },
      pgn: { count: pgnHits.length, matches: pgnHits.slice(0, 12) },
      polyglot: polyHits,
      masters,
      tablebase,
      human,
    },
  };
}
