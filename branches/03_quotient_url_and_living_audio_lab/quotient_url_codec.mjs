/**
 * quotient_url_codec.mjs
 * Zero-dependency ES module (Node.js 22 + modern browsers).
 *
 * Exact reversible combinatorial BigInt binomial (comb(n, k)) quotient-stratum
 * chess board codec producing compact URL-safe Base64url tokens (no '=', '+', '/').
 *
 * Bitstream layout (MSB-first, 100% self-delimiting, zero length prefix):
 *   [1 bit]  turn (0 = white 'w', 1 = black 'b')
 *   [1 bit]  hasCastling (if 1, next 4 bits encode castling-1 in 0..14)
 *   [1 bit]  noPromo (1 = both sides within standard piece counts, 0 = promoted)
 *   [w_hdr]  ceil(log2(wRad * bRad)) bits: exact valid material count pair
 *            conditioned on castling-fixed rook counts (fwR, fbR)
 *   [w_plc]  ceil(log2(placeRadix)) bits: exact BigInt multinomial placement:
 *              - White pawns on 48 interior squares (ranks 2..7)
 *              - Black pawns on remaining (48 - wP) interior squares
 *              - Unfixed Kings (when canonicalMirror && castle===0 && ep===-1,
 *                White King is folded onto queenside files a..d to shave 1 bit!)
 *              - Unfixed Rooks, Knights, Bishops, Queens via comb(empty, count)
 *   [w_ep]   0 bits when no structural EP candidate exists, else ceil(log2(k+1)) bits
 *
 * Z2 Horizontal File-Mirror Canonicalization:
 *   Default (`canonicalMirror: false`): 100% EXACT lossless round-trip
 *     decodeQuotientURLToFEN(encodeFENToQuotientURL(fen4)) === fen4
 *   Optional (`canonicalMirror: true`): When castling === 0 and ep === -1,
 *     folds the board under horizontal reflection (f -> 7 - f) so the White
 *     King lies in files {a,b,c,d} (fixed-point-free involution), shaving ~1 bit.
 *     In this mode, decodeQuotientURLToFEN(tok, { canonicalMirror: true })
 *     returns the canonical Z2 orbit representative (either board or its mirror).
 *
 *   (Note: `encodeFENToQuotientURL(fen, { canonicalMirror: false, preserveMirrorBit: false })`
 *    is default exact lossless with ZERO wasted bits.)
 */

const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const WHITE = 0, BLACK = 1;
const CASTLE_WK = 1, CASTLE_WQ = 2, CASTLE_BK = 4, CASTLE_BQ = 8;
const SQ_A1 = 0, SQ_E1 = 4, SQ_H1 = 7, SQ_A8 = 56, SQ_E8 = 60, SQ_H8 = 63;

const FILES = "abcdefgh";
const RANKS = "12345678";
const PIECE_CHARS = {
  1: "P", 2: "N", 3: "B", 4: "R", 5: "Q", 6: "K",
  "-1": "p", "-2": "n", "-3": "b", "-4": "r", "-5": "q", "-6": "k",
};
const CHAR_TO_PIECE = {
  P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6,
  p: -1, n: -2, b: -3, r: -4, q: -5, k: -6,
};

// Interior squares: ranks 2..7 in a1=0..h8=63 indexing
const INTERIOR_SQUARES = [];
for (let sq = 8; sq < 56; sq++) INTERIOR_SQUARES.push(sq);

// Precompute BigInt binomial table comb(n, k) for 0 <= n <= 64, 0 <= k <= 64
const COMB = Array.from({ length: 65 }, () => new Array(65).fill(0n));
for (let n = 0; n <= 64; n++) {
  COMB[n][0] = 1n;
  COMB[n][n] = 1n;
  for (let k = 1; k < n; k++) {
    COMB[n][k] = COMB[n - 1][k - 1] + COMB[n - 1][k];
  }
}

function combBig(n, k) {
  if (k < 0 || k > n) return 0n;
  return COMB[n][k];
}

function bitLengthBig(x) {
  if (x <= 0n) return 0;
  let bits = 0;
  let v = x;
  while (v > 0n) {
    v >>= 1n;
    bits++;
  }
  return bits;
}

function ceilLog2Big(radix) {
  if (radix <= 1n) return 0;
  return bitLengthBig(radix - 1n);
}

function log2BigApprox(x) {
  if (x <= 1n) return 0;
  const bl = bitLengthBig(x);
  if (bl <= 52) return Math.log2(Number(x));
  const shift = bl - 52;
  const top = Number(x >> BigInt(shift));
  return Math.log2(top) + shift;
}

// ---------------------------------------------------------------------------
// Base64url (pure JS, works identically in Node.js and browsers, no padding)
// ---------------------------------------------------------------------------
const B64U = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64U_INV = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) B64U_INV[B64U.charCodeAt(i)] = i;

