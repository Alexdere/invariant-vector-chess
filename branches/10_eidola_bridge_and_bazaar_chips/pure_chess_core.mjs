/**
 * pure_chess_core.mjs
 * Regime: [CORE · 0-TREE]
 *
 * Shared pure-ES2022 source generators and runtime bindings for:
 *   1. Exact 684-parameter Z2-invariant NCA chess evaluator + full legal move
 *      generator (castling, en passant, promotions, king-safety filtered).
 *      Matches `branches/02_uci_and_lichess_bot_bridge/uci_invariant_engine.mjs`.
 *   2. Exact lossless BigInt Z2 Quotient-Stratum URL Codec.
 *      Matches `branches/03_quotient_url_and_living_audio_lab/quotient_url_codec.mjs`.
 *
 * Zero Node globals, zero network, zero eval, zero RNG inside exported `*_SRC`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Exact 912-char Base64 genome extracted verbatim from uci_invariant_engine.mjs
export const CHAMPION_B64 =
  "DhwOGeT3/eUPFxcHDPHt9djlCAcACAQCAQIT+wsE9PUOGfEOAt/uLRL2//rf+BwOCPYE/e4WGN4MyhQYzOgMEgv3AhoPAhUQ" +
  "IiXgJRfUBRvsDRQE+OwBCBXt/QLxGRUM8/f78gr/8RD2BQYMCuUPBuzn+hP/CfjeDhkHCvcUAhUO5w4R9NoM6/H3J+fy9xHy" +
  "AwwZAw//CgcMBQv+zR4ACPb0Bv4AIC4MAu8XCwcAKPoJ9wACAAAZ8e4CABIBF/HzDgL+3wkY9A8O9fX5/Qb7EO0CEQ8W1xIK" +
  "3hr24hP+6SINFPcH8DEeIAcH/x8a/QL15A4D9P0cAukVAN8HARLyD+/rAxQNAR8KGxIb+/rtEQgL9BTz5wgKHfv4C/X92P7j" +
  "C/zy4Rbs/wYFDAQdEe8IAv7w8A3tFAkZDuUGKAAj+fH18hkKDgQK8fAN/uT18wD+Avj4BQjM7vERB/ktGCH63+YC/P8aAvbv" +
  "G/saBxUbzfMLABT0BekWJRUaAgEm6+v5AvsR/+4a/fnxB/UT/AkVCAAMHgbnBhT3CBgCE+gS8tnP/P8FCyUTEwj7/DDqLQn6" +
  "AQoA+vL98vMW3v4U/N4Q/+78GPzz6RHv8hcjAgwbAAUK4QP7+fHxAPXb7wMOxwEY5/zq1ffs/AwG4wgiB/H2/BLwFwoCC/n1" +
  "7QoV4PwB8w0KAP34AgQD+wUM/xUWLxPt+BMMEg0F9AHO9dch5grU6gvYDs0p6BPiFwgFAR3vAP3y7f0W3OYU7RME7Sj1Kg/6" +
  "Bfrz1fPuAxEMGO4TAuwqAhfxCP/9Hvoi+wz2KwgR7Q8OARwSDxrx7/vq5AIE3xH9+RHxHhDt9swFEPgV/+T65u3/G/YB1/8O" +
  "AAUD6vMD/goJGQcG/t8H7t3o/gok6+fy6SL9FB0cJAX5HQSt";

/**
 * Pure ES2022 `js/sandbox-1` leaf source for the 684p 0-Tree chess evaluator.
 * Strictly starts with `return (i) => {` and uses zero Node/browser APIs.
 */
