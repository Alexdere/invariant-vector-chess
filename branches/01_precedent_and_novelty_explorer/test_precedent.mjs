#!/usr/bin/env node
/**
 * test_precedent.mjs
 * Automated verification suite for the Precedent & Novelty Explorer branch.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import {
  CHAMPION_B64,
  DEFAULT_ECO_PATH,
  EcoIndex,
  PgnIndex,
  PolyglotIndex,
  decodePolyglotMove,
  encodePolyglotMove,
  initState,
  parseFEN,
  parseMove,
  perft,
  polyglotHash,
  toEPD,
  toFEN,
} from "./precedent_engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test("Champion genome matches read-only champion_genome.json", () => {
  const refPath = path.resolve(__dirname, "../../versions/v1_invariant_vector_core/arena/champion_genome.json");
  const ref = JSON.parse(fs.readFileSync(refPath, "utf8"));
  assert.equal(CHAMPION_B64.length, 912);
  assert.equal(CHAMPION_B64, ref.genome_b64);
});

test("JS chess core passes Perft(1,2,3) = (20, 400, 8902)", () => {
  const st = initState();
  assert.equal(perft(st, 1), 20);
  assert.equal(perft(st, 2), 400);
  assert.equal(perft(st, 3), 8902);
});

test("data/eco_openings_cc0.json has >= 3000 legal CC0 openings with 0 parse errors", () => {
  const raw = JSON.parse(fs.readFileSync(DEFAULT_ECO_PATH, "utf8"));
  assert.equal(raw.license, "CC0-1.0");
  assert.equal(raw.perft_verified, true);
  assert.equal(raw.parse_errors.length, 0);
  assert.ok(raw.count >= 3000, `Expected >= 3000 openings, got ${raw.count}`);
  const idx = new EcoIndex(raw);
  assert.ok(idx.size >= 3000);
  // Check famous position: Sicilian Defense (1.e4 c5)
  let st = initState();
  st = parseMove(st, "e4").nxt;
  st = parseMove(st, "c5").nxt;
  const hit = idx.lookup(toEPD(st));
  assert.ok(hit, "Expected ECO match for 1.e4 c5");
  assert.equal(hit.eco, "B20");
  assert.ok(hit.name.toLowerCase().includes("sicilian"));
});

test("data/classic_masterpieces.pgn indexes >= 15 games with 0 errors and matches Opera Game", () => {
  const pgnPath = path.join(__dirname, "data", "classic_masterpieces.pgn");
  const idx = PgnIndex.fromFile(pgnPath);
  assert.equal(idx.parseErrors.length, 0, `Unexpected PGN errors: ${JSON.stringify(idx.parseErrors)}`);
  assert.ok(idx.gamesCount >= 15, `Expected >= 15 games, got ${idx.gamesCount}`);
  // Opera Game: 1.e4 e5 2.Nf3 d6 -> expects 3.d4
  let st = initState();
  for (const m of ["e4", "e5", "Nf3", "d6"]) st = parseMove(st, m).nxt;
  const hits = idx.lookup(toEPD(st));
  assert.ok(hits.length >= 2, "Expected Opera Game and Legal's Mate after 1.e4 e5 2.Nf3 d6");
  const opera = hits.find((g) => g.white.includes("Morphy") && g.event.includes("Opera"));
  assert.ok(opera, "Expected Morphy Opera Game match");
  assert.equal(opera.year, "1858");
  assert.equal(opera.nextMove, "d4");
});

test("Polyglot Zobrist hashes match official spec reference vectors (incl. en passant)", () => {
  const vectors = [
    [[], 0x463b96181691fc9cn],
    [["e4"], 0x823c9b50fd114196n],
    [["e4", "d5"], 0x0756b94461c50fb0n],
    [["e4", "d5", "e5"], 0x662fafb965db29d4n],
    [["e4", "d5", "e5", "f5"], 0x22a48b5a8e47ff78n],
  ];
  for (const [mvs, expected] of vectors) {
    let st = initState();
    for (const m of mvs) st = parseMove(st, m).nxt;
    assert.equal(polyglotHash(st), expected, `Hash mismatch after ${mvs.join(" ") || "startpos"}`);
  }
});

test("Polyglot 16-byte big-endian reader decodes normal, promotion, and castling entries", () => {
  const buf = Buffer.alloc(16 * 3);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  // Entry 0: startpos -> e2e4 (weight 500, learn 7)
  const s0 = initState();
  const k0 = polyglotHash(s0);
  const m0 = encodePolyglotMove(52, 36, 0, 0); // e2=52, e4=36
  dv.setBigUint64(0, k0, false);
  dv.setUint16(8, m0, false);
  dv.setUint16(10, 500, false);
  dv.setUint32(12, 7, false);

  // Entry 1: White castling e1g1 stored as e1h1 in Polyglot
  const sCastle = parseFEN("r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1");
  const k1 = polyglotHash(sCastle);
  const m1 = encodePolyglotMove(60, 62, 0, 1); // castleFlag=1 -> e1h1
  dv.setBigUint64(16, k1, false);
  dv.setUint16(24, m1, false);
  dv.setUint16(26, 250, false);
  dv.setUint32(28, 0, false);

  // Entry 2: White promotion a7a8=Q
  const sPromo = parseFEN("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  const k2 = polyglotHash(sPromo);
  const m2 = encodePolyglotMove(8, 0, 5, 0); // a7=8, a8=0, Q=5
  dv.setBigUint64(32, k2, false);
  dv.setUint16(40, m2, false);
  dv.setUint16(42, 999, false);
  dv.setUint32(44, 42, false);

  const book = new PolyglotIndex().loadBuffer(buf);
  assert.equal(book.entryCount, 3);

  const hit0 = book.lookup(s0);
  assert.equal(hit0.entries.length, 1);
  assert.equal(hit0.entries[0].uci, "e2e4");
  assert.equal(hit0.entries[0].weight, 500);
  assert.equal(hit0.entries[0].learn, 7);

  const hit1 = book.lookup(sCastle);
  assert.equal(hit1.entries.length, 1);
  assert.equal(hit1.entries[0].uci, "e1g1");

  const hit2 = book.lookup(sPromo);
  assert.equal(hit2.entries.length, 1);
  assert.equal(hit2.entries[0].uci, "a7a8q");
  assert.equal(hit2.entries[0].learn, 42);

  // Also test raw decode helper directly for black queenside castle e8a8 -> e8c8
  const rawBQ = encodePolyglotMove(4, 2, 0, 2);
  assert.equal(decodePolyglotMove(rawBQ, null), "e8c8");
});

test("data/champion_precedent_study.json has valid structure, cited GM games, and TN detection", () => {
  const studyPath = path.join(__dirname, "data", "champion_precedent_study.json");
  const study = JSON.parse(fs.readFileSync(studyPath, "utf8"));
  assert.equal(study.championB64Length, 912);
  assert.ok(study.scenarios["1ply"].length >= 9);
  assert.ok(study.scenarios["2ply"].length >= 9);

  let totalCited = 0;
  let totalTN = 0;
  for (const mode of ["1ply", "2ply"]) {
    for (const sc of study.scenarios[mode]) {
      totalCited += (sc.citedGames || []).length;
      for (const g of sc.citedGames || []) {
        assert.ok(g.id && g.url.startsWith("https://lichess.org/"));
      }
      if (sc.noveltyPlyFromStart !== null) {
        totalTN++;
        const tnPly = sc.plies.find((p) => p.isNovelty);
        assert.ok(tnPly, `Scenario ${mode}/${sc.id} claims TN but has no ply with isNovelty=true`);
        assert.equal(tnPly.plyFromStart, sc.noveltyPlyFromStart);
        assert.equal(tnPly.moveMasterGames, 0);
        assert.ok(tnPly.noveltyFlag.includes("NOVELTY"));
      }
    }
  }
  assert.ok(totalCited > 0, "Expected non-empty real Master game citations");
  assert.ok(totalTN > 0, "Expected at least one detected Master Theoretical Novelty (TN)");
});

test("precedent_explorer_app.html inline <script> compiles cleanly in node:vm", () => {
  const htmlPath = path.join(__dirname, "precedent_explorer_app.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  const matches = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)];
  assert.ok(matches.length >= 1, "Expected at least one inline <script> block");
  for (let i = 0; i < matches.length; i++) {
    new vm.Script(matches[i][1], { filename: `precedent_explorer_app.html#script${i + 1}` });
  }
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} TESTS PASSED.`);
}
