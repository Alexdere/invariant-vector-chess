#!/usr/bin/env node
/**
 * test_eidola_bridge.mjs
 * Regime: [HOST / BRIDGE · EIDOLA INTEROP] + [CORE · 0-TREE] + [CORE + ASSOCIATIVE MEMORY · 0-TREE]
 *
 * Strict end-to-end verification suite for Branch 10 (Eidola Bridge & Bazaar Chips).
 * Exits 0 iff every single assertion passes.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import {
  fromVSpec,
  encodeCVE1,
  hashCVE1,
  computeLeafUnitId,
  computeCoreLeafUnitId,
} from "./cve1_canon.mjs";
import { normalizeFEN4 } from "../03_quotient_url_and_living_audio_lab/quotient_url_codec.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CANON_VECTORS_PATH =
  "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a08416ed-ee9d-417f-88b7-dc89a940b7c1/scratch/eidola_canon.json";

const BAZAAR_PAYLOAD_ID = "eidola-chip-payload";

/** Mirrors head/src/bazaar-recipe.ts:extractBazaarChipFromHtml verbatim. */
function extractBazaarChipFromHtml(html) {
  const s = String(html ?? "");
  if (!s || (!s.includes(BAZAAR_PAYLOAD_ID) && !s.includes("application/vnd.eidola-chip+json"))) {
    return null;
  }
  const m =
    s.match(new RegExp(`<script[^>]*id=["']${BAZAAR_PAYLOAD_ID}["'][^>]*>([\\s\\S]*?)<\\/script>`, "i")) ||
    s.match(/<script[^>]*type=["']application\/vnd\.eidola-chip\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  const raw = m[1].replace(/<\\\//g, "</").trim();
  const pkg = JSON.parse(raw);
  if (pkg && typeof pkg === "object" && pkg["@"] === "eidola-chip/1" && pkg.workspace?.["@"] === "workspace/1") {
    return pkg;
  }
  return null;
}

/** Compile a js/sandbox-1 leaf inside a restricted node:vm context. */
function compileInRestrictedSandbox(src) {
  // Check forbidden identifier tokens (ignoring inside string quotes isn't needed if source is clean)
  for (const tok of ["Buffer", "window", "fetch", "localStorage", "Date", "Math.random", "eval"]) {
    const re = new RegExp(`\\b${tok.replace(".", "\\.")}\\b`);
    assert.equal(re.test(src), false, `Forbidden token '${tok}' found in js/sandbox-1 src`);
  }
  const safeMath = Object.create(Math);
  Object.defineProperty(safeMath, "random", {
    value: () => { throw new Error("Math.random is forbidden in js/sandbox-1"); },
  });
  const ctxObj = {
    Math: safeMath,
    Float32Array,
    Int8Array,
    Int16Array,
    Uint8Array,
    Array,
    Object,
    String,
    Number,
    Boolean,
    BigInt,
    Map,
    Set,
    Error,
    RangeError,
    parseInt,
    parseFloat,
    isFinite,
    isNaN,
    Buffer: undefined,
    window: undefined,
    fetch: undefined,
    localStorage: undefined,
    Date: undefined,
    eval: undefined,
    process: undefined,
    require: undefined,
  };
  const ctx = vm.createContext(ctxObj, { codeGeneration: { strings: false, wasm: false } });
  const factory = vm.runInContext(`(() => { ${src} })`, ctx, { timeout: 2000 });
  return factory();
}

function testCVE1GoldenVectors() {
  if (fs.existsSync(CANON_VECTORS_PATH)) {
    const vecDoc = JSON.parse(fs.readFileSync(CANON_VECTORS_PATH, "utf8"));
    assert.equal(vecDoc["@"], "vectors/canon/1");
    assert.equal(vecDoc.cases.length, 25, "Expected 25 official CVE/1 golden vectors");
    for (const c of vecDoc.cases) {
      const val = fromVSpec(c.value);
      const encHex = encodeCVE1(val).toString("hex");
      const h = hashCVE1(val);
      assert.equal(encHex, c.enc, `CVE/1 enc mismatch on '${c.name}'`);
      assert.equal(h, c.hash, `CVE/1 hash mismatch on '${c.name}'`);
    }
    console.log(`[PASS] CVE/1 golden vectors: ${vecDoc.cases.length}/25 exact enc + SHA-256 parity`);
  } else {
    assert.equal(encodeCVE1(null).toString("hex"), "7a");
    assert.equal(encodeCVE1(false).toString("hex"), "66");
    assert.equal(encodeCVE1(true).toString("hex"), "74");
    assert.equal(encodeCVE1(-0).toString("hex"), "640000000000000000");
    assert.equal(encodeCVE1(Number.NaN).toString("hex"), "647ff8000000000000");
    assert.equal(hashCVE1(-0), hashCVE1(0));
    const m1 = fromVSpec({ m: { z: { b: true }, a: { n: null } } });
    const m2 = { a: null, z: true };
    assert.equal(hashCVE1(m1), hashCVE1(m2));
    console.log("[PASS] Core CVE/1 vectors verified (external scratch eidola_canon.json absent)");
  }
}

function testChess684pRecipe() {
  const fp = path.join(__dirname, "dist/invariant-vector-684p.eidola-recipe.html");
  const html = fs.readFileSync(fp, "utf8");
  const bytes = Buffer.byteLength(html, "utf8");
  const pkg = extractBazaarChipFromHtml(html);
  assert.ok(pkg, "Failed to extract eidola-chip/1 from 684p recipe HTML");
  assert.equal(pkg["@"], "eidola-chip/1");
  assert.equal(pkg.workspace["@"], "workspace/1");

  const unitEntry = pkg.workspace.units[pkg.unitId];
  assert.ok(unitEntry?.leaf, "Missing leaf unit under pkg.unitId");
  const leaf = unitEntry.leaf;
  assert.equal(leaf.cls, "pure");
  assert.equal(leaf.lang, "js/sandbox-1");
  assert.deepEqual(leaf.powers, []);
  assert.equal(
    computeLeafUnitId({ cls: leaf.cls, ports: leaf.ports, powers: leaf.powers, lang: leaf.lang, src: leaf.src }),
    pkg.unitId,
    "Recomputed leaf unitId does not match payload unitId"
  );
  assert.equal(
    computeCoreLeafUnitId({ cls: leaf.cls, ports: leaf.ports, powers: leaf.powers, lang: leaf.lang, src: leaf.src }),
    pkg.seam.coreUnitIdWithGraphNull,
    "Recomputed core leaf unitId (with graph:null) mismatch"
  );

  const fn = compileInRestrictedSandbox(leaf.src);
  const coldT0 = performance.now();
  fn({ fen: pkg.presetValues.fen, ticks: 6 });
  const coldMs = performance.now() - coldT0;
  // Additional warm-ups so V8 TurboFan reaches steady-state inside node:vm
  fn({ fen: pkg.presetValues.fen, ticks: 6 });
  fn({ fen: pkg.presetValues.fen, ticks: 6 });

  const fens = [
    pkg.presetValues.fen,
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
    "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1",
  ];
  let maxMs = 0;
  let maxPerMoveMs = 0;
  let presetMs = 0;
  let lastItems = 0;
  let presetOut = null;
  for (let idx = 0; idx < fens.length; idx++) {
    const t0 = performance.now();
    const out = fn({ fen: fens[idx], ticks: 6 });
    const ms = performance.now() - t0;
    const perMove = ms / Math.max(1, out.legalCount);
    if (ms > maxMs) maxMs = ms;
    if (perMove > maxPerMoveMs) maxPerMoveMs = perMove;
    assert.ok(typeof out.bestMove === "string" && out.bestMove.length >= 4, "Invalid bestMove");
    assert.ok(Number.isFinite(out.trauma) && Number.isFinite(out.rho), "Invalid trauma/rho");
    assert.ok(out.legalCount > 0 && Array.isArray(out.topCandidates), "Invalid legalCount/topCandidates");
    assert.equal(out.fieldScene["@"], "scene/1");
    assert.ok(
      out.fieldScene.items.length <= 155,
      `fieldScene items (${out.fieldScene.items.length}) exceeds 155 cap`
    );
    lastItems = out.fieldScene.items.length;
    if (idx === 0) { presetOut = out; presetMs = ms; }
    assert.ok(perMove < 50, `684p sandbox eval took ${perMove.toFixed(2)} ms/move (>= 50 ms budget)`);
  }
  console.log(
    `[PASS] 684p Bazaar recipe: ${bytes} B | unitId verified | sandbox preset=${presetMs.toFixed(2)} ms ` +
    `(${(presetMs / presetOut.legalCount).toFixed(2)} ms/cand, cold=${coldMs.toFixed(1)} ms, max=${maxMs.toFixed(2)} ms, max/cand=${maxPerMoveMs.toFixed(2)} ms) | ` +
    `best=${presetOut.bestMove} trauma=${presetOut.trauma} rho=${presetOut.rho} | ` +
    `scene items=${presetOut.fieldScene.items.length} (<=155, last=${lastItems})`
  );
}

function testQuotientCodecRecipe() {
  const fp = path.join(__dirname, "dist/quotient-orbit-codec.eidola-recipe.html");
  const html = fs.readFileSync(fp, "utf8");
  const bytes = Buffer.byteLength(html, "utf8");
  const pkg = extractBazaarChipFromHtml(html);
  assert.ok(pkg, "Failed to extract eidola-chip/1 from quotient codec recipe HTML");
  const leaf = pkg.workspace.units[pkg.unitId].leaf;
  assert.equal(
    computeLeafUnitId({ cls: leaf.cls, ports: leaf.ports, powers: leaf.powers, lang: leaf.lang, src: leaf.src }),
    pkg.unitId,
    "Codec unitId mismatch"
  );
  assert.equal(
    computeCoreLeafUnitId({ cls: leaf.cls, ports: leaf.ports, powers: leaf.powers, lang: leaf.lang, src: leaf.src }),
    pkg.seam.coreUnitIdWithGraphNull,
    "Codec core unitId mismatch"
  );

  const fn = compileInRestrictedSandbox(leaf.src);
  const fens = [
    pkg.presetValues.fenOrToken,
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "r3k2r/pppq1ppp/2npbn2/4p3/2B1P3/2NP1N2/PPPQ1PPP/R3K2R w KQkq - 4 7",
    "8/5k2/3p4/1p1Pp2p/pP2Pp1P/P4P1K/8/8 w - - 0 1",
  ];
  let maxMs = 0;
  let presetOut = null;
  for (let idx = 0; idx < fens.length; idx++) {
    const t0 = performance.now();
    const enc = fn({ fenOrToken: fens[idx], canonicalMirror: false });
    const dec = fn({ fenOrToken: enc.token, canonicalMirror: false });
    const ms = (performance.now() - t0) / 2;
    if (ms > maxMs) maxMs = ms;
    assert.equal(dec.decodedFen, normalizeFEN4(fens[idx]), `Lossless round-trip failed for ${fens[idx]}`);
    assert.equal(dec.token, enc.token, "Token round-trip mismatch");
    assert.equal(enc.stratumScene["@"], "scene/1");
    assert.ok(enc.stratumScene.items.length <= 155, "stratumScene items > 155");
    if (idx === 0) presetOut = enc;
  }
  // Test canonicalMirror: true round-trips to a valid orbit representative
  const mir = fn({ fenOrToken: "8/5k2/3p4/1p1Pp2p/pP2Pp1P/P4P1K/8/8 w - - 0 1", canonicalMirror: true });
  const mirDec = fn({ fenOrToken: mir.token, canonicalMirror: true });
  assert.equal(mirDec.token, mir.token, "Mirror orbit token stability failed");

  console.log(
    `[PASS] Quotient codec recipe: ${bytes} B | unitId verified | sandbox avg=${maxMs.toFixed(2)} ms | ` +
    `preset ${presetOut.exactBits}b (${presetOut.compressionRatio}x) | ` +
    `scene items=${presetOut.stratumScene.items.length} (<=155)`
  );
}

function testExplainerBlueprint() {
  const fp = path.join(__dirname, "dist/invariant_coherence_explainer.eidola-explain.json");
  const raw = fs.readFileSync(fp, "utf8");
  const bp = JSON.parse(raw);
  assert.equal(bp["@"], "eidola-explain/1");
  assert.ok(bp.id && bp.title && bp.instanceName);
  assert.ok(Array.isArray(bp.notes) && bp.notes.length >= 2);
  assert.ok(Array.isArray(bp.boxes) && bp.boxes.length >= 5);
  assert.ok(Array.isArray(bp.wires) && bp.wires.length >= 4);

  const imgBox = bp.boxes.find((b) => b.kind === "image");
  assert.ok(imgBox && imgBox.svg.includes("<svg") && imgBox.svg.includes("EIGHT LAWS"), "Missing Eight Laws SVG image box");

  const solverBox = bp.boxes.find((b) => b.key === "solver" && b.kind === "pure");
  const viewBox = bp.boxes.find((b) => b.key === "view" && b.kind === "pure");
  assert.ok(solverBox && viewBox, "Missing solver/view pure boxes");

  const solverFn = compileInRestrictedSandbox(solverBox.src);
  const viewFn = compileInRestrictedSandbox(viewBox.src);
  const solOut = solverFn({ leak: 0.24, ticks: 6, centerK: 2 });
  assert.equal(solOut.seamStates, 20, "(2+3)*2^2 should equal 20");
  assert.equal(solOut.scene["@"], "scene/1");
  assert.ok(solOut.scene.items.length <= 155, `Explainer scene items (${solOut.scene.items.length}) > 155`);
  const viewOut = viewFn({ s: solOut.scene });
  assert.deepEqual(viewOut.out, solOut.scene);

  console.log(
    `[PASS] Visual Explainer JSON: ${Buffer.byteLength(raw, "utf8")} B | ` +
    `${bp.boxes.length} boxes, ${bp.wires.length} wires | solver rho=${solOut.rho} seam=${solOut.seamStates} | ` +
    `scene items=${solOut.scene.items.length} (<=155)`
  );
}

function testBridgeSelfTest() {
  const out = execFileSync(process.execPath, [path.join(__dirname, "invariant_eidola_bridge.mjs"), "--self-test"], {
    encoding: "utf8",
    timeout: 15000,
  }).trim();
  assert.ok(out.includes("BRIDGE SELF-TEST OK"), `Unexpected bridge output: ${out}`);
  console.log(`[PASS] ${out}`);
}

function testIntronBenchmarkResults() {
  const fp = path.join(__dirname, "intron_benchmark_results.json");
  const r = JSON.parse(fs.readFileSync(fp, "utf8"));
  assert.equal(r.regime, "[CORE + ASSOCIATIVE MEMORY · 0-TREE]");
  assert.ok(r.dataset.trapPairs >= 16, "Need >= 16 trap pairs");
  assert.equal(r.config.bloomIsHardGate, false, "Bloom filter must NEVER be a hard gate");
  const a = r.phase2AfterTeaching.testA_exactSeen;
  const b = r.phase2AfterTeaching.testB_nearNeighborPerturbed;
  const c = r.phase2AfterTeaching.testC_nonLocalBlockerControls;
  assert.equal(a.zobristClerkHitPct, 100, "Clerk should hit 100% on exact seen");
  assert.equal(a.hermioneIntronHitPct, 100, "Intron should hit 100% on exact seen");
  assert.ok(b.hermioneIntronHitPct > b.zobristClerkHitPct, "Intron must beat Zobrist on flank perturbations");
  assert.equal(typeof c.hermionePhantomScarPct, "number", "Must report Test C phantom-scar rate explicitly");
  console.log(
    `[PASS] Intron benchmark JSON: ${r.dataset.trapPairs} pairs (${r.memoryFootprint.intronCount} introns, ${r.memoryFootprint.totalIntronKB} KB) | ` +
    `Test A Clerk/Intron=${a.zobristClerkHitPct}%/${a.hermioneIntronHitPct}% | ` +
    `Test B Clerk/Intron=${b.zobristClerkHitPct}%/${b.hermioneIntronHitPct}% | ` +
    `Test C phantomScars=${c.hermionePhantomScarPct}%`
  );
}

testCVE1GoldenVectors();
testChess684pRecipe();
testQuotientCodecRecipe();
testExplainerBlueprint();
testBridgeSelfTest();
testIntronBenchmarkResults();
console.log("\nALL BRANCH 10 VERIFICATION CHECKS PASSED (exit 0).");