export const PURE_CHESS_684P_SRC = `return (i) => {
  const B64 = ${JSON.stringify(CHAMPION_B64)};
  const W_COUNT = 684;
  const MATE_SCORE = 30000;
  const WP = 1, WR = 4, WK = 6, BR = -4, BK = -6;
  const CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;
  const KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING_D = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const ALL_RAY_D = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  const ORTHO_D = [[-1,0],[1,0],[0,-1],[0,1]];
  const DIAG_D = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const PIECE_MAP = { P:1, N:2, B:3, R:4, Q:5, K:6, p:-1, n:-2, b:-3, r:-4, q:-5, k:-6 };
  const PROMO_CHAR = { 2:"n", 3:"b", 4:"r", 5:"q" };
  const GLYPH = {
    1:"\\u2659", 2:"\\u2658", 3:"\\u2657", 4:"\\u2656", 5:"\\u2655", 6:"\\u2654",
    "-1":"\\u265f", "-2":"\\u265e", "-3":"\\u265d", "-4":"\\u265c", "-5":"\\u265b", "-6":"\\u265a"
  };

  function inB(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function sigmoid(x) { return 1.0 / (1.0 + Math.exp(-Math.max(-30, Math.min(30, x)))); }
  function softplus(x) { return x > 20 ? x : Math.log1p(Math.exp(x)); }

  function decodeB64Bytes(str) {
    const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const lut = new Int16Array(128).fill(-1);
    for (let k = 0; k < 64; k++) lut[alpha.charCodeAt(k)] = k;
    let clean = "";
    for (let k = 0; k < str.length; k++) {
      const ch = str.charCodeAt(k);
      if (ch > 32 && ch !== 61) clean += str[k];
    }
    const rem = clean.length & 3;
    const outLen = (clean.length >> 2) * 3 + (rem === 2 ? 1 : rem === 3 ? 2 : 0);
    const out = new Uint8Array(outLen);
    let oi = 0;
    for (let k = 0; k < clean.length; k += 4) {
      const v0 = lut[clean.charCodeAt(k)];
      const v1 = lut[clean.charCodeAt(k + 1)];
      const v2 = k + 2 < clean.length ? lut[clean.charCodeAt(k + 2)] : 0;
      const v3 = k + 3 < clean.length ? lut[clean.charCodeAt(k + 3)] : 0;
      const trip = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
      out[oi++] = (trip >> 16) & 255;
      if (k + 2 < clean.length) out[oi++] = (trip >> 8) & 255;
      if (k + 3 < clean.length) out[oi++] = trip & 255;
    }
    return out;
  }

  const raw = decodeB64Bytes(B64);
  const genome = new Float32Array(W_COUNT);
  const scale = 1.5 / 127.0;
  for (let k = 0; k < W_COUNT; k++) {
    let v = raw[k];
    if (v > 127) v -= 256;
    genome[k] = v * scale;
  }
  const charges = new Float32Array(7);
  for (let t = 1; t <= 6; t++) charges[t] = 0.15 + 1.35 * sigmoid(2.0 * genome[664 + (t - 1)]);
  const leak = 0.08 + 0.35 * sigmoid(2.0 * genome[682]);
  const oneMinusLeak = 1.0 - leak;
  const xray = 0.10 + 0.40 * sigmoid(2.0 * genome[683]);
  const u8 = 0.5 + softplus(genome[678]);
  const u9 = 0.3 + softplus(genome[679]);
  const u10 = 0.3 + softplus(genome[680]);
  const u11 = 0.5 + softplus(genome[681]);
  // Flat typed neighbor tables + transposed W1 for cache-friendly inner loops
  const KNR = new Int8Array([-2,-2,-1,-1,1,1,2,2]);
  const KNC = new Int8Array([-1,1,-2,2,-2,2,-1,1]);
  const KGR = new Int8Array([-1,-1,-1,0,0,1,1,1]);
  const KGC = new Int8Array([-1,0,1,-1,1,-1,0,1]);
  const RDR = new Int8Array([-1,1,0,0,-1,-1,1,1]);
  const RDC = new Int8Array([0,0,-1,1,-1,1,-1,1]);
  const W1T = new Float32Array(512);
  for (let j = 0; j < 32; j++) {
    for (let h = 0; h < 16; h++) W1T[h * 32 + j] = genome[j * 16 + h];
  }
  const B1 = genome.subarray(512, 528);
  const W2 = genome.subarray(528, 656);
  const B2 = genome.subarray(656, 664);

  function parseFEN(fen) {
    const parts = String(fen || "").trim().split(/\\s+/);
    const b = new Int8Array(64);
    const rows = (parts[0] || "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR").split("/");
    let wking = -1, bking = -1;
    for (let r = 0; r < 8 && r < rows.length; r++) {
      let c = 0;
      const row = rows[r];
      for (let j = 0; j < row.length; j++) {
        const ch = row[j];
        if (ch >= "1" && ch <= "8") c += ch.charCodeAt(0) - 48;
        else {
          const p = PIECE_MAP[ch] || 0;
          if (c < 8) {
            b[r * 8 + c] = p;
            if (p === WK) wking = r * 8 + c;
            if (p === BK) bking = r * 8 + c;
          }
          c++;
        }
      }
    }
    const stm = parts[1] === "b" ? -1 : 1;
    const cs = parts[2] || "-";
    let castle = 0;
    if (cs.indexOf("K") >= 0) castle |= CR_WK;
    if (cs.indexOf("Q") >= 0) castle |= CR_WQ;
    if (cs.indexOf("k") >= 0) castle |= CR_BK;
    if (cs.indexOf("q") >= 0) castle |= CR_BQ;
    const es = parts[3] || "-";
    const epSq = es !== "-" && es.length === 2 ? (8 - parseInt(es[1], 10)) * 8 + (es.charCodeAt(0) - 97) : -1;
    const halfmove = parseInt(parts[4] || "0", 10) || 0;
    return { b, stm, castle, epSq, halfmove, wking, bking };
  }

  function isAttacked(b, sq, bySide) {
    const r = sq >> 3, c = sq & 7;
    const pr = bySide === 1 ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) {
      if (c > 0 && b[pr * 8 + c - 1] === bySide) return true;
      if (c < 7 && b[pr * 8 + c + 1] === bySide) return true;
    }
    const kn = 2 * bySide;
    for (let k = 0; k < 8; k++) {
      const nr = r + KNIGHT_D[k][0], nc = c + KNIGHT_D[k][1];
      if (inB(nr, nc) && b[nr * 8 + nc] === kn) return true;
    }
    const kg = 6 * bySide;
    for (let k = 0; k < 8; k++) {
      const nr = r + KING_D[k][0], nc = c + KING_D[k][1];
      if (inB(nr, nc) && b[nr * 8 + nc] === kg) return true;
    }
    const rk = 4 * bySide, qn = 5 * bySide;
    for (let d = 0; d < 4; d++) {
      let nr = r + ORTHO_D[d][0], nc = c + ORTHO_D[d][1];
      while (inB(nr, nc)) {
        const p = b[nr * 8 + nc];
        if (p !== 0) { if (p === rk || p === qn) return true; break; }
        nr += ORTHO_D[d][0]; nc += ORTHO_D[d][1];
      }
    }
    const bs = 3 * bySide;
    for (let d = 0; d < 4; d++) {
      let nr = r + DIAG_D[d][0], nc = c + DIAG_D[d][1];
      while (inB(nr, nc)) {
        const p = b[nr * 8 + nc];
        if (p !== 0) { if (p === bs || p === qn) return true; break; }
        nr += DIAG_D[d][0]; nc += DIAG_D[d][1];
      }
    }
    return false;
  }

  function inCheck(st, side) {
    const ksq = side === 1 ? st.wking : st.bking;
    return ksq >= 0 && isAttacked(st.b, ksq, -side);
  }

  function makeMove(st, m) {
    const b = st.b;
    const undo = { captured: b[m.to], castle: st.castle, epSq: st.epSq, halfmove: st.halfmove, wking: st.wking, bking: st.bking };
    const p = b[m.from], cap = b[m.to];
    st.epSq = -1;
    b[m.from] = 0;
    if (m.flags & 1) {
      const csq = st.stm === 1 ? m.to + 8 : m.to - 8;
      undo.captured = b[csq];
      b[csq] = 0;
    }
    b[m.to] = m.promo ? m.promo * st.stm : p;
    if (p === WK) st.wking = m.to;
    else if (p === BK) st.bking = m.to;
    if (m.flags & 2) {
      if (m.to === 62) { b[63] = 0; b[61] = WR; }
      else if (m.to === 58) { b[56] = 0; b[59] = WR; }
      else if (m.to === 6) { b[7] = 0; b[5] = BR; }
      else if (m.to === 2) { b[0] = 0; b[3] = BR; }
    }
    if (m.flags & 8) st.epSq = (m.from + m.to) >> 1;
    if (m.from === 60 || m.to === 60) st.castle &= ~(CR_WK | CR_WQ);
    if (m.from === 63 || m.to === 63) st.castle &= ~CR_WK;
    if (m.from === 56 || m.to === 56) st.castle &= ~CR_WQ;
    if (m.from === 4 || m.to === 4) st.castle &= ~(CR_BK | CR_BQ);
    if (m.from === 7 || m.to === 7) st.castle &= ~CR_BK;
    if (m.from === 0 || m.to === 0) st.castle &= ~CR_BQ;
    st.halfmove = (Math.abs(p) === 1 || cap !== 0 || (m.flags & 1)) ? 0 : st.halfmove + 1;
    st.stm = -st.stm;
    return undo;
  }

  function unmakeMove(st, m, u) {
    const b = st.b;
    st.stm = -st.stm;
    b[m.from] = m.promo ? st.stm : b[m.to];
    if (m.flags & 1) {
      b[m.to] = 0;
      b[st.stm === 1 ? m.to + 8 : m.to - 8] = u.captured;
    } else b[m.to] = u.captured;
    if (m.flags & 2) {
      if (m.to === 62) { b[63] = WR; b[61] = 0; }
      else if (m.to === 58) { b[56] = WR; b[59] = 0; }
      else if (m.to === 6) { b[7] = BR; b[5] = 0; }
      else if (m.to === 2) { b[0] = BR; b[3] = 0; }
    }
    st.castle = u.castle;
    st.epSq = u.epSq;
    st.halfmove = u.halfmove;
    st.wking = u.wking;
    st.bking = u.bking;
  }

  function genPseudo(st) {
    const b = st.b, side = st.stm, out = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (p === 0 || (p > 0 ? 1 : -1) !== side) continue;
      const ap = Math.abs(p), r = sq >> 3, c = sq & 7;
      if (ap === 1) {
        const dir = side === 1 ? -1 : 1;
        const startR = side === 1 ? 6 : 1;
        const promoR = side === 1 ? 0 : 7;
        const nr = r + dir;
        if (nr >= 0 && nr < 8) {
          const to1 = nr * 8 + c;
          if (b[to1] === 0) {
            if (nr === promoR) {
              out.push({ from: sq, to: to1, promo: 5, flags: 0 });
              out.push({ from: sq, to: to1, promo: 4, flags: 0 });
              out.push({ from: sq, to: to1, promo: 3, flags: 0 });
              out.push({ from: sq, to: to1, promo: 2, flags: 0 });
            } else {
              out.push({ from: sq, to: to1, promo: 0, flags: 0 });
              if (r === startR && b[(r + 2 * dir) * 8 + c] === 0) out.push({ from: sq, to: (r + 2 * dir) * 8 + c, promo: 0, flags: 8 });
            }
          }
          for (let dc = -1; dc <= 1; dc += 2) {
            const nc = c + dc;
            if (nc >= 0 && nc < 8) {
              const to = nr * 8 + nc, tp = b[to];
              if (tp !== 0 && (tp > 0 ? 1 : -1) === -side) {
                if (nr === promoR) {
                  out.push({ from: sq, to, promo: 5, flags: 4 });
                  out.push({ from: sq, to, promo: 4, flags: 4 });
                  out.push({ from: sq, to, promo: 3, flags: 4 });
                  out.push({ from: sq, to, promo: 2, flags: 4 });
                } else out.push({ from: sq, to, promo: 0, flags: 4 });
              } else if (to === st.epSq) out.push({ from: sq, to, promo: 0, flags: 5 });
            }
          }
        }
      } else if (ap === 2) {
        for (let k = 0; k < 8; k++) {
          const nr = r + KNIGHT_D[k][0], nc = c + KNIGHT_D[k][1];
          if (inB(nr, nc)) {
            const to = nr * 8 + nc, tp = b[to];
            if (tp === 0) out.push({ from: sq, to, promo: 0, flags: 0 });
            else if ((tp > 0 ? 1 : -1) === -side) out.push({ from: sq, to, promo: 0, flags: 4 });
          }
        }
      } else if (ap === 3 || ap === 4 || ap === 5) {
        const d0 = ap === 3 ? 4 : 0, d1 = ap === 4 ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          let nr = r + ALL_RAY_D[d][0], nc = c + ALL_RAY_D[d][1];
          while (inB(nr, nc)) {
            const to = nr * 8 + nc, tp = b[to];
            if (tp === 0) out.push({ from: sq, to, promo: 0, flags: 0 });
            else { if ((tp > 0 ? 1 : -1) === -side) out.push({ from: sq, to, promo: 0, flags: 4 }); break; }
            nr += ALL_RAY_D[d][0]; nc += ALL_RAY_D[d][1];
          }
        }
      } else {
        for (let k = 0; k < 8; k++) {
          const nr = r + KING_D[k][0], nc = c + KING_D[k][1];
          if (inB(nr, nc)) {
            const to = nr * 8 + nc, tp = b[to];
            if (tp === 0) out.push({ from: sq, to, promo: 0, flags: 0 });
            else if ((tp > 0 ? 1 : -1) === -side) out.push({ from: sq, to, promo: 0, flags: 4 });
          }
        }
        if (side === 1 && sq === 60 && !isAttacked(b, 60, -1)) {
          if ((st.castle & CR_WK) && b[61] === 0 && b[62] === 0 && b[63] === WR && !isAttacked(b, 61, -1) && !isAttacked(b, 62, -1))
            out.push({ from: 60, to: 62, promo: 0, flags: 2 });
          if ((st.castle & CR_WQ) && b[59] === 0 && b[58] === 0 && b[57] === 0 && b[56] === WR && !isAttacked(b, 59, -1) && !isAttacked(b, 58, -1))
            out.push({ from: 60, to: 58, promo: 0, flags: 2 });
        } else if (side === -1 && sq === 4 && !isAttacked(b, 4, 1)) {
          if ((st.castle & CR_BK) && b[5] === 0 && b[6] === 0 && b[7] === BR && !isAttacked(b, 5, 1) && !isAttacked(b, 6, 1))
            out.push({ from: 4, to: 6, promo: 0, flags: 2 });
          if ((st.castle & CR_BQ) && b[3] === 0 && b[2] === 0 && b[1] === 0 && b[0] === BR && !isAttacked(b, 3, 1) && !isAttacked(b, 2, 1))
            out.push({ from: 4, to: 2, promo: 0, flags: 2 });
        }
      }
    }
    return out;
  }

  function genLegal(st) {
    const pseudo = genPseudo(st), legal = [], side = st.stm;
    for (let k = 0; k < pseudo.length; k++) {
      const m = pseudo[k], u = makeMove(st, m);
      if (!inCheck(st, side)) legal.push(m);
      unmakeMove(st, m, u);
    }
    return legal;
  }

  function countLegal(st) {
    const pseudo = genPseudo(st), side = st.stm;
    let cnt = 0;
    for (let k = 0; k < pseudo.length; k++) {
      const m = pseudo[k], u = makeMove(st, m);
      if (!inCheck(st, side)) cnt++;
      unmakeMove(st, m, u);
    }
    return cnt;
  }

  function isInsufficient(b) {
    let minors = 0;
    for (let sq = 0; sq < 64; sq++) {
      const ap = Math.abs(b[sq]);
      if (ap === 1 || ap === 4 || ap === 5) return false;
      if (ap === 2 || ap === 3) { if (++minors >= 2) return false; }
    }
    return true;
  }

  function moveToUCI(m) {
    return String.fromCharCode(97 + (m.from & 7)) + (8 - (m.from >> 3)) + String.fromCharCode(97 + (m.to & 7)) + (8 - (m.to >> 3)) + (m.promo ? PROMO_CHAR[m.promo] : "");
  }

  const cb = new Int8Array(64);
  const bufA = new Float32Array(512);
  const bufB = new Float32Array(512);
  const inVec = new Float32Array(32);
  const hid = new Float32Array(16);

  function localDeg(board, sq) {
    const p = board[sq];
    if (p === 0) return 0;
    const sig = p > 0 ? 1 : -1, ap = Math.abs(p), r = sq >> 3, c = sq & 7;
    let cnt = 0;
    if (ap === 1) {
      const dir = sig > 0 ? -1 : 1, nr = r + dir;
      if (nr >= 0 && nr < 8) {
        if (board[nr * 8 + c] === 0) {
          cnt++;
          if ((sig > 0 && r === 6) || (sig < 0 && r === 1)) {
            const nr2 = r + 2 * dir;
            if (nr2 >= 0 && nr2 < 8 && board[nr2 * 8 + c] === 0) cnt++;
          }
        }
        if (c > 0 && board[nr * 8 + c - 1] * sig < 0) cnt++;
        if (c < 7 && board[nr * 8 + c + 1] * sig < 0) cnt++;
      }
    } else if (ap === 2) {
      for (let k = 0; k < 8; k++) {
        const nr = r + KNIGHT_D[k][0], nc = c + KNIGHT_D[k][1];
        if (inB(nr, nc) && board[nr * 8 + nc] * sig <= 0) cnt++;
      }
    } else if (ap === 6) {
      for (let k = 0; k < 8; k++) {
        const nr = r + KING_D[k][0], nc = c + KING_D[k][1];
        if (inB(nr, nc) && board[nr * 8 + nc] * sig <= 0) cnt++;
      }
    } else {
      const d0 = ap === 3 ? 4 : 0, d1 = ap === 4 ? 4 : 8;
      for (let d = d0; d < d1; d++) {
        let nr = r + ALL_RAY_D[d][0], nc = c + ALL_RAY_D[d][1];
        while (inB(nr, nc)) {
          const np = board[nr * 8 + nc];
          if (np === 0) cnt++;
          else { if (np * sig < 0) cnt++; break; }
          nr += ALL_RAY_D[d][0]; nc += ALL_RAY_D[d][1];
        }
      }
    }
    return cnt * 0.125;
  }

  function runNCA(board, persp, ticks, capture) {
    if (persp === 1) cb.set(board);
    else {
      for (let r = 0; r < 8; r++) {
        const sr = (7 - r) * 8, dr = r * 8;
        for (let c = 0; c < 8; c++) cb[dr + c] = -board[sr + c];
      }
    }
    let v = bufA, vNext = bufB;
    v.fill(0);
    for (let sq = 0; sq < 64; sq++) {
      const p = cb[sq], sig = p > 0 ? 1 : (p < 0 ? -1 : 0), ap = Math.abs(p), g = ap > 0 ? charges[ap] : 0.0, off = sq * 8;
      v[off] = sig * g * 0.5;
      v[off + 1] = ap === 6 ? (sig > 0 ? -1.0 : 1.0) : 0.0;
      v[off + 2] = sig > 0 ? localDeg(cb, sq) * 0.35 : 0.0;
      v[off + 3] = sig < 0 ? localDeg(cb, sq) * 0.35 : 0.0;
    }
    let tick1Norm = 0.0, cohResidual = 0.0;
    for (let t = 0; t < ticks; t++) {
      let stepDiffSq = 0.0;
      for (let sq = 0; sq < 64; sq++) {
        const r = sq >> 3, c = sq & 7, off = sq * 8;
        for (let ch = 0; ch < 8; ch++) inVec[ch] = v[off + ch];
        let a0=0,a1=0,a2=0,a3=0,a4=0,a5=0,a6=0,a7=0;
        if (r + 1 < 8) {
          if (c - 1 >= 0 && cb[(r + 1) * 8 + c - 1] === 1) {
            const o = ((r + 1) * 8 + c - 1) * 8;
            a0+=v[o]*1.1; a1+=v[o+1]*1.1; a2+=v[o+2]*1.1; a3+=v[o+3]*1.1; a4+=v[o+4]*1.1; a5+=v[o+5]*1.1; a6+=v[o+6]*1.1; a7+=v[o+7]*1.1;
          }
          if (c + 1 < 8 && cb[(r + 1) * 8 + c + 1] === 1) {
            const o = ((r + 1) * 8 + c + 1) * 8;
            a0+=v[o]*1.1; a1+=v[o+1]*1.1; a2+=v[o+2]*1.1; a3+=v[o+3]*1.1; a4+=v[o+4]*1.1; a5+=v[o+5]*1.1; a6+=v[o+6]*1.1; a7+=v[o+7]*1.1;
          }
        }
        if (r - 1 >= 0) {
          if (c - 1 >= 0 && cb[(r - 1) * 8 + c - 1] === -1) {
            const o = ((r - 1) * 8 + c - 1) * 8;
            a0+=v[o]*1.1; a1+=v[o+1]*1.1; a2+=v[o+2]*1.1; a3+=v[o+3]*1.1; a4+=v[o+4]*1.1; a5+=v[o+5]*1.1; a6+=v[o+6]*1.1; a7+=v[o+7]*1.1;
          }
          if (c + 1 < 8 && cb[(r - 1) * 8 + c + 1] === -1) {
            const o = ((r - 1) * 8 + c + 1) * 8;
            a0+=v[o]*1.1; a1+=v[o+1]*1.1; a2+=v[o+2]*1.1; a3+=v[o+3]*1.1; a4+=v[o+4]*1.1; a5+=v[o+5]*1.1; a6+=v[o+6]*1.1; a7+=v[o+7]*1.1;
          }
        }
        for (let k = 0; k < 8; k++) {
          const nr = r + KNR[k], nc = c + KNC[k];
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const nsq = (nr << 3) + nc, np = cb[nsq], wt = (np === 2 || np === -2) ? 1.0 : 0.10, o = nsq << 3;
            a0+=v[o]*wt; a1+=v[o+1]*wt; a2+=v[o+2]*wt; a3+=v[o+3]*wt; a4+=v[o+4]*wt; a5+=v[o+5]*wt; a6+=v[o+6]*wt; a7+=v[o+7]*wt;
          }
        }
        for (let k = 0; k < 8; k++) {
          const nr = r + KGR[k], nc = c + KGC[k];
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const nsq = (nr << 3) + nc, np = cb[nsq], wt = (np === 6 || np === -6) ? 0.9 : 0.14, o = nsq << 3;
            a0+=v[o]*wt; a1+=v[o+1]*wt; a2+=v[o+2]*wt; a3+=v[o+3]*wt; a4+=v[o+4]*wt; a5+=v[o+5]*wt; a6+=v[o+6]*wt; a7+=v[o+7]*wt;
          }
        }
        inVec[8]=a0*0.22; inVec[9]=a1*0.22; inVec[10]=a2*0.22; inVec[11]=a3*0.22;
        inVec[12]=a4*0.22; inVec[13]=a5*0.22; inVec[14]=a6*0.22; inVec[15]=a7*0.22;
        let r0=0,r1=0,r2=0,r3=0,r4=0,r5=0,r6=0,r7=0;
        for (let d = 0; d < 8; d++) {
          const dr = RDR[d], dc = RDC[d], isOrtho = d < 4;
          let atten = 1.0, nr = r + dr, nc = c + dc;
          while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const nsq = (nr << 3) + nc, npRaw = cb[nsq], np = npRaw < 0 ? -npRaw : npRaw;
            const boost = ((isOrtho && (np === 4 || np === 5)) || (!isOrtho && (np === 3 || np === 5))) ? 1.0 : 0.22;
            const wt = atten * boost, o = nsq << 3;
            r0+=v[o]*wt; r1+=v[o+1]*wt; r2+=v[o+2]*wt; r3+=v[o+3]*wt; r4+=v[o+4]*wt; r5+=v[o+5]*wt; r6+=v[o+6]*wt; r7+=v[o+7]*wt;
            if (np !== 0) { atten *= xray; if (atten < 0.06) break; }
            nr += dr; nc += dc;
          }
        }
        inVec[16]=r0*0.18; inVec[17]=r1*0.18; inVec[18]=r2*0.18; inVec[19]=r3*0.18;
        inVec[20]=r4*0.18; inVec[21]=r5*0.18; inVec[22]=r6*0.18; inVec[23]=r7*0.18;
        const upOff = r > 0 ? ((r - 1) << 6) + (c << 3) : -1;
        const dnOff = r < 7 ? ((r + 1) << 6) + (c << 3) : -1;
        for (let ch = 0; ch < 8; ch++) {
          const vUp = upOff >= 0 ? v[upOff + ch] : 0.0;
          const vDn = dnOff >= 0 ? v[dnOff + ch] : 0.0;
          inVec[24 + ch] = 0.5 * (inVec[8 + ch] + inVec[16 + ch] - inVec[ch]) + 0.35 * (vUp - vDn);
        }
        let o0=B2[0], o1=B2[1], o2=B2[2], o3=B2[3], o4=B2[4], o5=B2[5], o6=B2[6], o7=B2[7];
        for (let h = 0; h < 16; h++) {
          const wOff = h << 5;
          let acc = B1[h];
          for (let j = 0; j < 32; j++) acc += inVec[j] * W1T[wOff + j];
          if (acc > 0.0) {
            const oOff = h << 3;
            o0 += acc * W2[oOff];
            o1 += acc * W2[oOff + 1];
            o2 += acc * W2[oOff + 2];
            o3 += acc * W2[oOff + 3];
            o4 += acc * W2[oOff + 4];
            o5 += acc * W2[oOff + 5];
            o6 += acc * W2[oOff + 6];
            o7 += acc * W2[oOff + 7];
          }
        }
        const p = cb[sq], sig = p > 0 ? 1 : (p < 0 ? -1 : 0), ap = p < 0 ? -p : p, g = ap > 0 ? charges[ap] : 0.0;
        let sqDiff = 0.0;
        hid[0]=o0; hid[1]=o1; hid[2]=o2; hid[3]=o3; hid[4]=o4; hid[5]=o5; hid[6]=o6; hid[7]=o7;
        for (let o = 0; o < 8; o++) {
          let nv = oneMinusLeak * v[off + o] + 0.35 * Math.tanh(hid[o]);
          if (nv > 2.5) nv = 2.5;
          else if (nv < -2.5) nv = -2.5;
          if (o === 1 && ap === 6) nv = sig > 0 ? -1.0 : 1.0;
          if (o === 0 && ap !== 0) nv = 0.5 * nv + 0.5 * sig * g * 0.5;
          vNext[off + o] = nv;
          const diff = nv - v[off + o];
          sqDiff += diff * diff;
        }
        stepDiffSq += sqDiff;
      }
      const tmp = v; v = vNext; vNext = tmp;
      if (t === 0) tick1Norm = Math.sqrt(stepDiffSq);
      if (t === ticks - 1) cohResidual = stepDiffSq / 64.0;
    }
    let trauma = 0.0;
    const sqTrauma = capture ? new Float32Array(64) : null;
    for (let sq = 0; sq < 64; sq++) {
      const off = sq * 8, p = cb[sq], sig = p > 0 ? 1 : (p < 0 ? -1 : 0), ap = Math.abs(p), g = ap > 0 ? charges[ap] : 0.0;
      let err = 0.0;
      for (let j = 0; j < 8; j++) err += 0.25 * genome[670 + j] * v[off + j];
      const f8 = v[off + 1] < -0.15 ? Math.abs(v[off + 1]) * Math.max(0.0, v[off + 3] - 0.8 * v[off + 2]) : 0.0;
      const f9 = v[off + 1] > 0.15 ? v[off + 1] * v[off + 2] : 0.0;
      const f10 = sig > 0 && ap !== 6 ? g * Math.max(0.0, v[off + 3] - 0.85 * v[off + 2]) : 0.0;
      const f11 = -sig * g;
      err += u8 * f8 - u9 * f9 + u10 * f10 + u11 * f11;
      trauma += err;
      if (capture) {
        const wsq = persp === 1 ? sq : ((7 - (sq >> 3)) * 8 + (sq & 7));
        sqTrauma[wsq] = err;
      }
    }
    const rho = Math.sqrt(cohResidual * 64.0) / (tick1Norm + 1e-6);
    return { trauma, rho, sqTrauma };
  }

  const fen = String(i && i.fen ? i.fen : "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
  const ticks = Math.max(1, Math.min(12, Math.round(Number(i && i.ticks !== undefined ? i.ticks : 6) || 6)));
  const st = parseFEN(fen);
  const persp = st.stm;
  const legal = genLegal(st);
  if (legal.length === 0) {
    const chk = inCheck(st, persp);
    return {
      bestMove: "0000",
      trauma: chk ? 300 : 0,
      rho: 0,
      legalCount: 0,
      topCandidates: [],
      fieldScene: { "@": "scene/1", w: 360, h: 360, bg: "#171412", items: [{ k: "text", x: 24, y: 180, text: chk ? "Checkmate (0 legal moves)" : "Stalemate (0 legal moves)", fill: "#fbbf24", size: 15 }] }
    };
  }

  const cands = [];
  for (let k = 0; k < legal.length; k++) {
    const m = legal[k];
    const u = makeMove(st, m);
    const chk = inCheck(st, st.stm);
    let scoreCp, trauma, rho;
    if (isInsufficient(st.b) || st.halfmove >= 100) { scoreCp = 0; trauma = 0; rho = 0; }
    else if (countLegal(st) === 0) { scoreCp = chk ? (MATE_SCORE - 1) : 0; trauma = chk ? -300 : 0; rho = 0; }
    else {
      const res = runNCA(st.b, persp, ticks, false);
      trauma = res.trauma;
      rho = res.rho;
      scoreCp = Math.round(-trauma * 100);
    }
    unmakeMove(st, m, u);
    cands.push({ m, uci: moveToUCI(m), trauma: +trauma.toFixed(4), rho: +rho.toFixed(4), cp: scoreCp });
  }
  cands.sort((a, b) => b.cp - a.cp || (a.uci < b.uci ? -1 : 1));
  const best = cands[0];
  const uBest = makeMove(st, best.m);
  const vis = runNCA(st.b, persp, ticks, true);
  const bestBoard = new Int8Array(st.b);
  unmakeMove(st, best.m, uBest);

  let minT = 1e9, maxT = -1e9;
  for (let sq = 0; sq < 64; sq++) {
    const v = vis.sqTrauma[sq];
    if (v < minT) minT = v;
    if (v > maxT) maxT = v;
  }
  const span = Math.max(0.001, maxT - minT);

  const items = [];
  const ox = 28, oy = 32, sqPx = 38;
  items.push({ k: "text", x: ox, y: 20, text: "[CORE · 0-TREE] best=" + best.uci + "  trauma=" + best.trauma.toFixed(3) + "  rho=" + best.rho.toFixed(3), fill: "#fbbf24", size: 11 });
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = r * 8 + c;
      const isLight = ((r + c) & 1) === 0;
      const norm = Math.max(0, Math.min(1, (vis.sqTrauma[sq] - minT) / span));
      const baseR = isLight ? 56 : 34;
      const baseG = isLight ? 49 : 29;
      const baseB = isLight ? 43 : 26;
      const rr = Math.min(255, Math.round(baseR + norm * 145));
      const gg = Math.min(255, Math.round(baseG + (1 - Math.abs(norm - 0.5) * 2) * 35));
      const bb = Math.min(255, Math.round(baseB + (1 - norm) * 42));
      const hex = "#" + ((1 << 24) + (rr << 16) + (gg << 8) + bb).toString(16).slice(1);
      items.push({ k: "rect", x: ox + c * sqPx, y: oy + r * sqPx, w: sqPx, h: sqPx, fill: hex, stroke: "#1c1917", sw: 0.4 });
    }
  }
  // 2x2 center seam outline (d4, e4, d5, e5)
  items.push({ k: "rect", x: ox + 3 * sqPx, y: oy + 3 * sqPx, w: 2 * sqPx, h: 2 * sqPx, fill: "none", stroke: "#fbbf24", sw: 2.0 });
  // Pieces on post-best-move board
  for (let sq = 0; sq < 64; sq++) {
    const p = bestBoard[sq];
    if (p === 0) continue;
    const r = sq >> 3, c = sq & 7;
    items.push({
      k: "text",
      x: ox + c * sqPx + 8,
      y: oy + r * sqPx + 27,
      text: GLYPH[p] || "?",
      fill: p > 0 ? "#fef3c7" : "#93c5fd",
      size: 22
    });
  }
  // Best move arrow
  const fx = ox + (best.m.from & 7) * sqPx + sqPx * 0.5;
  const fy = oy + (best.m.from >> 3) * sqPx + sqPx * 0.5;
  const tx = ox + (best.m.to & 7) * sqPx + sqPx * 0.5;
  const ty = oy + (best.m.to >> 3) * sqPx + sqPx * 0.5;
  items.push({ k: "line", x1: fx, y1: fy, x2: tx, y2: ty, stroke: "#34d399", sw: 3 });
  items.push({ k: "circle", cx: fx, cy: fy, r: 3.5, fill: "#fbbf24" });
  items.push({ k: "circle", cx: tx, cy: ty, r: 5.5, fill: "#34d399", stroke: "#171412", sw: 1 });
  items.push({ k: "text", x: ox, y: 351, text: "2x2 center seam (d4-e5) · " + legal.length + " legal · K=" + ticks + " ticks", fill: "#a8a29e", size: 10.5 });

  return {
    bestMove: best.uci,
    trauma: best.trauma,
    rho: best.rho,
    legalCount: legal.length,
    topCandidates: cands.slice(0, 5).map((x) => ({ move: x.uci, trauma: x.trauma, rho: x.rho, cp: x.cp })),
    fieldScene: { "@": "scene/1", w: 360, h: 360, bg: "#171412", items }
  };
};`;