function bytesToBase64Url(bytes) {
  let out = "";
  const n = bytes.length;
  for (let i = 0; i < n; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < n ? bytes[i + 1] : 0;
    const b2 = i + 2 < n ? bytes[i + 2] : 0;
    const trip = (b0 << 16) | (b1 << 8) | b2;
    out += B64U[(trip >> 18) & 63];
    out += B64U[(trip >> 12) & 63];
    if (i + 1 < n) out += B64U[(trip >> 6) & 63];
    if (i + 2 < n) out += B64U[trip & 63];
  }
  return out;
}

function base64UrlToBytes(str) {
  const clean = str.trim();
  if (!clean.length) return new Uint8Array(0);
  const rem = clean.length & 3;
  if (rem === 1) throw new Error("Invalid Base64url length");
  const outLen = (clean.length >> 2) * 3 + (rem === 2 ? 1 : rem === 3 ? 2 : 0);
  const out = new Uint8Array(outLen);
  let oi = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = i + 2 < clean.length ? clean.charCodeAt(i + 2) : -1;
    const c3 = i + 3 < clean.length ? clean.charCodeAt(i + 3) : -1;
    const v0 = c0 < 128 ? B64U_INV[c0] : -1;
    const v1 = c1 < 128 ? B64U_INV[c1] : -1;
    const v2 = c2 === -1 ? 0 : (c2 < 128 ? B64U_INV[c2] : -1);
    const v3 = c3 === -1 ? 0 : (c3 < 128 ? B64U_INV[c3] : -1);
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) throw new Error("Invalid Base64url character");
    const trip = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[oi++] = (trip >> 16) & 255;
    if (c2 !== -1) out[oi++] = (trip >> 8) & 255;
    if (c3 !== -1) out[oi++] = trip & 255;
  }
  return out;
}

// ---------------------------------------------------------------------------
// MSB-first BitWriter / BitReader with BigInt support
// ---------------------------------------------------------------------------
class BitWriter {
  constructor() {
    this.bits = [];
  }
  writeBit(b) {
    this.bits.push(b ? 1 : 0);
  }
  writeBitsBig(val, width) {
    if (width <= 0) return;
    let v = BigInt(val);
    if (v < 0n || v >= (1n << BigInt(width))) {
      throw new RangeError(`Value ${v} out of range for ${width} bits`);
    }
    for (let s = width - 1; s >= 0; s--) {
      this.bits.push(Number((v >> BigInt(s)) & 1n));
    }
  }
  get length() {
    return this.bits.length;
  }
  toBytes() {
    const n = this.bits.length;
    const out = new Uint8Array((n + 7) >> 3);
    for (let i = 0; i < n; i++) {
      if (this.bits[i]) out[i >> 3] |= 1 << (7 - (i & 7));
    }
    return out;
  }
}

class BitReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.bitLen = bytes.length * 8;
    this.pos = 0;
  }
  readBit() {
    if (this.pos >= this.bitLen) throw new Error("Unexpected end of bitstream");
    const i = this.pos++;
    return (this.bytes[i >> 3] >> (7 - (i & 7))) & 1;
  }
  readBitsBig(width) {
    if (width <= 0) return 0n;
    let val = 0n;
    for (let i = 0; i < width; i++) {
      val = (val << 1n) | BigInt(this.readBit());
    }
    return val;
  }
}

// ---------------------------------------------------------------------------
// Combinatorial Ranking / Unranking (BigInt exact)
// ---------------------------------------------------------------------------
function rankCombination(chosenSorted, n, k) {
  if (k === 0 || k === n) return 0n;
  let rank = 0n;
  let prev = -1;
  let remK = k;
  for (let i = 0; i < chosenSorted.length; i++) {
    const idx = chosenSorted[i];
    for (let j = prev + 1; j < idx; j++) {
      rank += combBig(n - 1 - j, remK - 1);
    }
    prev = idx;
    remK--;
  }
  return rank;
}

