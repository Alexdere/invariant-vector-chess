#!/usr/bin/env node
// uci_invariant_engine.mjs
// Zero-build pure Node.js 22 UCI wrapper/engine for Invariant-Vector-NCA 1.0.
// Proxies seamlessly to native C++20 binary (./uci_coherent_engine or $UCI_NATIVE_BIN)
// when available, or runs the exact 684-param JS CPU NCA natively (force with --js-only).

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const jsOnly = args.includes("--js-only");

function findNativeBinary() {
  if (jsOnly) return null;
  const candidates = [];
  if (process.env.UCI_NATIVE_BIN) candidates.push(process.env.UCI_NATIVE_BIN);
  candidates.push(path.join(__dirname, "uci_coherent_engine"));
  candidates.push(path.join(__dirname, "uci_coherent_engine.exe"));
  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    } catch {
      // ignore
    }
  }
  return null;
}

const nativeBin = findNativeBinary();
if (nativeBin) {
  const child = spawn(nativeBin, [], { stdio: ["pipe", "pipe", "pipe"] });
  process.stdin.pipe(child.stdin);
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  child.on("exit", (code, sig) => {
    process.exit(code ?? (sig ? 1 : 0));
  });
  child.on("error", (err) => {
    process.stderr.write(`Failed to launch native binary ${nativeBin}: ${err.message}\n`);
    process.exit(1);
  });
  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));
} else {
  startPureJsEngine();
}