/**
 * Extract the pure-ES2022 Quotient URL Codec body directly from branch 03
 * (stripping `export ` keywords so it executes cleanly inside `js/sandbox-1`!).
 */
function loadQuotientCodecBody() {
  const codecPath = path.join(
    __dirname,
    "../03_quotient_url_and_living_audio_lab/quotient_url_codec.mjs"
  );
  const raw = fs.readFileSync(codecPath, "utf8");
  // Strip leading block comment and `export ` keywords, keep pure ES2022 BigInt codec intact
  return raw
    .replace(/^\/\*[\s\S]*?\*\/\s*/, "")
    .replace(/\bexport\s+function\s+/g, "function ");
}

export const PURE_QUOTIENT_CODEC_SRC = `return (i) => {
${loadQuotientCodecBody()}
  const rawIn = String(i && i.fenOrToken !== undefined ? i.fenOrToken : "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1").trim();
  const canonicalMirror = Boolean(i && i.canonicalMirror);
  const opts = { canonicalMirror };
  const isFen = rawIn.indexOf("/") >= 0;
  let token, decodedFen, stats;
  if (isFen) {
    stats = bitStatsForFEN(rawIn, opts);
    token = stats.token;
    decodedFen = decodeQuotientURLToFEN(token, opts);
  } else {
    token = rawIn;
    decodedFen = decodeQuotientURLToFEN(token, opts);
    stats = bitStatsForFEN(decodedFen, opts);
  }
  const maxBarW = 225;
  const baseBits = Math.max(stats.fen4Bits, stats.exactBits, 1);
  const bar = (y, label, bits, col, sub) => {
    const bw = Math.max(3, Math.round((bits / baseBits) * maxBarW));
    return [
      { k: "text", x: 16, y: y + 13, text: label, fill: "#d6d3d1", size: 10.5 },
      { k: "rect", x: 138, y, w: bw, h: 17, rx: 3, fill: col },
      { k: "text", x: 144 + bw, y: y + 13, text: bits + " b" + (sub || ""), fill: "#fbbf24", size: 10.5 }
    ];
  };
  const items = [
    { k: "text", x: 16, y: 20, text: "[HOST / BRIDGE] Z2 Quotient Codec (" + (isFen ? "FEN->tok" : "tok->FEN") + ") · mirror=" + canonicalMirror, fill: "#fbbf24", size: 11 },
    { k: "text", x: 16, y: 36, text: "ratio=" + stats.ratioVsFen4.toFixed(3) + "x vs FEN-4 · " + stats.tokenChars + " b64u chars · " + (stats.noPromo ? "noPromo" : "promo"), fill: "#a8a29e", size: 10 },
    ...bar(50, "Turn + Castle", stats.turnBits + stats.castlingBits, "#60a5fa", ""),
    ...bar(78, "Stratum Header", stats.stratumHeaderBits, "#a78bfa", ""),
    ...bar(106, "Placement (C(n,k))", stats.placementBits, "#34d399", ""),
    ...bar(134, "Conditional EP", stats.epBits, "#f472b6", stats.epCandidates === 0 ? " (0 cand)" : ""),
    { k: "line", x1: 16, y1: 162, x2: 424, y2: 162, stroke: "#44403c", sw: 1 },
    ...bar(172, "Exact Total", stats.exactBits, "#fbbf24", " (H=" + stats.theoreticalBits + ")"),
    ...bar(200, "FEN-4 Baseline", stats.fen4Bits, "#64748b", " (" + stats.fen4Chars + " ch)"),
    { k: "text", x: 16, y: 237, text: "token: " + token, fill: "#6ee7b7", size: 9.5 }
  ];
  return {
    token,
    decodedFen,
    exactBits: stats.exactBits,
    compressionRatio: stats.ratioVsFen4,
    stratumScene: { "@": "scene/1", w: 440, h: 250, bg: "#171412", items }
  };
};`;