function unrankCombination(rankBig, n, k) {
  if (k === 0) return [];
  if (k === n) return Array.from({ length: n }, (_, i) => i);
  let rank = BigInt(rankBig);
  const out = [];
  let start = 0;
  let remK = k;
  for (let t = 0; t < k; t++) {
    for (let j = start; j < n; j++) {
      const c = combBig(n - 1 - j, remK - 1);
      if (rank < c) {
        out.push(j);
        start = j + 1;
        remK--;
        break;
      }
      rank -= c;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Exact Legal Material Count Vectors conditioned on min_rooks in {0, 1, 2}
// ---------------------------------------------------------------------------
function enumerateSideVectors(minRooks) {
  const noPromo = [];
  const promo = [];
  for (let p = 0; p <= 8; p++) {
    const miss = 8 - p;
    for (let n = 0; n < 3 + miss; n++) {
      const en = n > 2 ? n - 2 : 0;
      for (let b = 0; b < 3 + miss - en; b++) {
        const eb = b > 2 ? b - 2 : 0;
        for (let r = minRooks; r < 3 + miss - en - eb; r++) {
          const er = r > 2 ? r - 2 : 0;
          const maxQ = 1 + miss - en - eb - er;
          for (let q = 0; q <= maxQ; q++) {
            const vec = [p, n, b, r, q];
            if (n <= 2 && b <= 2 && r <= 2 && q <= 1) noPromo.push(vec);
            else promo.push(vec);
          }
        }
      }
    }
  }
  return { noPromo, promo };
}

const vecKey = (v) => `${v[0]},${v[1]},${v[2]},${v[3]},${v[4]}`;
const SIDE_NO_PROMO = {};
const SIDE_ALL = {};
const SIDE_NO_PROMO_IDX = {};
const SIDE_ALL_IDX = {};
for (const mr of [0, 1, 2]) {
  const { noPromo, promo } = enumerateSideVectors(mr);
  const all = noPromo.concat(promo);
  SIDE_NO_PROMO[mr] = noPromo;
  SIDE_ALL[mr] = all;
  SIDE_NO_PROMO_IDX[mr] = new Map(noPromo.map((v, i) => [vecKey(v), i]));
  SIDE_ALL_IDX[mr] = new Map(all.map((v, i) => [vecKey(v), i]));
}

// ---------------------------------------------------------------------------
// FEN <-> Internal State (a1=0, h8=63)
// ---------------------------------------------------------------------------
function parseFEN4(fen) {
  const parts = fen.trim().split(/\s+/);
  if (!parts[0]) throw new Error("Empty FEN");
  const rows = parts[0].split("/");
  if (rows.length !== 8) throw new Error(`Invalid FEN: expected 8 ranks, got ${rows.length}`);
  const squares = new Int8Array(64);
  for (let fi = 0; fi < 8; fi++) {
    const rank = 7 - fi;
    let file = 0;
    for (const ch of rows[fi]) {
      if (ch >= "1" && ch <= "8") {
        file += ch.charCodeAt(0) - 48;
      } else {
        const p = CHAR_TO_PIECE[ch];
        if (p === undefined) throw new Error(`Invalid FEN piece char '${ch}'`);
        if (file >= 8) throw new Error("FEN rank overflow");
        squares[rank * 8 + file] = p;
        file++;
      }
    }
    if (file !== 8) throw new Error(`FEN rank ${8 - fi} has ${file} files instead of 8`);
  }
  const turn = parts[1] === "b" ? BLACK : WHITE;
  let castling = 0;
  const cstr = parts[2] || "-";
  if (cstr !== "-") {
    if (cstr.includes("K")) castling |= CASTLE_WK;
    if (cstr.includes("Q")) castling |= CASTLE_WQ;
    if (cstr.includes("k")) castling |= CASTLE_BK;
    if (cstr.includes("q")) castling |= CASTLE_BQ;
  }
  let ep = -1;
  if (parts[3] && parts[3] !== "-") {
    const f = FILES.indexOf(parts[3][0]);
    const r = RANKS.indexOf(parts[3][1]);
    if (f < 0 || r < 0) throw new Error(`Invalid EP square '${parts[3]}'`);
    ep = r * 8 + f;
  }
  return { squares, turn, castling, ep };
}

function stateToFEN4({ squares, turn, castling, ep }) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let empty = 0;
    let row = "";
    const base = r * 8;
    for (let f = 0; f < 8; f++) {
      const p = squares[base + f];
      if (p === 0) empty++;
      else {
        if (empty) { row += empty; empty = 0; }
        row += PIECE_CHARS[p];
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  const turnStr = turn === WHITE ? "w" : "b";
  let cStr = "";
  if (castling & CASTLE_WK) cStr += "K";
  if (castling & CASTLE_WQ) cStr += "Q";
  if (castling & CASTLE_BK) cStr += "k";
  if (castling & CASTLE_BQ) cStr += "q";
  if (!cStr) cStr = "-";
  const epStr = ep === -1 ? "-" : (FILES[ep & 7] + RANKS[ep >> 3]);
  return `${rows.join("/")} ${turnStr} ${cStr} ${epStr}`;
}

export function normalizeFEN4(fen) {
  return stateToFEN4(parseFEN4(fen));
}

function castlingFixedSquares(castling) {
  const fixedMap = new Map();
  let fwR = 0, fbR = 0;
  if (castling & (CASTLE_WK | CASTLE_WQ)) fixedMap.set(SQ_E1, KING);
  if (castling & CASTLE_WK) { fixedMap.set(SQ_H1, ROOK); fwR++; }
  if (castling & CASTLE_WQ) { fixedMap.set(SQ_A1, ROOK); fwR++; }
  if (castling & (CASTLE_BK | CASTLE_BQ)) fixedMap.set(SQ_E8, -KING);
  if (castling & CASTLE_BK) { fixedMap.set(SQ_H8, -ROOK); fbR++; }
  if (castling & CASTLE_BQ) { fixedMap.set(SQ_A8, -ROOK); fbR++; }
  return { fixedMap, fwR, fbR };
}

function structuralEpFiles(squares, turn, captureRequired = false) {
  const files = [];
  if (turn === WHITE) {
    // Black just double-pushed: origin rank 6 (48+f), skipped rank 5 (40+f), landed rank 4 (32+f)
    for (let f = 0; f < 8; f++) {
      if (squares[48 + f] === 0 && squares[40 + f] === 0 && squares[32 + f] === -PAWN) {
        if (captureRequired) {
          const adj = (f > 0 && squares[32 + f - 1] === PAWN) || (f < 7 && squares[32 + f + 1] === PAWN);
          if (!adj) continue;
        }
        files.push(f);
      }
    }
  } else {
    // White just double-pushed: origin rank 1 (8+f), skipped rank 2 (16+f), landed rank 3 (24+f)
    for (let f = 0; f < 8; f++) {
      if (squares[8 + f] === 0 && squares[16 + f] === 0 && squares[24 + f] === PAWN) {
        if (captureRequired) {
          const adj = (f > 0 && squares[24 + f - 1] === -PAWN) || (f < 7 && squares[24 + f + 1] === -PAWN);
          if (!adj) continue;
        }
        files.push(f);
      }
    }
  }
  return files;
}

function mirrorHorizontalState(st) {
  const nsq = new Int8Array(64);
  for (let r = 0; r < 8; r++) {
    const base = r * 8;
    for (let f = 0; f < 8; f++) nsq[base + (7 - f)] = st.squares[base + f];
  }
  const nep = st.ep === -1 ? -1 : ((st.ep >> 3) * 8 + (7 - (st.ep & 7)));
  return { squares: nsq, turn: st.turn, castling: st.castling, ep: nep };
}

export function mirrorFENHorizontal(fen) {
  return stateToFEN4(mirrorHorizontalState(parseFEN4(fen)));
}

export function canonicalizeFENZ2(fen) {
  const st = parseFEN4(fen);
  if (st.castling !== 0 || st.ep !== -1) return { fen4: stateToFEN4(st), mirrored: false };
  let wk = -1;
  for (let sq = 0; sq < 64; sq++) if (st.squares[sq] === KING) { wk = sq; break; }
  if ((wk & 7) >= 4) return { fen4: stateToFEN4(mirrorHorizontalState(st)), mirrored: true };
  return { fen4: stateToFEN4(st), mirrored: false };
}

function packMixedRadix(digitsAndBases) {
  let val = 0n;
  let radix = 1n;
  for (let i = 0; i < digitsAndBases.length; i++) {
    const [d, b] = digitsAndBases[i];
    if (b <= 1n) continue;
    val = val * b + d;
    radix *= b;
  }
  return { val, radix };
}

function unpackMixedRadix(valBig, bases) {
  let val = BigInt(valBig);
  const digits = new Array(bases.length);
  for (let i = bases.length - 1; i >= 0; i--) {
    const b = bases[i];
    if (b <= 1n) digits[i] = 0n;
    else {
      digits[i] = val % b;
      val /= b;
    }
  }
  if (val !== 0n) throw new Error("Residual value after mixed-radix unpacking");
  return digits;
}

function hasPawnOnlyEpCandidate(squares, turn) {
  if (turn === WHITE) {
    for (let f = 0; f < 8; f++) {
      if (squares[48 + f] !== -PAWN && squares[48 + f] !== PAWN
          && squares[40 + f] !== -PAWN && squares[40 + f] !== PAWN
          && squares[32 + f] === -PAWN) return true;
    }
  } else {
    for (let f = 0; f < 8; f++) {
      if (squares[8 + f] !== PAWN && squares[8 + f] !== -PAWN
          && squares[16 + f] !== PAWN && squares[16 + f] !== -PAWN
          && squares[24 + f] === PAWN) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Core Encoder & Decoder (internal rich result for bitStatsForFEN)
// ---------------------------------------------------------------------------
function encodeInternal(fen, options = {}) {
  const canonicalMirror = Boolean(options.canonicalMirror);
  const strictEpCapture = Boolean(options.strictEpCapture);
  let st = parseFEN4(fen);
  const origFen4 = stateToFEN4(st);

  // Z2 horizontal reflection canonicalization:
  // Gate on pawn-only EP potential so encoder and decoder agree BEFORE
  // non-pawn pieces (e.g., a bishop on e6) are placed!
  const hasPotentialEpPre = hasPawnOnlyEpCandidate(st.squares, st.turn);
  const z2Eligible = st.castling === 0 && st.ep === -1 && !hasPotentialEpPre;
  let z2Applied = false;
  if (canonicalMirror && z2Eligible) {
    let wk = -1;
    for (let sq = 0; sq < 64; sq++) if (st.squares[sq] === KING) { wk = sq; break; }
    if (wk >= 0 && (wk & 7) >= 4) {
      st = mirrorHorizontalState(st);
      z2Applied = true;
    }
  }

  const { squares, turn, castling, ep } = st;
  const bw = new BitWriter();

  // 1. Turn (1 bit)
  bw.writeBit(turn);
  const turnBits = 1;

  // 2. Castling (1 bit any-castling flag + 4 bits if nonzero)
  const { fixedMap, fwR, fbR } = castlingFixedSquares(castling);
  let castlingBits;
  if (castling === 0) {
    bw.writeBit(0);
    castlingBits = 1;
  } else {
    bw.writeBit(1);
    bw.writeBitsBig(BigInt(castling - 1), 4);
    castlingBits = 5;
  }

  // Validate fixed castling squares match piece placement
  for (const [sq, p] of fixedMap.entries()) {
    if (squares[sq] !== p) {
      throw new Error(`Invalid castling flag: expected piece ${p} on square ${sq}, got ${squares[sq]}`);
    }
  }

  // Piece counts
  const wCounts = [0, 0, 0, 0, 0, 0, 0];
  const bCounts = [0, 0, 0, 0, 0, 0, 0];
  for (let sq = 0; sq < 64; sq++) {
    const p = squares[sq];
    if (p > 0) wCounts[p]++;
    else if (p < 0) bCounts[-p]++;
  }
  if (wCounts[KING] !== 1 || bCounts[KING] !== 1) {
    throw new Error(`Invalid king count: W=${wCounts[KING]}, B=${bCounts[KING]}`);
  }
  const wVec = [wCounts[PAWN], wCounts[KNIGHT], wCounts[BISHOP], wCounts[ROOK], wCounts[QUEEN]];
  const bVec = [bCounts[PAWN], bCounts[KNIGHT], bCounts[BISHOP], bCounts[ROOK], bCounts[QUEEN]];
  const wKey = vecKey(wVec);
  const bKey = vecKey(bVec);

  // 3. Stratum Header (prefix-free no_promo vs promo conditioned on castling min-rooks)
  const noPromo = SIDE_NO_PROMO_IDX[fwR].has(wKey) && SIDE_NO_PROMO_IDX[fbR].has(bKey);
  bw.writeBit(noPromo ? 1 : 0);
  let wIdx, bIdx, wRad, bRad;
  if (noPromo) {
    wIdx = SIDE_NO_PROMO_IDX[fwR].get(wKey);
    bIdx = SIDE_NO_PROMO_IDX[fbR].get(bKey);
    wRad = BigInt(SIDE_NO_PROMO[fwR].length);
    bRad = BigInt(SIDE_NO_PROMO[fbR].length);
  } else {
    if (!SIDE_ALL_IDX[fwR].has(wKey) || !SIDE_ALL_IDX[fbR].has(bKey)) {
      throw new Error("Illegal material count vector (exceeds promotion limit)");
    }
    wIdx = SIDE_ALL_IDX[fwR].get(wKey);
    bIdx = SIDE_ALL_IDX[fbR].get(bKey);
    wRad = BigInt(SIDE_ALL[fwR].length);
    bRad = BigInt(SIDE_ALL[fbR].length);
  }
  const hdrVal = BigInt(wIdx) * bRad + BigInt(bIdx);
  const hdrRadix = wRad * bRad;
  const hdrWidth = ceilLog2Big(hdrRadix);
  bw.writeBitsBig(hdrVal, hdrWidth);
  const stratumHeaderBits = 1 + hdrWidth;

  // 4. Combinatorial Placement (BigInt exact multinomial product)
  const pawnDigits = [];
  const wpPos = [];
  for (let i = 0; i < INTERIOR_SQUARES.length; i++) {
    if (squares[INTERIOR_SQUARES[i]] === PAWN) wpPos.push(i);
  }
  if (wpPos.length !== wCounts[PAWN]) throw new Error("Pawn found on rank 1 or 8");
  pawnDigits.push([rankCombination(wpPos, 48, wpPos.length), combBig(48, wpPos.length)]);

  const remInterior = [];
  for (let i = 0; i < INTERIOR_SQUARES.length; i++) {
    const sq = INTERIOR_SQUARES[i];
    if (squares[sq] !== PAWN) remInterior.push(sq);
  }
  const bpPos = [];
  for (let i = 0; i < remInterior.length; i++) {
    if (squares[remInterior[i]] === -PAWN) bpPos.push(i);
  }
  if (bpPos.length !== bCounts[PAWN]) throw new Error("Pawn found on rank 1 or 8");
  pawnDigits.push([rankCombination(bpPos, remInterior.length, bpPos.length), combBig(remInterior.length, bpPos.length)]);

  const occupied = new Set(fixedMap.keys());
  for (let i = 0; i < INTERIOR_SQUARES.length; i++) {
    const sq = INTERIOR_SQUARES[i];
    if (squares[sq] === PAWN || squares[sq] === -PAWN) occupied.add(sq);
  }
  let empty = [];
  for (let sq = 0; sq < 64; sq++) if (!occupied.has(sq)) empty.push(sq);

  // Unfixed Kings first (so Z2 mirror folding restricts WK to files a..d!)
  const splitZ2 = canonicalMirror && castling === 0;
  const foldHere = splitZ2 && !hasPotentialEpPre;
  const pieceOrder = [];
  if (!fixedMap.has(SQ_E1)) pieceOrder.push([KING, 1, foldHere]);
  if (!fixedMap.has(SQ_E8)) pieceOrder.push([-KING, 1, false]);
  pieceOrder.push(
    [ROOK, wCounts[ROOK] - fwR, false],
    [-ROOK, bCounts[ROOK] - fbR, false],
    [KNIGHT, wCounts[KNIGHT], false],
    [-KNIGHT, bCounts[KNIGHT], false],
    [BISHOP, wCounts[BISHOP], false],
    [-BISHOP, bCounts[BISHOP], false],
    [QUEEN, wCounts[QUEEN], false],
    [-QUEEN, bCounts[QUEEN], false],
  );

  const remDigits = [];
  for (let pi = 0; pi < pieceOrder.length; pi++) {
    const [pCode, cnt, z2Half] = pieceOrder[pi];
    if (cnt === 0) continue;
    if (z2Half) {
      // Single White King folded onto queenside files {a,b,c,d}
      const half = empty.filter((sq) => (sq & 7) < 4);
      let idx = -1;
      for (let i = 0; i < half.length; i++) if (squares[half[i]] === KING) { idx = i; break; }
      if (idx < 0) throw new Error("Z2-folded White King not on files a..d");
      const chosenSq = half[idx];
      remDigits.push([BigInt(idx), BigInt(half.length)]);
      empty = empty.filter((sq) => sq !== chosenSq);
    } else {
      const pos = [];
      for (let i = 0; i < empty.length; i++) if (squares[empty[i]] === pCode) pos.push(i);
      if (pos.length !== cnt) throw new Error(`Count mismatch for piece ${pCode}`);
      remDigits.push([rankCombination(pos, empty.length, cnt), combBig(empty.length, cnt)]);
      const posSet = new Set(pos);
      empty = empty.filter((_, i) => !posSet.has(i));
    }
  }

  let placementBits;
  let placeRadix;
  if (!splitZ2) {
    const packed = packMixedRadix(pawnDigits.concat(remDigits));
    placeRadix = packed.radix;
    placementBits = ceilLog2Big(placeRadix);
    bw.writeBitsBig(packed.val, placementBits);
  } else {
    const pPacked = packMixedRadix(pawnDigits);
    const rPacked = packMixedRadix(remDigits);
    const pWidth = ceilLog2Big(pPacked.radix);
    const rWidth = ceilLog2Big(rPacked.radix);
    bw.writeBitsBig(pPacked.val, pWidth);
    bw.writeBitsBig(rPacked.val, rWidth);
    placementBits = pWidth + rWidth;
    placeRadix = pPacked.radix * rPacked.radix;
  }

  // 5. Conditional structural EP (0 bits when no candidate exists!)
  const candEpStruct = structuralEpFiles(squares, turn, false);
  const candEpCap = structuralEpFiles(squares, turn, true);
  const candEp = strictEpCapture ? candEpCap : candEpStruct;
  const epK = candEp.length;
  let epBits = 0;
  if (epK === 0) {
    if (ep !== -1 && !strictEpCapture) {
      throw new Error(`EP square set (${ep}) with no structural double-push candidate`);
    }
  } else {
    let epIdx = 0;
    if (ep !== -1) {
      const epFile = ep & 7;
      const found = candEp.indexOf(epFile);
      if (found >= 0) epIdx = found + 1;
      else if (!strictEpCapture) {
        throw new Error(`EP square file ${FILES[epFile]} not in structural candidates`);
      }
    }
    epBits = bitLengthBig(BigInt(epK)); // ceil(log2(epK + 1))
    bw.writeBitsBig(BigInt(epIdx), epBits);
  }

  const bytes = bw.toBytes();
  const token = bytesToBase64Url(bytes);
  const exactBits = bw.length;
  const fen4Chars = origFen4.length;
  const fen4Bits = fen4Chars * 8;
  const theoBits =
    turnBits +
    (castling === 0 ? 1 : 1 + Math.log2(15)) +
    1 + log2BigApprox(hdrRadix) +
    log2BigApprox(placeRadix) +
    (epK === 0 ? 0 : Math.log2(epK + 1));

  return {
    token,
    bytes,
    fen4: origFen4,
    fen4Chars,
    fen4Bits,
    tokenChars: token.length,
    exactBits,
    theoreticalBits: Number(theoBits.toFixed(2)),
    ratioVsFen4: Number((fen4Bits / exactBits).toFixed(3)),
    turnBits,
    castlingBits,
    stratumHeaderBits,
    placementBits,
    epBits,
    noPromo,
    z2Eligible,
    z2Applied,
    epCandidates: candEpStruct.length,
    epCaptureCandidates: candEpCap.length,
    epCaptureBitsSaved:
      candEpStruct.length === 0
        ? 0
        : bitLengthBig(BigInt(candEpStruct.length)) -
          (candEpCap.length === 0 ? 0 : bitLengthBig(BigInt(candEpCap.length))),
  };
}

/**
 * Encode a FEN string (4-field or 6-field) into a compact URL-safe Base64url token.
 * @param {string} fen
 * @param {{ canonicalMirror?: boolean, strictEpCapture?: boolean }} [options]
 * @returns {string}
 */
export function encodeFENToQuotientURL(fen, options = {}) {
  return encodeInternal(fen, options).token;
}

/**
 * Decode a compact quotient-stratum Base64url token back into canonical 4-field FEN.
 * @param {string} token
 * @param {{ canonicalMirror?: boolean, strictEpCapture?: boolean }} [options]
 * @returns {string}
 */
export function decodeQuotientURLToFEN(token, options = {}) {
  const canonicalMirror = Boolean(options.canonicalMirror);
  const strictEpCapture = Boolean(options.strictEpCapture);
  const bytes = base64UrlToBytes(token);
  const br = new BitReader(bytes);

  // 1. Turn
  const turn = br.readBit();

  // 2. Castling
  const hasCastle = br.readBit();
  const castling = hasCastle === 0 ? 0 : Number(br.readBitsBig(4)) + 1;
  const { fixedMap, fwR, fbR } = castlingFixedSquares(castling);

  // 3. Stratum Header
  const noPromo = br.readBit() === 1;
  const wList = noPromo ? SIDE_NO_PROMO[fwR] : SIDE_ALL[fwR];
  const bList = noPromo ? SIDE_NO_PROMO[fbR] : SIDE_ALL[fbR];
  const wRad = BigInt(wList.length);
  const bRad = BigInt(bList.length);
  const hdrWidth = ceilLog2Big(wRad * bRad);
  const hdrVal = br.readBitsBig(hdrWidth);
  const wIdx = Number(hdrVal / bRad);
  const bIdx = Number(hdrVal % bRad);
  if (wIdx >= wList.length || bIdx >= bList.length) {
    throw new Error("Corrupted material stratum header");
  }
  const [wP, wN, wB, wR, wQ] = wList[wIdx];
  const [bP, bN, bB, bR, bQ] = bList[bIdx];

  // 4. Combinatorial Bases (mirrors encodeInternal layout exactly)
  const bases = [];
  bases.push(combBig(48, wP));
  bases.push(combBig(48 - wP, bP));

  const remEmptyCount = 64 - fixedMap.size - wP - bP;
  const pieceOrder = [];
  const useZ2Fold = canonicalMirror && castling === 0;
  if (!fixedMap.has(SQ_E1)) pieceOrder.push([KING, 1, useZ2Fold]);
  if (!fixedMap.has(SQ_E8)) pieceOrder.push([-KING, 1, false]);
  pieceOrder.push(
    [ROOK, wR - fwR, false],
    [-ROOK, bR - fbR, false],
    [KNIGHT, wN, false],
    [-KNIGHT, bN, false],
    [BISHOP, wB, false],
    [-BISHOP, bB, false],
    [QUEEN, wQ, false],
    [-QUEEN, bQ, false],
  );

  // If canonicalMirror && castling === 0, the half-board count depends on wpPos/bpPos,
  // so we read pawns FIRST, then construct remaining piece bases!
  const squares = new Int8Array(64);
  for (const [sq, p] of fixedMap.entries()) squares[sq] = p;

  if (!useZ2Fold) {
    let tempEmpty = remEmptyCount;
    for (let i = 0; i < pieceOrder.length; i++) {
      const cnt = pieceOrder[i][1];
      if (cnt === 0) continue;
      bases.push(combBig(tempEmpty, cnt));
      tempEmpty -= cnt;
    }
    let placeRadix = 1n;
    for (let i = 0; i < bases.length; i++) placeRadix *= bases[i];
    const placeVal = br.readBitsBig(ceilLog2Big(placeRadix));
    const ranks = unpackMixedRadix(placeVal, bases);

    let rIdx = 0;
    const wpPos = unrankCombination(ranks[rIdx++], 48, wP);
    const wpSet = new Set(wpPos);
    for (const i of wpPos) squares[INTERIOR_SQUARES[i]] = PAWN;

    const remInterior = [];
    for (let i = 0; i < INTERIOR_SQUARES.length; i++) {
      if (!wpSet.has(i)) remInterior.push(INTERIOR_SQUARES[i]);
    }
    const bpPos = unrankCombination(ranks[rIdx++], remInterior.length, bP);
    for (const i of bpPos) squares[remInterior[i]] = -PAWN;

    const occupied = new Set(fixedMap.keys());
    for (const sq of INTERIOR_SQUARES) {
      if (squares[sq] === PAWN || squares[sq] === -PAWN) occupied.add(sq);
    }
    let empty = [];
    for (let sq = 0; sq < 64; sq++) if (!occupied.has(sq)) empty.push(sq);

    for (let pi = 0; pi < pieceOrder.length; pi++) {
      const [pCode, cnt] = pieceOrder[pi];
      if (cnt === 0) continue;
      const pos = unrankCombination(ranks[rIdx++], empty.length, cnt);
      for (const i of pos) squares[empty[i]] = pCode;
      const posSet = new Set(pos);
      empty = empty.filter((_, i) => !posSet.has(i));
    }
  } else {
    // Split read: pawns first (so half-board size is exact without knowing ep ahead of time)
    const pawnRadix = combBig(48, wP) * combBig(48 - wP, bP);
    const pawnVal = br.readBitsBig(ceilLog2Big(pawnRadix));
    const [wpRank, bpRank] = unpackMixedRadix(pawnVal, [combBig(48, wP), combBig(48 - wP, bP)]);
    const wpPos = unrankCombination(wpRank, 48, wP);
    const wpSet = new Set(wpPos);
    for (const i of wpPos) squares[INTERIOR_SQUARES[i]] = PAWN;

    const remInterior = [];
    for (let i = 0; i < INTERIOR_SQUARES.length; i++) {
      if (!wpSet.has(i)) remInterior.push(INTERIOR_SQUARES[i]);
    }
    const bpPos = unrankCombination(bpRank, remInterior.length, bP);
    for (const i of bpPos) squares[remInterior[i]] = -PAWN;

    const occupied = new Set(fixedMap.keys());
    for (const sq of INTERIOR_SQUARES) {
      if (squares[sq] === PAWN || squares[sq] === -PAWN) occupied.add(sq);
    }
    let empty = [];
    for (let sq = 0; sq < 64; sq++) if (!occupied.has(sq)) empty.push(sq);

    const foldHere = !hasPawnOnlyEpCandidate(squares, turn);

    const remBases = [];
    let halfCount = 0;
    for (let sq of empty) if ((sq & 7) < 4) halfCount++;
    let tempEmpty = empty.length;
    for (let i = 0; i < pieceOrder.length; i++) {
      const [pCode, cnt] = pieceOrder[i];
      if (cnt === 0) continue;
      if (foldHere && pCode === KING) {
        remBases.push(BigInt(halfCount));
        tempEmpty -= 1;
      } else {
        remBases.push(combBig(tempEmpty, cnt));
        tempEmpty -= cnt;
      }
    }
    let remRadix = 1n;
    for (const b of remBases) remRadix *= b;
    const remVal = br.readBitsBig(ceilLog2Big(remRadix));
    const remRanks = unpackMixedRadix(remVal, remBases);
    let rIdx = 0;
    for (let pi = 0; pi < pieceOrder.length; pi++) {
      const [pCode, cnt] = pieceOrder[pi];
      if (cnt === 0) continue;
      if (foldHere && pCode === KING) {
        const half = empty.filter((sq) => (sq & 7) < 4);
        const chosenSq = half[Number(remRanks[rIdx++])];
        squares[chosenSq] = KING;
        empty = empty.filter((sq) => sq !== chosenSq);
      } else {
        const pos = unrankCombination(remRanks[rIdx++], empty.length, cnt);
        for (const i of pos) squares[empty[i]] = pCode;
        const posSet = new Set(pos);
        empty = empty.filter((_, i) => !posSet.has(i));
      }
    }
  }

  // 5. Conditional EP
  const candEp = structuralEpFiles(squares, turn, strictEpCapture);
  let ep = -1;
  if (candEp.length > 0) {
    const epIdx = Number(br.readBitsBig(bitLengthBig(BigInt(candEp.length))));
    if (epIdx > candEp.length) throw new Error("Corrupted EP index");
    if (epIdx > 0) {
      const f = candEp[epIdx - 1];
      ep = turn === WHITE ? 40 + f : 16 + f;
    }
  }

  return stateToFEN4({ squares, turn, castling, ep });
}

/**
 * Compute detailed bit/compression statistics for a given FEN.
 */
export function bitStatsForFEN(fen, options = {}) {
  const res = encodeInternal(fen, options);
  return {
    fen4Chars: res.fen4Chars,
    fen4Bits: res.fen4Bits,
    tokenChars: res.tokenChars,
    exactBits: res.exactBits,
    theoreticalBits: res.theoreticalBits,
    ratioVsFen4: res.ratioVsFen4,
    turnBits: res.turnBits,
    castlingBits: res.castlingBits,
    stratumHeaderBits: res.stratumHeaderBits,
    placementBits: res.placementBits,
    epBits: res.epBits,
    noPromo: res.noPromo,
    z2Eligible: res.z2Eligible,
    z2Applied: res.z2Applied,
    epCandidates: res.epCandidates,
    epCaptureCandidates: res.epCaptureCandidates,
    epCaptureBitsSaved: res.epCaptureBitsSaved,
    token: res.token,
    fen4: res.fen4,
  };
}
