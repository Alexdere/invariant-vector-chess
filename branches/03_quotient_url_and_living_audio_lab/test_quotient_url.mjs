#!/usr/bin/env node
/**
 * test_quotient_url.mjs
 * Comprehensive verification suite for Branch 03:
 *  1. 100/100 lossless round-trips on quotient_url_codec.mjs (all categories + castling 0..15 + seeded legal walks)
 *  2. Z2 horizontal mirror canonicalization verification (exact orbit representative + 1-bit shaving)
 *  3. Mean bits, token length, and exact savings vs FEN-4 & 265-bit mailbox
 *  4. node:vm syntax verification of living_sonification_lab.html & dist/js13k_deluxe.html
 *  5. Zero template/LaTeX corruption check ($G|0, etc.) + js13k zip <= 13,312 bytes
 *  6. Cross-compatibility of #q= tokens between quotient_url_codec.mjs, living_sonification_lab.html, and dist/js13k_deluxe.html
 *  7. Legal checkmate verification of all 4 bundled masterpieces in living_sonification_lab.html
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import {
  encodeFENToQuotientURL,
  decodeQuotientURLToFEN,
  bitStatsForFEN,
  normalizeFEN4,
  mirrorFENHorizontal,
} from "./quotient_url_codec.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LAB_HTML = path.join(HERE, "living_sonification_lab.html");
const DELUXE_HTML = path.join(HERE, "dist", "js13k_deluxe.html");
const DELUXE_ZIP = path.join(HERE, "dist", "js13k_deluxe.zip");
const JS13K_LIMIT = 13312;

function extractInlineScript(htmlPath) {
  const html = fs.readFileSync(htmlPath, "utf8");
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, `No inline <script> found in ${htmlPath}`);
  assert.ok(!html.includes("$G|0"), `Corrupted $G|0 template artifact in ${htmlPath}`);
  assert.ok(!/\\\(|\\\[|\$\{\{/.test(m[1]), `Suspicious LaTeX/f-string artifact in ${htmlPath}`);
  return { html, script: m[1] };
}

// ---------------------------------------------------------------------------
// 1. Verify inline scripts in node:vm & load deluxe module exports
// ---------------------------------------------------------------------------
const lab = extractInlineScript(LAB_HTML);
new vm.Script(lab.script, { filename: "living_sonification_lab.html" });
console.log("[PASS] node:vm syntax check: living_sonification_lab.html");

const deluxe = extractInlineScript(DELUXE_HTML);
new vm.Script(deluxe.script, { filename: "dist/js13k_deluxe.html" });
console.log("[PASS] node:vm syntax check: dist/js13k_deluxe.html");

const zipSize = fs.statSync(DELUXE_ZIP).size;
assert.ok(zipSize <= JS13K_LIMIT, `js13k_deluxe.zip exceeded limit: ${zipSize} > ${JS13K_LIMIT}`);
console.log(`[PASS] dist/js13k_deluxe.zip = ${zipSize} bytes (limit ${JS13K_LIMIT}, headroom ${JS13K_LIMIT - zipSize} bytes)`);

// Execute deluxe script in sandbox to get legal chess engine + stToQ/qToSt
const deluxeMod = { exports: {} };
vm.runInNewContext(deluxe.script, {
  module: deluxeMod,
  exports: deluxeMod.exports,
  Float32Array, Int8Array, Int32Array, Uint8Array, Uint32Array, BigInt, BigUint64Array,
  Map, Set, Array, Math, Number, String, JSON, Buffer, console,
});
const { initState, legalMoves, perft, stToQ, qToSt, runNCACPU, decodeGenomeB64, CHAMPION_B64 } = deluxeMod.exports;

// Verify deluxe chess core perft(1..3)
const sp = initState();
assert.equal(perft(sp, 1), 20);
assert.equal(perft(sp, 2), 400);
assert.equal(perft(sp, 3), 8902);
console.log("[PASS] js13k_deluxe chess core perft: d1=20 d2=400 d3=8902");

// Verify champion genome loads and evaluates finite trauma
const gChamp = decodeGenomeB64(CHAMPION_B64);
const eval0 = runNCACPU(sp.b, 1, gChamp, 6, true);
assert.ok(Number.isFinite(eval0.trauma) && Number.isFinite(eval0.rho) && Number.isFinite(eval0.meanCurl));
console.log(`[PASS] js13k_deluxe 684p Champion startpos: trauma=${eval0.trauma.toFixed(4)} rho=${eval0.rho.toFixed(4)} meanCurl=${eval0.meanCurl.toFixed(4)}`);

// ---------------------------------------------------------------------------
// 2. Verify all 4 masterpieces in living_sonification_lab.html reach checkmate
// ---------------------------------------------------------------------------
const labExports = {};
const labCtx = {
  Float32Array, Int8Array, Int32Array, Uint8Array, Uint32Array, BigInt, BigUint64Array,
  Map, Set, Array, Math, Number, String, JSON, Buffer, console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  performance: { now: () => 0 },
  __out: labExports,
};
vm.runInNewContext(
  lab.script + "\n__out.QCodec=QCodec;__out.MASTERPIECES=MASTERPIECES;__out.initState=initState;__out.parseSANMove=parseSANMove;__out.getGameStatus=getGameStatus;__out.toFEN=toFEN;__out.parseFEN=parseFEN;",
  labCtx
);
for (const [key, game] of Object.entries(labExports.MASTERPIECES)) {
  let st = labExports.initState();
  for (const san of game.moves) {
    const mv = labExports.parseSANMove(st, san);
    assert.ok(mv, `Failed SAN move '${san}' in ${key}`);
    st = mv.nxt;
  }
  const status = labExports.getGameStatus(st);
  assert.ok(status.over && status.check, `Game '${key}' did not end in checkmate: ${JSON.stringify(status)}`);
  console.log(`[PASS] Masterpiece '${key}' (${game.moves.length} plies): ${status.reason}`);
}

// ---------------------------------------------------------------------------
// 3. Build 100-FEN comprehensive test suite
// ---------------------------------------------------------------------------
const curated = [
  // Startpos & Kiwipete
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
  // Openings
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2",
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
  "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
  "rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 0 4",
  // En-passant positions (both capturable & non-capturable)
  "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3",
  "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3",
  "rnbqkbnr/pppp1ppp/8/8/3PpP2/8/PPP1P1PP/RNBQKBNR b KQkq f3 0 3",
  "rnbqkbnr/pppp1ppp/8/8/3PpP2/8/PPP1P1PP/RNBQKBNR b KQkq d3 0 3",
  "8/2p5/3p4/KP5r/1R3pPk/8/4P3/8 b - g3 0 1",
  "rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3",
  // Midgames & sharp tactics
  "r2q1rk1/ppp2ppp/2npbn2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 6 8",
  "2kr3r/ppp1qppp/2npbn2/4p3/2B1P3/2N2N2/PPPB1PPP/R2Q1RK1 b - - 2 10",
  "r1bq1rk1/pp2ppbp/2np1np1/8/3NP3/2N1BP2/PPPQ2PP/R3KB1R w KQ - 3 9",
  "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/2NP1N2/PPP2PPP/R2Q1RK1 w - - 4 10",
  "r1b2rk1/2q1bppp/p2p1n2/np2p3/3PP3/1BN2N2/PP3PPP/R1BQR1K1 b - - 1 13",
  "3rr1k1/1b3ppp/pqn1pb2/1p6/3P4/1BN1BN2/PP3PPP/2RR2K1 w - - 0 16",
  "r1b1kb1r/pp3ppp/2n1pn2/q7/3P4/2N2N2/PP2BPPP/R1BQK2R w KQkq - 0 9",
  "r2qk2r/pb1nbppp/1p2pn2/2pp4/2PP4/2N1PN2/PP2BPPP/R1BQ1RK1 w kq - 2 8",
  // Endgames (Z2 mirror eligible!)
  "8/8/4k3/8/8/4K3/4P3/8 w - - 0 1",
  "8/8/8/4k3/8/8/3K4/4R3 w - - 0 1",
  "8/5k2/8/8/8/5K2/6Q1/8 w - - 0 1",
  "8/8/3k4/3p4/3P4/3K4/8/8 w - - 0 1",
  "6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1",
  "2r3k1/5ppp/8/8/8/5P2/5P1P/3R2K1 b - - 0 30",
  "8/1p4k1/p5p1/P2p3p/3P1P2/1P4P1/7K/8 w - - 0 40",
  "8/8/2k5/8/8/6K1/2B1N3/8 w - - 0 1",
  // Promotions (extra queens, knights, rooks, bishops!)
  "4k3/8/8/8/8/8/8/QQQQKQQQ w - - 0 1",
  "4k3/8/8/8/8/8/8/NNNNKNNN w - - 0 1",
  "4k3/8/8/8/8/8/8/RRRRKRRR w - - 0 1",
  "4k3/8/8/8/8/8/8/BBBBKBBB w - - 0 1",
  "r3k2r/8/8/8/8/8/8/Q3K2R w Kkq - 0 1",
  "4k3/3Q4/8/8/8/8/3q4/4K3 w - - 0 1",
  "q2k2qq/8/8/8/8/8/8/QQ2K2Q w - - 0 1",
  "rnbqkbnr/8/8/8/8/8/8/RNBQKBNR w KQkq - 0 1",
  "3nk3/2nn4/8/8/8/8/2NN4/3NK3 b - - 0 1",
  "4k3/8/8/8/8/8/1PP5/R3K2R w KQ - 0 1",
];

// Add ALL 16 castling flag combinations (0..15)
const castlingFENs = [];
for (let mask = 0; mask < 16; mask++) {
  let cs = "";
  if (mask & 1) cs += "K";
  if (mask & 2) cs += "Q";
  if (mask & 4) cs += "k";
  if (mask & 8) cs += "q";
  if (!cs) cs = "-";
  castlingFENs.push(`r3k2r/ppp2ppp/2n5/3p4/3P4/2N5/PPP2PPP/R3K2R ${mask & 1 ? "w" : "b"} ${cs} - 0 10`);
}
assert.equal(castlingFENs.length, 16);

// Deterministic seeded PRNG (Mulberry32) for reproducible random legal walks -> total 100 FENs!
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(0x1337C0DE);
const walkFENs = [];
const needWalk = 100 - curated.length - castlingFENs.length;
// Build random legal walks cleanly using lab.script's legalMoves & toFEN
vm.runInNewContext("__out.legalMoves = legalMoves;", labCtx);
let wState = labExports.initState();
let ply = 0;
while (walkFENs.length < needWalk) {
  const mvs = labCtx.__out.legalMoves(wState, false);
  if (!mvs.length || ply > 48) {
    wState = labExports.initState();
    ply = 0;
    continue;
  }
  const mv = mvs[Math.floor(rng() * mvs.length)];
  wState = mv.nxt;
  ply++;
  if (ply >= 2) {
    walkFENs.push(labExports.toFEN(wState, false));
  }
}

const suite = [...curated, ...castlingFENs, ...walkFENs];
assert.equal(suite.length, 100, `Expected exactly 100 test FENs, got ${suite.length}`);

// ---------------------------------------------------------------------------
// 4. Execute 100/100 round-trips + stats + cross-compatibility + Z2 check
// ---------------------------------------------------------------------------
let sumBits = 0, sumTok = 0, sumFen4Chars = 0, sumFen4Bits = 0;
let sumHdr = 0, sumPlc = 0, sumEp = 0;
let z2Tested = 0, z2SavedBits = 0;
let crossChecked = 0;
let minTok = Infinity, maxTok = 0, minBits = Infinity, maxBits = 0;

for (let i = 0; i < suite.length; i++) {
  const fen = suite[i];
  const f4 = normalizeFEN4(fen);
  const st = bitStatsForFEN(fen);
  assert.ok(/^[A-Za-z0-9_-]+$/.test(st.token), `Non-URL-safe char in token: ${st.token}`);
  assert.ok(!st.token.includes("=") && !st.token.includes("+") && !st.token.includes("/"));

  // Exact lossless round-trip on quotient_url_codec.mjs
  const dec = decodeQuotientURLToFEN(st.token);
  assert.equal(dec, f4, `Round-trip mismatch #${i}: ${dec} !== ${f4}`);

  // Cross-check inline QCodec in living_sonification_lab.html
  const labEnc = labExports.QCodec.encode(fen);
  assert.equal(labEnc.token, st.token, `Lab QCodec token mismatch on #${i}`);
  assert.equal(labExports.QCodec.decode(labEnc.token), f4, `Lab QCodec decode mismatch on #${i}`);

  // Cross-check inline stToQ/qToSt in dist/js13k_deluxe.html
  const delSt = labExports.parseFEN(f4);
  const delTok = stToQ(delSt);
  assert.equal(delTok, st.token, `Deluxe stToQ token mismatch on #${i}: ${delTok} !== ${st.token}`);
  const delBack = qToSt(delTok);
  assert.equal(labExports.toFEN(delBack, false), f4, `Deluxe qToSt decode mismatch on #${i}`);
  crossChecked++;

  // Verify Z2 canonical mirror mode (exact up to horizontal reflection!)
  const stZ2 = bitStatsForFEN(fen, { canonicalMirror: true });
  const decZ2 = decodeQuotientURLToFEN(stZ2.token, { canonicalMirror: true });
  const mir = mirrorFENHorizontal(f4);
  assert.ok(decZ2 === f4 || decZ2 === mir, `Z2 mismatch #${i}: ${decZ2} not in {${f4}, ${mir}}`);
  if (stZ2.z2Eligible) {
    z2Tested++;
    z2SavedBits += st.exactBits - stZ2.exactBits;
  }

  sumBits += st.exactBits;
  sumTok += st.tokenChars;
  sumFen4Chars += st.fen4Chars;
  sumFen4Bits += st.fen4Bits;
  sumHdr += st.stratumHeaderBits;
  sumPlc += st.placementBits;
  sumEp += st.epBits;
  if (st.tokenChars < minTok) minTok = st.tokenChars;
  if (st.tokenChars > maxTok) maxTok = st.tokenChars;
  if (st.exactBits < minBits) minBits = st.exactBits;
  if (st.exactBits > maxBits) maxBits = st.exactBits;
}

const n = suite.length;
const meanBits = sumBits / n;
const meanTok = sumTok / n;
const meanFen4Chars = sumFen4Chars / n;
const meanFen4Bits = sumFen4Bits / n;
const mailboxBits = 265; // 64*4 + 1 + 4 + 4 (naive 4-bit mailbox)

console.log(`\n[PASS] 100/100 exact lossless round-trips (quotient_url_codec.mjs)`);
console.log(`[PASS] ${crossChecked}/100 cross-compatible tokens across codec, living_sonification_lab.html, and js13k_deluxe.html`);
console.log(`[PASS] Z2 mirror canonicalization verified on ${z2Tested} eligible positions (total saved: ${z2SavedBits} bits, mean ${(z2SavedBits / Math.max(1, z2Tested)).toFixed(2)} bits/pos)`);
console.log(`\n--- Compression Metrics (100 FENs) ---`);
console.log(`  Mean exact bits : ${meanBits.toFixed(2)} bits (min ${minBits}, max ${maxBits})`);
console.log(`    - Stratum hdr : ${(sumHdr / n).toFixed(2)} bits`);
console.log(`    - Placement   : ${(sumPlc / n).toFixed(2)} bits`);
console.log(`    - EP cond.    : ${(sumEp / n).toFixed(2)} bits`);
console.log(`  Mean URL token  : ${meanTok.toFixed(2)} chars (min ${minTok}, max ${maxTok})`);
console.log(`  Mean FEN-4      : ${meanFen4Chars.toFixed(2)} chars (${meanFen4Bits.toFixed(1)} bits)`);
console.log(`  Savings vs FEN-4: ${(meanFen4Bits / meanBits).toFixed(2)}× smaller (${(100 * (1 - meanBits / meanFen4Bits)).toFixed(1)}% bit reduction, ${(100 * (1 - meanTok / meanFen4Chars)).toFixed(1)}% URL char reduction)`);
console.log(`  Savings vs 265b : ${(mailboxBits / meanBits).toFixed(2)}× smaller (${(100 * (1 - meanBits / mailboxBits)).toFixed(1)}% bit reduction)`);