// Compile reusable in-process Node 22 handles from the exact same pure core sources
const _eval684 = new Function(PURE_CHESS_684P_SRC)();
export function eval684pZeroTree(fen, ticks = 6) {
  return _eval684({ fen, ticks });
}

// Direct single-move trauma scorer (shares exact CHAMPION_B64, zero search tree)
const _singleMoveEvalSrc = PURE_CHESS_684P_SRC.replace(
  "const cands = [];",
  `if (i && i.onlyMove) {
    const target = legal.find((m) => moveToUCI(m) === i.onlyMove);
    if (!target) throw new Error("Illegal onlyMove: " + i.onlyMove);
    const u = makeMove(st, target);
    const chk = inCheck(st, st.stm);
    let scoreCp, trauma, rho;
    if (isInsufficient(st.b) || st.halfmove >= 100) { scoreCp = 0; trauma = 0; rho = 0; }
    else if (countLegal(st) === 0) { scoreCp = chk ? (MATE_SCORE - 1) : 0; trauma = chk ? -300 : 0; rho = 0; }
    else { const res = runNCA(st.b, persp, ticks, false); trauma = res.trauma; rho = res.rho; scoreCp = Math.round(-trauma * 100); }
    unmakeMove(st, target, u);
    return { move: i.onlyMove, trauma: +trauma.toFixed(4), rho: +rho.toFixed(4), cp: scoreCp };
  }
  const cands = [];`
);
const _evalSingle684 = new Function(_singleMoveEvalSrc)();
export function evalPostMoveCp684p(fen, uciMove, ticks = 6) {
  return _evalSingle684({ fen, ticks, onlyMove: uciMove });
}