// ============================================================================
// Pure JS 684-param Coherent Z2 Invariant Vector Automaton UCI Engine
// ============================================================================
function startPureJsEngine() {
  const W_COUNT = 684;
  const DEFAULT_K = 6;
  const MATE_SCORE = 30000;
  const MATE_THRESHOLD = MATE_SCORE - 256;
  const CP_SCALE = 100.0;

  const CHAMPION_B64 =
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

  const WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK = 6;
  const BP = -1, BN = -2, BB = -3, BR = -4, BQ = -5, BK = -6;
  const CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;

  const KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING_D = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const ALL_RAY_D = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  const ORTHO_D = ALL_RAY_D.slice(0, 4);
  const DIAG_D = ALL_RAY_D.slice(4, 8);
  const PIECE_MAP = { P:1, N:2, B:3, R:4, Q:5, K:6, p:-1, n:-2, b:-3, r:-4, q:-5, k:-6 };
  const PIECE_SYM = "kqrbnp.PNBRQK";
  const PROMO_CHAR = { 2:"n", 3:"b", 4:"r", 5:"q" };

  function inB(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function sigmoid(x) { return 1.0 / (1.0 + Math.exp(-Math.max(-30, Math.min(30, x)))); }
  function softplus(x) { return x > 20 ? x : Math.log1p(Math.exp(x)); }

  function decodeGenomeB64(b64) {
    const clean = b64.replace(/\s+/g, "");
    const raw = Buffer.from(clean, "base64");
    if (raw.length !== W_COUNT) return null;
    const out = new Float32Array(W_COUNT);
    const scale = 1.5 / 127.0;
    for (let i = 0; i < W_COUNT; i++) {
      let v = raw[i];
      if (v > 127) v -= 256;
      out[i] = v * scale;
    }
    return out;
  }

  function unpackMeta(g) {
    const charges = new Float32Array(7);
    for (let t = 1; t <= 6; t++) charges[t] = 0.15 + 1.35 * sigmoid(2.0 * g[664 + (t - 1)]);
    const leak = 0.08 + 0.35 * sigmoid(2.0 * g[682]);
    const xray = 0.10 + 0.40 * sigmoid(2.0 * g[683]);
    return { charges, leak, xray };
  }

  // Zobrist tables (BigInt 64-bit)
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

  function computeHash(st) {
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

  function parseFEN(fen) {
    const parts = fen.trim().split(/\s+/);
    const b = new Int8Array(64);
    const rows = parts[0].split("/");
    let wking = -1, bking = -1;
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= "1" && ch <= "8") c += parseInt(ch, 10);
        else {
          const p = PIECE_MAP[ch] || 0;
          b[r * 8 + c] = p;
          if (p === WK) wking = r * 8 + c;
          if (p === BK) bking = r * 8 + c;
          c++;
        }
      }
    }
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
    st.hash = computeHash(st);
    return st;
  }

  function startpos() {
    return parseFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  }

  function cloneState(st) {
    return {
      b: new Int8Array(st.b),
      stm: st.stm,
      castle: st.castle,
      epSq: st.epSq,
      halfmove: st.halfmove,
      fullmove: st.fullmove,
      wking: st.wking,
      bking: st.bking,
      hash: st.hash,
    };
  }

  function isAttacked(b, sq, bySide) {
    const r = sq >> 3, c = sq & 7;
    const pr = bySide === 1 ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) {
      if (c > 0 && b[pr * 8 + c - 1] === bySide) return true;
      if (c < 7 && b[pr * 8 + c + 1] === bySide) return true;
    }
    const kn = 2 * bySide;
    for (let i = 0; i < 8; i++) {
      const nr = r + KNIGHT_D[i][0], nc = c + KNIGHT_D[i][1];
      if (inB(nr, nc) && b[nr * 8 + nc] === kn) return true;
    }
    const kg = 6 * bySide;
    for (let i = 0; i < 8; i++) {
      const nr = r + KING_D[i][0], nc = c + KING_D[i][1];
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

  function makeMoveInPlace(st, m) {
    const b = st.b;
    const undo = {
      captured: b[m.to],
      castle: st.castle,
      epSq: st.epSq,
      halfmove: st.halfmove,
      hash: st.hash,
      wking: st.wking,
      bking: st.bking,
    };
    const p = b[m.from];
    const cap = b[m.to];
    st.hash ^= Z_EP[st.epSq >= 0 ? (st.epSq & 7) : 8];
    st.hash ^= Z_CASTLE[st.castle & 15];
    st.epSq = -1;
    st.hash ^= Z_PIECE[p + 6][m.from];
    b[m.from] = 0;
    if (m.flags & 1) {
      const csq = st.stm === 1 ? m.to + 8 : m.to - 8;
      undo.captured = b[csq];
      st.hash ^= Z_PIECE[b[csq] + 6][csq];
      b[csq] = 0;
    } else if (cap !== 0) {
      st.hash ^= Z_PIECE[cap + 6][m.to];
    }
    const placed = m.promo ? m.promo * st.stm : p;
    b[m.to] = placed;
    st.hash ^= Z_PIECE[placed + 6][m.to];
    if (p === WK) st.wking = m.to;
    else if (p === BK) st.bking = m.to;
    if (m.flags & 2) {
      if (m.to === 62) { st.hash ^= Z_PIECE[WR + 6][63] ^ Z_PIECE[WR + 6][61]; b[63] = 0; b[61] = WR; }
      else if (m.to === 58) { st.hash ^= Z_PIECE[WR + 6][56] ^ Z_PIECE[WR + 6][59]; b[56] = 0; b[59] = WR; }
      else if (m.to === 6) { st.hash ^= Z_PIECE[BR + 6][7] ^ Z_PIECE[BR + 6][5]; b[7] = 0; b[5] = BR; }
      else if (m.to === 2) { st.hash ^= Z_PIECE[BR + 6][0] ^ Z_PIECE[BR + 6][3]; b[0] = 0; b[3] = BR; }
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
    st.hash ^= Z_SIDE ^ Z_CASTLE[st.castle & 15] ^ Z_EP[st.epSq >= 0 ? (st.epSq & 7) : 8];
    return undo;
  }

  function unmakeMoveInPlace(st, m, undo) {
    const b = st.b;
    st.stm = -st.stm;
    if (st.stm === -1) st.fullmove--;
    const p = m.promo ? st.stm : b[m.to];
    b[m.from] = p;
    if (m.flags & 1) {
      b[m.to] = 0;
      b[st.stm === 1 ? m.to + 8 : m.to - 8] = undo.captured;
    } else {
      b[m.to] = undo.captured;
    }
    if (m.flags & 2) {
      if (m.to === 62) { b[63] = WR; b[61] = 0; }
      else if (m.to === 58) { b[56] = WR; b[59] = 0; }
      else if (m.to === 6) { b[7] = BR; b[5] = 0; }
      else if (m.to === 2) { b[0] = BR; b[3] = 0; }
    }
    st.castle = undo.castle;
    st.epSq = undo.epSq;
    st.halfmove = undo.halfmove;
    st.hash = undo.hash;
    st.wking = undo.wking;
    st.bking = undo.bking;
  }

  function genPseudo(st) {
    const b = st.b;
    const side = st.stm;
    const out = [];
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
              if (r === startR && b[(r + 2 * dir) * 8 + c] === 0) {
                out.push({ from: sq, to: (r + 2 * dir) * 8 + c, promo: 0, flags: 8 });
              }
            }
          }
          for (let dc = -1; dc <= 1; dc += 2) {
            const nc = c + dc;
            if (nc >= 0 && nc < 8) {
              const to = nr * 8 + nc;
              const tp = b[to];
              if (tp !== 0 && (tp > 0 ? 1 : -1) === -side) {
                if (nr === promoR) {
                  out.push({ from: sq, to, promo: 5, flags: 4 });
                  out.push({ from: sq, to, promo: 4, flags: 4 });
                  out.push({ from: sq, to, promo: 3, flags: 4 });
                  out.push({ from: sq, to, promo: 2, flags: 4 });
                } else {
                  out.push({ from: sq, to, promo: 0, flags: 4 });
                }
              } else if (to === st.epSq) {
                out.push({ from: sq, to, promo: 0, flags: 5 });
              }
            }
          }
        }
      } else if (ap === 2) {
        for (let i = 0; i < 8; i++) {
          const nr = r + KNIGHT_D[i][0], nc = c + KNIGHT_D[i][1];
          if (inB(nr, nc)) {
            const to = nr * 8 + nc, tp = b[to];
            if (tp === 0) out.push({ from: sq, to, promo: 0, flags: 0 });
            else if ((tp > 0 ? 1 : -1) === -side) out.push({ from: sq, to, promo: 0, flags: 4 });
          }
        }
      } else if (ap === 3 || ap === 4 || ap === 5) {
        const d0 = ap === 3 ? 4 : 0;
        const d1 = ap === 4 ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          let nr = r + ALL_RAY_D[d][0], nc = c + ALL_RAY_D[d][1];
          while (inB(nr, nc)) {
            const to = nr * 8 + nc, tp = b[to];
            if (tp === 0) out.push({ from: sq, to, promo: 0, flags: 0 });
            else {
              if ((tp > 0 ? 1 : -1) === -side) out.push({ from: sq, to, promo: 0, flags: 4 });
              break;
            }
            nr += ALL_RAY_D[d][0]; nc += ALL_RAY_D[d][1];
          }
        }
      } else {
        for (let i = 0; i < 8; i++) {
          const nr = r + KING_D[i][0], nc = c + KING_D[i][1];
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
    const pseudo = genPseudo(st);
    const legal = [];
    const side = st.stm;
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      const u = makeMoveInPlace(st, m);
      if (!inCheck(st, side)) legal.push(m);
      unmakeMoveInPlace(st, m, u);
    }
    return legal;
  }

  function countLegal(st) {
    const pseudo = genPseudo(st);
    let cnt = 0;
    const side = st.stm;
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      const u = makeMoveInPlace(st, m);
      if (!inCheck(st, side)) cnt++;
      unmakeMoveInPlace(st, m, u);
    }
    return cnt;
  }

  function givesCheck(st, m) {
    const u = makeMoveInPlace(st, m);
    const chk = inCheck(st, st.stm);
    unmakeMoveInPlace(st, m, u);
    return chk;
  }

  function isInsufficientMaterial(b) {
    let minors = 0;
    for (let sq = 0; sq < 64; sq++) {
      const ap = Math.abs(b[sq]);
      if (ap === 1 || ap === 4 || ap === 5) return false;
      if (ap === 2 || ap === 3) { if (++minors >= 2) return false; }
    }
    return true;
  }

  function moveToUCI(m) {
    if (!m) return "0000";
    return (
      String.fromCharCode(97 + (m.from & 7)) +
      (8 - (m.from >> 3)) +
      String.fromCharCode(97 + (m.to & 7)) +
      (8 - (m.to >> 3)) +
      (m.promo ? PROMO_CHAR[m.promo] : "")
    );
  }

  function parseUCIMove(st, uci) {
    if (!uci || uci.length < 4) return null;
    const from = (8 - parseInt(uci[1], 10)) * 8 + (uci.charCodeAt(0) - 97);
    const to = (8 - parseInt(uci[3], 10)) * 8 + (uci.charCodeAt(2) - 97);
    let promo = 0;
    if (uci.length >= 5) {
      const pc = uci[4].toLowerCase();
      if (pc === "q") promo = 5;
      else if (pc === "r") promo = 4;
      else if (pc === "b") promo = 3;
      else if (pc === "n") promo = 2;
    }
    const legal = genLegal(st);
    for (const m of legal) {
      if (m.from === from && m.to === to && m.promo === promo) return m;
    }
    return null;
  }

  function perft(st, depth) {
    if (depth === 0) return 1;
    const legal = genLegal(st);
    if (depth === 1) return legal.length;
    let total = 0;
    for (let i = 0; i < legal.length; i++) {
      const u = makeMoveInPlace(st, legal[i]);
      total += perft(st, depth - 1);
      unmakeMoveInPlace(st, legal[i], u);
    }
    return total;
  }

  // Canonical Z2 transform
  function canonicalizeBoard(b, persp, out) {
    if (persp === 1) {
      out.set(b);
    } else {
      for (let r = 0; r < 8; r++) {
        const sr = (7 - r) * 8, dr = r * 8;
        for (let c = 0; c < 8; c++) out[dr + c] = -b[sr + c];
      }
    }
    return out;
  }

  function localDeg(cb, sq) {
    const p = cb[sq];
    if (p === 0) return 0;
    const sig = p > 0 ? 1 : -1;
    const ap = Math.abs(p);
    const r = sq >> 3, c = sq & 7;
    let cnt = 0;
    if (ap === 1) {
      const dir = sig > 0 ? -1 : 1;
      const nr = r + dir;
      if (nr >= 0 && nr < 8) {
        if (cb[nr * 8 + c] === 0) {
          cnt++;
          if ((sig > 0 && r === 6) || (sig < 0 && r === 1)) {
            const nr2 = r + 2 * dir;
            if (nr2 >= 0 && nr2 < 8 && cb[nr2 * 8 + c] === 0) cnt++;
          }
        }
        if (c > 0 && cb[nr * 8 + c - 1] * sig < 0) cnt++;
        if (c < 7 && cb[nr * 8 + c + 1] * sig < 0) cnt++;
      }
    } else if (ap === 2) {
      for (let i = 0; i < 8; i++) {
        const nr = r + KNIGHT_D[i][0], nc = c + KNIGHT_D[i][1];
        if (inB(nr, nc) && cb[nr * 8 + nc] * sig <= 0) cnt++;
      }
    } else if (ap === 6) {
      for (let i = 0; i < 8; i++) {
        const nr = r + KING_D[i][0], nc = c + KING_D[i][1];
        if (inB(nr, nc) && cb[nr * 8 + nc] * sig <= 0) cnt++;
      }
    } else {
      const d0 = ap === 3 ? 4 : 0;
      const d1 = ap === 4 ? 4 : 8;
      for (let d = d0; d < d1; d++) {
        let nr = r + ALL_RAY_D[d][0], nc = c + ALL_RAY_D[d][1];
        while (inB(nr, nc)) {
          const np = cb[nr * 8 + nc];
          if (np === 0) cnt++;
          else { if (np * sig < 0) cnt++; break; }
          nr += ALL_RAY_D[d][0]; nc += ALL_RAY_D[d][1];
        }
      }
    }
    return cnt * 0.125;
  }

  function runNCACPU(board, persp, genome, ticks = DEFAULT_K, captureFields = false) {
    const cb = new Int8Array(64);
    canonicalizeBoard(board, persp, cb);
    const { charges, leak, xray } = unpackMeta(genome);
    let v = new Float32Array(512);
    let vNext = new Float32Array(512);
    const inVec = new Float32Array(32);
    const hid = new Float32Array(16);

    for (let sq = 0; sq < 64; sq++) {
      const p = cb[sq];
      const sig = p > 0 ? 1 : (p < 0 ? -1 : 0);
      const ap = Math.abs(p);
      const g = ap > 0 ? charges[ap] : 0.0;
      const off = sq * 8;
      v[off] = sig * g * 0.5;
      v[off + 1] = ap === 6 ? (sig > 0 ? -1.0 : 1.0) : 0.0;
      v[off + 2] = sig > 0 ? localDeg(cb, sq) * 0.35 : 0.0;
      v[off + 3] = sig < 0 ? localDeg(cb, sq) * 0.35 : 0.0;
    }

    let tick1Norm = 0.0;
    let cohResidual = 0.0;
    const perSqResid = captureFields ? new Float32Array(64) : null;
    const perSqCurl = captureFields ? new Float32Array(64) : null;

    for (let t = 0; t < ticks; t++) {
      let stepDiffSq = 0.0;
      for (let sq = 0; sq < 64; sq++) {
        const r = sq >> 3, c = sq & 7;
        const off = sq * 8;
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
        for (let i = 0; i < 8; i++) {
          const nr = r + KNIGHT_D[i][0], nc = c + KNIGHT_D[i][1];
          if (inB(nr, nc)) {
            const nsq = nr * 8 + nc;
            const wt = Math.abs(cb[nsq]) === 2 ? 1.0 : 0.10;
            const o = nsq * 8;
            a0+=v[o]*wt; a1+=v[o+1]*wt; a2+=v[o+2]*wt; a3+=v[o+3]*wt; a4+=v[o+4]*wt; a5+=v[o+5]*wt; a6+=v[o+6]*wt; a7+=v[o+7]*wt;
          }
        }
        for (let i = 0; i < 8; i++) {
          const nr = r + KING_D[i][0], nc = c + KING_D[i][1];
          if (inB(nr, nc)) {
            const nsq = nr * 8 + nc;
            const wt = Math.abs(cb[nsq]) === 6 ? 0.9 : 0.14;
            const o = nsq * 8;
            a0+=v[o]*wt; a1+=v[o+1]*wt; a2+=v[o+2]*wt; a3+=v[o+3]*wt; a4+=v[o+4]*wt; a5+=v[o+5]*wt; a6+=v[o+6]*wt; a7+=v[o+7]*wt;
          }
        }
        inVec[8]=a0*0.22; inVec[9]=a1*0.22; inVec[10]=a2*0.22; inVec[11]=a3*0.22;
        inVec[12]=a4*0.22; inVec[13]=a5*0.22; inVec[14]=a6*0.22; inVec[15]=a7*0.22;

        let r0=0,r1=0,r2=0,r3=0,r4=0,r5=0,r6=0,r7=0;
        for (let d = 0; d < 8; d++) {
          const dr = ALL_RAY_D[d][0], dc = ALL_RAY_D[d][1];
          let atten = 1.0;
          const isOrtho = d < 4;
          for (let k = 1; k < 8; k++) {
            const nr = r + dr * k, nc = c + dc * k;
            if (!inB(nr, nc)) break;
            const nsq = nr * 8 + nc;
            const np = Math.abs(cb[nsq]);
            const boost = ((isOrtho && (np === 4 || np === 5)) || (!isOrtho && (np === 3 || np === 5))) ? 1.0 : 0.22;
            const wt = atten * boost;
            const o = nsq * 8;
            r0+=v[o]*wt; r1+=v[o+1]*wt; r2+=v[o+2]*wt; r3+=v[o+3]*wt; r4+=v[o+4]*wt; r5+=v[o+5]*wt; r6+=v[o+6]*wt; r7+=v[o+7]*wt;
            if (np !== 0) {
              atten *= xray;
              if (atten < 0.06) break;
            }
          }
        }
        inVec[16]=r0*0.18; inVec[17]=r1*0.18; inVec[18]=r2*0.18; inVec[19]=r3*0.18;
        inVec[20]=r4*0.18; inVec[21]=r5*0.18; inVec[22]=r6*0.18; inVec[23]=r7*0.18;

        const upOff = r > 0 ? (r - 1) * 64 + c * 8 : -1;
        const dnOff = r < 7 ? (r + 1) * 64 + c * 8 : -1;
        let curlE = 0.0;
        for (let ch = 0; ch < 8; ch++) {
          const vUp = upOff >= 0 ? v[upOff + ch] : 0.0;
          const vDn = dnOff >= 0 ? v[dnOff + ch] : 0.0;
          const cv = 0.5 * (inVec[8 + ch] + inVec[16 + ch] - inVec[ch]) + 0.35 * (vUp - vDn);
          inVec[24 + ch] = cv;
          curlE += cv * cv;
        }
        if (captureFields && t === ticks - 1) perSqCurl[sq] = Math.sqrt(curlE);

        for (let h = 0; h < 16; h++) {
          let acc = genome[512 + h];
          for (let i = 0; i < 32; i++) acc += inVec[i] * genome[i * 16 + h];
          hid[h] = acc > 0.0 ? acc : 0.0;
        }
        const p = cb[sq];
        const sig = p > 0 ? 1 : (p < 0 ? -1 : 0);
        const ap = Math.abs(p);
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
        if (captureFields && t === ticks - 1) perSqResid[sq] = Math.sqrt(sqDiff);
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
    const sqTrauma = captureFields ? new Float32Array(64) : null;
    for (let sq = 0; sq < 64; sq++) {
      const off = sq * 8;
      const p = cb[sq];
      const sig = p > 0 ? 1 : (p < 0 ? -1 : 0);
      const ap = Math.abs(p);
      const g = ap > 0 ? charges[ap] : 0.0;
      let err = 0.0;
      for (let j = 0; j < 8; j++) err += 0.25 * genome[670 + j] * v[off + j];
      const f8 = v[off + 1] < -0.15 ? Math.abs(v[off + 1]) * Math.max(0.0, v[off + 3] - 0.8 * v[off + 2]) : 0.0;
      const f9 = v[off + 1] > 0.15 ? v[off + 1] * v[off + 2] : 0.0;
      const f10 = sig > 0 && ap !== 6 ? g * Math.max(0.0, v[off + 3] - 0.85 * v[off + 2]) : 0.0;
      const f11 = -sig * g;
      err += u8 * f8 - u9 * f9 + u10 * f10 + u11 * f11;
      trauma += err;
      if (captureFields) sqTrauma[sq] = err;
    }
    const rho = Math.sqrt(cohResidual * 64.0) / (tick1Norm + 1e-6);
    if (!captureFields) return { trauma, cohResidual, rho, charges, leak, xray };

    const curl = new Float32Array(64);
    const resid = new Float32Array(64);
    const tMap = new Float32Array(64);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const csq = r * 8 + c;
        const wsq = persp === 1 ? csq : (7 - r) * 8 + c;
        curl[wsq] = perSqCurl[csq];
        resid[wsq] = perSqResid[csq];
        tMap[wsq] = sqTrauma[csq];
      }
    }
    return { trauma, cohResidual, rho, charges, leak, xray, curl, resid, sqTrauma: tMap };
  }

  // Engine state
  const eng = {
    st: startpos(),
    history: [],
    genome: decodeGenomeB64(CHAMPION_B64),
    mode: "2ply",
    ticks: DEFAULT_K,
    repPenaltyCp: 40,
    nodes: 0,
    startTime: 0,
    budgetMs: 0,
    hasBudget: false,
    stopped: false,
  };
  eng.history.push(eng.st.hash);

  function traumaToCp(t) {
    const cp = Math.round(-t * CP_SCALE);
    return Math.max(-MATE_THRESHOLD + 1, Math.min(MATE_THRESHOLD - 1, cp));
  }

  function formatScore(sc) {
    if (sc >= MATE_THRESHOLD) {
      const plies = MATE_SCORE - sc;
      return `score mate ${Math.max(1, Math.floor((plies + 1) / 2))}`;
    }
    if (sc <= -MATE_THRESHOLD) {
      const plies = MATE_SCORE + sc;
      return `score mate -${Math.max(1, Math.floor((plies + 1) / 2))}`;
    }
    return `score cp ${sc}`;
  }

  function countHash(h) {
    let c = 0;
    for (let i = 0; i < eng.history.length; i++) if (eng.history[i] === h) c++;
    return c;
  }

  function evalLeafCp(st, persp) {
    eng.nodes++;
    const t = runNCACPU(st.b, persp, eng.genome, eng.ticks, false).trauma;
    let cp = traumaToCp(t);
    if (eng.repPenaltyCp > 0) {
      const occ = countHash(st.hash);
      if (occ >= 2) cp = -eng.repPenaltyCp;
      else if (occ === 1) cp -= eng.repPenaltyCp;
    }
    return cp;
  }

  function timeUp() {
    if (eng.stopped) return true;
    if (eng.hasBudget && (eng.nodes & 7) === 0 && Date.now() - eng.startTime >= eng.budgetMs) {
      eng.stopped = true;
      return true;
    }
    return false;
  }

  function orderMoves(st, moves) {
    const scored = moves.map((m) => {
      let s = 0;
      if (m.flags & 4) {
        const vic = (m.flags & 1) ? 1 : Math.abs(st.b[m.to]);
        const att = Math.abs(st.b[m.from]);
        s += 1000 + vic * 16 - att;
      }
      if (m.promo) s += 800 + m.promo * 20;
      if (givesCheck(st, m)) s += 500;
      return { m, s };
    });
    scored.sort((a, b) => b.s - a.s);
    return scored.map((x) => x.m);
  }

  function search3Selective(ply, alpha, beta, persp, isTop) {
    if (timeUp()) return { score: 0, pv: [] };
    const legal = genLegal(eng.st);
    if (legal.length === 0) {
      return { score: inCheck(eng.st, eng.st.stm) ? -(MATE_SCORE - ply) : 0, pv: [] };
    }
    if (isInsufficientMaterial(eng.st.b) || eng.st.halfmove >= 100) return { score: 0, pv: [] };
    if (ply >= 3) {
      const cp = evalLeafCp(eng.st, persp);
      return { score: eng.st.stm === persp ? cp : -cp, pv: [] };
    }
    const inChk = inCheck(eng.st, eng.st.stm);
    let moves = legal;
    let best = -MATE_SCORE - 10;
    let bestPv = [];
    if (ply === 2 && !isTop && !inChk) {
      moves = legal.filter((m) => (m.flags & 4) || m.promo || givesCheck(eng.st, m));
      const spCp = evalLeafCp(eng.st, persp);
      const sp = eng.st.stm === persp ? spCp : -spCp;
      if (moves.length === 0 || sp >= beta) return { score: sp >= beta ? beta : sp, pv: [] };
      best = sp;
      if (sp > alpha) alpha = sp;
    }
    moves = orderMoves(eng.st, moves);
    for (const m of moves) {
      const u = makeMoveInPlace(eng.st, m);
      eng.history.push(eng.st.hash);
      const child = search3Selective(ply + 1, -beta, -alpha, persp, isTop);
      eng.history.pop();
      unmakeMoveInPlace(eng.st, m, u);
      if (eng.stopped) return { score: best, pv: bestPv };
      const s = -child.score;
      if (s > best) {
        best = s;
        bestPv = [m, ...child.pv];
      }
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    return { score: best, pv: bestPv };
  }

  function out(line) {
    process.stdout.write(line + "\n");
  }

  function runGo(rest) {
    const toks = rest.split(/\s+/).filter(Boolean);
    let movetime = -1, wtime = -1, btime = -1, winc = 0, binc = 0, depth = -1;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t === "movetime") movetime = parseInt(toks[++i], 10);
      else if (t === "wtime") wtime = parseInt(toks[++i], 10);
      else if (t === "btime") btime = parseInt(toks[++i], 10);
      else if (t === "winc") winc = parseInt(toks[++i], 10);
      else if (t === "binc") binc = parseInt(toks[++i], 10);
      else if (t === "depth") depth = parseInt(toks[++i], 10);
      else if (t === "infinite") { movetime = -1; wtime = -1; btime = -1; }
    }
    let activeMode = eng.mode;
    if (depth === 1) activeMode = "1ply";
    else if (depth === 2) activeMode = "2ply";
    else if (depth >= 3) activeMode = "3ply-selective";

    eng.startTime = Date.now();
    eng.nodes = 0;
    eng.stopped = false;
    eng.hasBudget = false;
    eng.budgetMs = 0;
    if (movetime > 0) {
      eng.hasBudget = true;
      eng.budgetMs = movetime > 20 ? movetime - 15 : movetime;
    } else if (eng.st.stm === 1 && wtime > 0) {
      eng.hasBudget = true;
      eng.budgetMs = Math.max(10, Math.min(Math.floor(wtime * 0.4), Math.floor(wtime / 30 + winc * 0.6)));
    } else if (eng.st.stm === -1 && btime > 0) {
      eng.hasBudget = true;
      eng.budgetMs = Math.max(10, Math.min(Math.floor(btime * 0.4), Math.floor(btime / 30 + binc * 0.6)));
    }

    let rootLegal = genLegal(eng.st);
    if (rootLegal.length === 0) {
      out("info string terminal position (no legal moves)");
      out("bestmove 0000");
      return;
    }
    const persp = eng.st.stm;
    rootLegal = orderMoves(eng.st, rootLegal);

    let bestMove = rootLegal[0];
    let bestScore = -MATE_SCORE - 10;
    let bestPv = [bestMove];
    const d1Entries = [];

    for (const m of rootLegal) {
      const u = makeMoveInPlace(eng.st, m);
      const chk = inCheck(eng.st, eng.st.stm);
      let s;
      if (isInsufficientMaterial(eng.st.b) || eng.st.halfmove >= 100) s = 0;
      else if (countLegal(eng.st) === 0) s = chk ? MATE_SCORE - 1 : 0;
      else s = evalLeafCp(eng.st, persp);
      unmakeMoveInPlace(eng.st, m, u);
      d1Entries.push({ m, score: s, pv: [m], isCheck: chk });
      if (s > bestScore) { bestScore = s; bestMove = m; bestPv = [m]; }
      if (s === MATE_SCORE - 1) break;
    }

    const emitInfo = (d, sd, sc, pv) => {
      const ms = Math.max(0, Date.now() - eng.startTime);
      const nps = ms > 0 ? Math.floor((eng.nodes * 1000) / ms) : eng.nodes * 1000;
      out(`info depth ${d} seldepth ${sd} nodes ${eng.nodes} time ${ms} nps ${nps} ${formatScore(sc)} pv ${pv.map(moveToUCI).join(" ")}`);
    };

    emitInfo(1, 1, bestScore, bestPv);

    if (activeMode !== "1ply" && bestScore !== MATE_SCORE - 1) {
      d1Entries.sort((a, b) => b.score - a.score);
      let d2BestScore = -MATE_SCORE - 10;
      let d2BestMove = d1Entries[0].m;
      let d2BestPv = [d2BestMove];
      const d2Entries = [];

      for (let i = 0; i < d1Entries.length; i++) {
        if (timeUp()) break;
        const m = d1Entries[i].m;
        const u1 = makeMoveInPlace(eng.st, m);
        eng.history.push(eng.st.hash);
        let s;
        let bestReply = null;
        if (isInsufficientMaterial(eng.st.b) || eng.st.halfmove >= 100) s = 0;
        else {
          let opp = genLegal(eng.st);
          if (opp.length === 0) s = inCheck(eng.st, eng.st.stm) ? MATE_SCORE - 1 : 0;
          else {
            opp = orderMoves(eng.st, opp);
            let worst = MATE_SCORE + 10;
            for (const om of opp) {
              const u2 = makeMoveInPlace(eng.st, om);
              let s2;
              if (isInsufficientMaterial(eng.st.b) || eng.st.halfmove >= 100) s2 = 0;
              else if (countLegal(eng.st) === 0) s2 = inCheck(eng.st, eng.st.stm) ? -(MATE_SCORE - 2) : 0;
              else s2 = evalLeafCp(eng.st, persp);
              unmakeMoveInPlace(eng.st, om, u2);
              if (s2 < worst) {
                worst = s2;
                bestReply = om;
                if (worst <= d2BestScore && i > 0) break;
              }
            }
            s = worst;
          }
        }
        eng.history.pop();
        unmakeMoveInPlace(eng.st, m, u1);
        const pv = bestReply ? [m, bestReply] : [m];
        d2Entries.push({ m, score: s, pv, isCheck: d1Entries[i].isCheck });
        if (s > d2BestScore) { d2BestScore = s; d2BestMove = m; d2BestPv = pv; }
        if (d2BestScore === MATE_SCORE - 1) break;
      }

      if (d2Entries.length > 0) {
        bestScore = d2BestScore;
        bestMove = d2BestMove;
        bestPv = d2BestPv;
        emitInfo(2, 2, bestScore, bestPv);
      }

      if (activeMode === "3ply-selective" && !eng.stopped && bestScore < MATE_THRESHOLD) {
        d2Entries.sort((a, b) => b.score - a.score);
        const cands = d2Entries.filter((e, idx) => idx < 6 || e.isCheck || (e.m.flags & 4) || e.m.promo);
        let d3Best = -MATE_SCORE - 10;
        let d3Move = bestMove;
        let d3Pv = bestPv;
        let alpha = -MATE_SCORE - 10;
        let doneAny = false;
        for (let i = 0; i < cands.length; i++) {
          if (timeUp()) break;
          const m = cands[i].m;
          const isTop = i < 6 || cands[i].isCheck;
          const u1 = makeMoveInPlace(eng.st, m);
          eng.history.push(eng.st.hash);
          const child = search3Selective(1, -MATE_SCORE - 10, -alpha, persp, isTop);
          eng.history.pop();
          unmakeMoveInPlace(eng.st, m, u1);
          if (eng.stopped) break;
          doneAny = true;
          const s = -child.score;
          if (s > d3Best) {
            d3Best = s;
            d3Move = m;
            d3Pv = [m, ...child.pv];
            if (s > alpha) alpha = s;
          }
          if (d3Best >= MATE_SCORE - 3) break;
        }
        if (doneAny) {
          bestScore = d3Best;
          bestMove = d3Move;
          bestPv = d3Pv;
          emitInfo(3, 3, bestScore, bestPv);
        }
      }
    }

    const diag = runNCACPU(eng.st.b, persp, eng.genome, eng.ticks, false);
    out(`info string trauma=${diag.trauma.toFixed(4)} rho=${diag.rho.toFixed(4)} coh=${diag.cohResidual.toFixed(4)} mode=${activeMode} ticks=${eng.ticks} backend=js`);
    out(`bestmove ${moveToUCI(bestMove)}`);
  }

  function handleSetOption(rest) {
    const lower = rest.toLowerCase();
    const np = lower.indexOf("name ");
    if (np < 0) return;
    const vp = lower.indexOf(" value ", np + 5);
    let name, val = "";
    if (vp >= 0) {
      name = rest.slice(np + 5, vp).trim().toLowerCase();
      val = rest.slice(vp + 7).trim();
    } else {
      name = rest.slice(np + 5).trim().toLowerCase();
    }
    if (name === "mode") {
      const vl = val.toLowerCase();
      if (vl === "1ply" || vl === "2ply" || vl === "3ply-selective") eng.mode = vl;
      else if (vl === "3ply") eng.mode = "3ply-selective";
    } else if (name === "ticks") {
      const t = parseInt(val, 10);
      if (t >= 1 && t <= 12) eng.ticks = t;
    } else if (name === "repetitionpenalty") {
      const rp = parseInt(val, 10);
      if (rp >= 0 && rp <= 500) eng.repPenaltyCp = rp;
    } else if (name === "genomeb64" && val && val !== "<empty>") {
      const g = decodeGenomeB64(val);
      if (g) eng.genome = g;
      else out("info string error: invalid GenomeB64 (expected 684 INT8 bytes)");
    }
  }

  function handlePosition(rest) {
    const toks = rest.split(/\s+/).filter(Boolean);
    if (!toks.length) return;
    let i = 0;
    if (toks[i] === "startpos") {
      eng.st = startpos();
      eng.history = [eng.st.hash];
      i++;
    } else if (toks[i] === "fen") {
      i++;
      const fenParts = [];
      while (i < toks.length && toks[i] !== "moves") fenParts.push(toks[i++]);
      if (fenParts.length) {
        eng.st = parseFEN(fenParts.join(" "));
        eng.history = [eng.st.hash];
      }
    }
    if (toks[i] === "moves") {
      i++;
      while (i < toks.length) {
        const m = parseUCIMove(eng.st, toks[i++]);
        if (m) {
          makeMoveInPlace(eng.st, m);
          eng.history.push(eng.st.hash);
        }
      }
    }
  }

  function printDisplay() {
    const d = runNCACPU(eng.st.b, eng.st.stm, eng.genome, eng.ticks, true);
    out("\n +---+---+---+---+---+---+---+---+");
    for (let r = 0; r < 8; r++) {
      let row = `${8 - r}|`;
      for (let c = 0; c < 8; c++) row += ` ${PIECE_SYM[eng.st.b[r * 8 + c] + 6]} |`;
      out(row);
      out(" +---+---+---+---+---+---+---+---+");
    }
    out("   a   b   c   d   e   f   g   h");
    out(`stm=${eng.st.stm === 1 ? "w" : "b"} hm=${eng.st.halfmove} trauma=${d.trauma.toFixed(4)} (cp=${traumaToCp(d.trauma)}) rho=${d.rho.toFixed(4)} coh=${d.cohResidual.toFixed(4)} backend=js`);
    out("\n[8x8 Trauma Map]                        [8x8 Curl Map]");
    for (let r = 0; r < 8; r++) {
      let lt = "", lc = "";
      for (let c = 0; c < 8; c++) {
        lt += d.sqTrauma[r * 8 + c].toFixed(2).padStart(6, " ");
        lc += d.curl[r * 8 + c].toFixed(2).padStart(5, " ");
      }
      out(`${lt}    ${lc}`);
    }
  }

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (raw) => {
    const line = raw.trim();
    if (!line) return;
    const sp = line.indexOf(" ");
    const cmd = sp < 0 ? line : line.slice(0, sp);
    const rest = sp < 0 ? "" : line.slice(sp + 1).trim();

    if (cmd === "uci") {
      out("id name Invariant-Vector-NCA 1.0");
      out("id author Alexdere");
      out("option name Mode type combo default 2ply var 1ply var 2ply var 3ply-selective");
      out("option name Ticks type spin default 6 min 1 max 12");
      out(`option name GenomeB64 type string default ${CHAMPION_B64}`);
      out("option name RepetitionPenalty type spin default 40 min 0 max 500");
      out("uciok");
    } else if (cmd === "isready") {
      out("readyok");
    } else if (cmd === "ucinewgame") {
      eng.st = startpos();
      eng.history = [eng.st.hash];
    } else if (cmd === "setoption") {
      handleSetOption(rest);
    } else if (cmd === "position") {
      handlePosition(rest);
    } else if (cmd === "go") {
      runGo(rest);
    } else if (cmd === "d") {
      printDisplay();
    } else if (cmd === "eval") {
      const d = runNCACPU(eng.st.b, eng.st.stm, eng.genome, eng.ticks, false);
      const gs = Array.from(d.charges.slice(1)).map((x) => x.toFixed(6)).join(",");
      out(`eval stm=${eng.st.stm === 1 ? "w" : "b"} trauma=${d.trauma.toFixed(6)} cp=${traumaToCp(d.trauma)} rho=${d.rho.toFixed(6)} coh=${d.cohResidual.toFixed(6)} leak=${d.leak.toFixed(6)} xray=${d.xray.toFixed(6)} mode=${eng.mode} ticks=${eng.ticks} backend=js g=[${gs}]`);
    } else if (cmd === "perft") {
      const depth = Math.max(0, parseInt(rest, 10) || 1);
      const t0 = Date.now();
      const legal = genLegal(eng.st);
      let total = 0;
      if (depth === 0) total = 1;
      else {
        for (const m of legal) {
          const u = makeMoveInPlace(eng.st, m);
          const n = perft(eng.st, depth - 1);
          unmakeMoveInPlace(eng.st, m, u);
          total += n;
          out(`${moveToUCI(m)}: ${n}`);
        }
      }
      out(`nodes ${total} time ${Date.now() - t0} ms`);
    } else if (cmd === "stop") {
      eng.stopped = true;
    } else if (cmd === "quit") {
      rl.close();
      process.exit(0);
    }
  });
}