// Reusable chess move-gen & Zobrist helper (mirrors uci_invariant_engine.mjs)
const PIECE_MAP = { P:1, N:2, B:3, R:4, Q:5, K:6, p:-1, n:-2, b:-3, r:-4, q:-5, k:-6 };
const PROMO_CHAR = { 2:"n", 3:"b", 4:"r", 5:"q" };
const CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;
const WR = 4, WK = 6, BR = -4, BK = -6;
const KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const KING_D = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const ALL_RAY_D = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
const ORTHO_D = ALL_RAY_D.slice(0, 4);
const DIAG_D = ALL_RAY_D.slice(4, 8);
const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

// Deterministic Zobrist 64-bit tables (identical seed to uci_invariant_engine.mjs)
let rngState = 0x123456789ABCDEF0n;
function nextU64() {
  let x = rngState;
  x ^= x >> 12n;
  x ^= (x << 25n) & 0xFFFFFFFFFFFFFFFFn;
  x ^= x >> 27n;
  rngState = x;
  return (x * 0x2545F4914F6CDD1Dn) & 0xFFFFFFFFFFFFFFFFn;
}
const Z_PIECE = Array.from({ length: 13 }, () => Array.from({ length: 64 }, nextU64));
const Z_SIDE = nextU64();
const Z_CASTLE = Array.from({ length: 16 }, nextU64);
const Z_EP = Array.from({ length: 9 }, nextU64);

export function computeZobristHash(st) {
  let h = 0n;
  for (let sq = 0; sq < 64; sq++) {
    const p = st.b[sq];
    if (p !== 0) h ^= Z_PIECE[p + 6][sq];
  }
  if (st.stm === -1) h ^= Z_SIDE;
  h ^= Z_CASTLE[st.castle & 15];
  h ^= Z_EP[st.epSq >= 0 ? (st.epSq & 7) : 8];
  return h;
}

export function parseFENState(fen) {
  const parts = String(fen).trim().split(/\s+/);
  const b = new Int8Array(64);
  const rows = parts[0].split("/");
  if (rows.length !== 8) throw new Error("Invalid FEN ranks: " + fen);
  let wking = -1, bking = -1;
  for (let r = 0; r < 8; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= "1" && ch <= "8") c += ch.charCodeAt(0) - 48;
      else {
        const p = PIECE_MAP[ch];
        if (!p) throw new Error("Invalid FEN char: " + ch);
        b[r * 8 + c] = p;
        if (p === WK) wking = r * 8 + c;
        if (p === BK) bking = r * 8 + c;
        c++;
      }
    }
    if (c !== 8) throw new Error(`FEN rank ${8 - r} width ${c} != 8 in ${fen}`);
  }
  if (wking < 0 || bking < 0) throw new Error("Missing king in FEN: " + fen);
  const stm = parts[1] === "b" ? -1 : 1;
  const cs = parts[2] || "-";
  let castle = 0;
  if (cs.includes("K")) castle |= CR_WK;
  if (cs.includes("Q")) castle |= CR_WQ;
  if (cs.includes("k")) castle |= CR_BK;
  if (cs.includes("q")) castle |= CR_BQ;
  const es = parts[3] || "-";
  const epSq = es !== "-" && es.length === 2 ? (8 - parseInt(es[1], 10)) * 8 + (es.charCodeAt(0) - 97) : -1;
  const halfmove = parseInt(parts[4] || "0", 10) || 0;
  const fullmove = parseInt(parts[5] || "1", 10) || 1;
  const st = { b, stm, castle, epSq, halfmove, fullmove, wking, bking, hash: 0n };
  st.hash = computeZobristHash(st);
  return st;
}

export function stateToFEN(st) {
  const sym = "kqrbnp.PNBRQK";
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0, row = "";
    for (let c = 0; c < 8; c++) {
      const p = st.b[r * 8 + c];
      if (p === 0) empty++;
      else { if (empty) { row += empty; empty = 0; } row += sym[p + 6]; }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  let cs = "";
  if (st.castle & CR_WK) cs += "K";
  if (st.castle & CR_WQ) cs += "Q";
  if (st.castle & CR_BK) cs += "k";
  if (st.castle & CR_BQ) cs += "q";
  const es = st.epSq >= 0 ? String.fromCharCode(97 + (st.epSq & 7)) + (8 - (st.epSq >> 3)) : "-";
  return `${rows.join("/")} ${st.stm === 1 ? "w" : "b"} ${cs || "-"} ${es} ${st.halfmove} ${st.fullmove}`;
}

export function isAttacked(b, sq, bySide) {
  const r = sq >> 3, c = sq & 7;
  const pr = bySide === 1 ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) {
    if (c > 0 && b[pr * 8 + c - 1] === bySide) return true;
    if (c < 7 && b[pr * 8 + c + 1] === bySide) return true;
  }
  const kn = 2 * bySide;
  for (const [dr, dc] of KNIGHT_D) {
    const nr = r + dr, nc = c + dc;
    if (inB(nr, nc) && b[nr * 8 + nc] === kn) return true;
  }
  const kg = 6 * bySide;
  for (const [dr, dc] of KING_D) {
    const nr = r + dr, nc = c + dc;
    if (inB(nr, nc) && b[nr * 8 + nc] === kg) return true;
  }
  const rk = 4 * bySide, qn = 5 * bySide;
  for (const [dr, dc] of ORTHO_D) {
    let nr = r + dr, nc = c + dc;
    while (inB(nr, nc)) {
      const p = b[nr * 8 + nc];
      if (p !== 0) { if (p === rk || p === qn) return true; break; }
      nr += dr; nc += dc;
    }
  }
  const bs = 3 * bySide;
  for (const [dr, dc] of DIAG_D) {
    let nr = r + dr, nc = c + dc;
    while (inB(nr, nc)) {
      const p = b[nr * 8 + nc];
      if (p !== 0) { if (p === bs || p === qn) return true; break; }
      nr += dr; nc += dc;
    }
  }
  return false;
}

export function inCheck(st, side) {
  const ksq = side === 1 ? st.wking : st.bking;
  return ksq >= 0 && isAttacked(st.b, ksq, -side);
}

export function makeMoveInPlace(st, m) {
  const b = st.b;
  const undo = { captured: b[m.to], castle: st.castle, epSq: st.epSq, halfmove: st.halfmove, hash: st.hash, wking: st.wking, bking: st.bking };
  const p = b[m.from], cap = b[m.to];
  st.epSq = -1;
  b[m.from] = 0;
  if (m.flags & 1) {
    const csq = st.stm === 1 ? m.to + 8 : m.to - 8;
    undo.captured = b[csq];
    b[csq] = 0;
  }
  b[m.to] = m.promo ? m.promo * st.stm : p;
  if (p === WK) st.wking = m.to;
  else if (p === BK) st.bking = m.to;
  if (m.flags & 2) {
    if (m.to === 62) { b[63] = 0; b[61] = WR; }
    else if (m.to === 58) { b[56] = 0; b[59] = WR; }
    else if (m.to === 6) { b[7] = 0; b[5] = BR; }
    else if (m.to === 2) { b[0] = 0; b[3] = BR; }
  }
  if (m.flags & 8) st.epSq = (m.from + m.to) >> 1;
  if (m.from === 60 || m.to === 60) st.castle &= ~(CR_WK | CR_WQ);
  if (m.from === 63 || m.to === 63) st.castle &= ~CR_WK;
  if (m.from === 56 || m.to === 56) st.castle &= ~CR_WQ;
  if (m.from === 4 || m.to === 4) st.castle &= ~(CR_BK | CR_BQ);
  if (m.from === 7 || m.to === 7) st.castle &= ~CR_BK;
  if (m.from === 0 || m.to === 0) st.castle &= ~CR_BQ;
  st.halfmove = (Math.abs(p) === 1 || cap !== 0 || (m.flags & 1)) ? 0 : st.halfmove + 1;
  if (st.stm === -1) st.fullmove++;
  st.stm = -st.stm;
  st.hash = computeZobristHash(st);
  return undo;
}

export function unmakeMoveInPlace(st, m, u) {
  const b = st.b;
  st.stm = -st.stm;
  if (st.stm === -1) st.fullmove--;
  b[m.from] = m.promo ? st.stm : b[m.to];
  if (m.flags & 1) {
    b[m.to] = 0;
    b[st.stm === 1 ? m.to + 8 : m.to - 8] = u.captured;
  } else b[m.to] = u.captured;
  if (m.flags & 2) {
    if (m.to === 62) { b[63] = WR; b[61] = 0; }
    else if (m.to === 58) { b[56] = WR; b[59] = 0; }
    else if (m.to === 6) { b[7] = BR; b[5] = 0; }
    else if (m.to === 2) { b[0] = BR; b[3] = 0; }
  }
  st.castle = u.castle;
  st.epSq = u.epSq;
  st.halfmove = u.halfmove;
  st.hash = u.hash;
  st.wking = u.wking;
  st.bking = u.bking;
}

export function moveToUCI(m) {
  return String.fromCharCode(97 + (m.from & 7)) + (8 - (m.from >> 3)) + String.fromCharCode(97 + (m.to & 7)) + (8 - (m.to >> 3)) + (m.promo ? PROMO_CHAR[m.promo] : "");
}

export function genLegalMoves(st) {
  const b = st.b, side = st.stm, pseudo = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p === 0 || (p > 0 ? 1 : -1) !== side) continue;
    const ap = Math.abs(p), r = sq >> 3, c = sq & 7;
    if (ap === 1) {
      const dir = side === 1 ? -1 : 1, startR = side === 1 ? 6 : 1, promoR = side === 1 ? 0 : 7, nr = r + dir;
      if (nr >= 0 && nr < 8) {
        const to1 = nr * 8 + c;
        if (b[to1] === 0) {
          if (nr === promoR) for (const pr of [5,4,3,2]) pseudo.push({ from: sq, to: to1, promo: pr, flags: 0 });
          else {
            pseudo.push({ from: sq, to: to1, promo: 0, flags: 0 });
            if (r === startR && b[(r + 2 * dir) * 8 + c] === 0) pseudo.push({ from: sq, to: (r + 2 * dir) * 8 + c, promo: 0, flags: 8 });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc >= 0 && nc < 8) {
            const to = nr * 8 + nc, tp = b[to];
            if (tp !== 0 && (tp > 0 ? 1 : -1) === -side) {
              if (nr === promoR) for (const pr of [5,4,3,2]) pseudo.push({ from: sq, to, promo: pr, flags: 4 });
              else pseudo.push({ from: sq, to, promo: 0, flags: 4 });
            } else if (to === st.epSq) pseudo.push({ from: sq, to, promo: 0, flags: 5 });
          }
        }
      }
    } else if (ap === 2) {
      for (const [dr, dc] of KNIGHT_D) {
        const nr = r + dr, nc = c + dc;
        if (inB(nr, nc)) {
          const to = nr * 8 + nc, tp = b[to];
          if (tp === 0) pseudo.push({ from: sq, to, promo: 0, flags: 0 });
          else if ((tp > 0 ? 1 : -1) === -side) pseudo.push({ from: sq, to, promo: 0, flags: 4 });
        }
      }
    } else if (ap === 3 || ap === 4 || ap === 5) {
      const d0 = ap === 3 ? 4 : 0, d1 = ap === 4 ? 4 : 8;
      for (let d = d0; d < d1; d++) {
        let nr = r + ALL_RAY_D[d][0], nc = c + ALL_RAY_D[d][1];
        while (inB(nr, nc)) {
          const to = nr * 8 + nc, tp = b[to];
          if (tp === 0) pseudo.push({ from: sq, to, promo: 0, flags: 0 });
          else { if ((tp > 0 ? 1 : -1) === -side) pseudo.push({ from: sq, to, promo: 0, flags: 4 }); break; }
          nr += ALL_RAY_D[d][0]; nc += ALL_RAY_D[d][1];
        }
      }
    } else {
      for (const [dr, dc] of KING_D) {
        const nr = r + dr, nc = c + dc;
        if (inB(nr, nc)) {
          const to = nr * 8 + nc, tp = b[to];
          if (tp === 0) pseudo.push({ from: sq, to, promo: 0, flags: 0 });
          else if ((tp > 0 ? 1 : -1) === -side) pseudo.push({ from: sq, to, promo: 0, flags: 4 });
        }
      }
      if (side === 1 && sq === 60 && !isAttacked(b, 60, -1)) {
        if ((st.castle & CR_WK) && b[61] === 0 && b[62] === 0 && b[63] === WR && !isAttacked(b, 61, -1) && !isAttacked(b, 62, -1))
          pseudo.push({ from: 60, to: 62, promo: 0, flags: 2 });
        if ((st.castle & CR_WQ) && b[59] === 0 && b[58] === 0 && b[57] === 0 && b[56] === WR && !isAttacked(b, 59, -1) && !isAttacked(b, 58, -1))
          pseudo.push({ from: 60, to: 58, promo: 0, flags: 2 });
      } else if (side === -1 && sq === 4 && !isAttacked(b, 4, 1)) {
        if ((st.castle & CR_BK) && b[5] === 0 && b[6] === 0 && b[7] === BR && !isAttacked(b, 5, 1) && !isAttacked(b, 6, 1))
          pseudo.push({ from: 4, to: 6, promo: 0, flags: 2 });
        if ((st.castle & CR_BQ) && b[3] === 0 && b[2] === 0 && b[1] === 0 && b[0] === BR && !isAttacked(b, 3, 1) && !isAttacked(b, 2, 1))
          pseudo.push({ from: 4, to: 2, promo: 0, flags: 2 });
      }
    }
  }
  const legal = [];
  for (const m of pseudo) {
    const u = makeMoveInPlace(st, m);
    if (!inCheck(st, side)) legal.push(m);
    unmakeMoveInPlace(st, m, u);
  }
  return legal;
}

export function findLegalMove(fen, uci) {
  const st = parseFENState(fen);
  const legal = genLegalMoves(st);
  return legal.find((m) => moveToUCI(m) === uci) || null;
}

export function applyUCIMove(fen, uci) {
  const st = parseFENState(fen);
  const m = genLegalMoves(st).find((x) => moveToUCI(x) === uci);
  if (!m) return null;
  makeMoveInPlace(st, m);
  return stateToFEN(st);
}
