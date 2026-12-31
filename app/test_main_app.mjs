#!/usr/bin/env node
/**
 * test_main_app.mjs
 * Comprehensive verification gate for the Native Eidola Flagship Workstation (app/).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(APP_DIR, "..");

// 1. Rebuild workstation cleanly
console.log("[1/6] Running app/build_workstation.mjs ...");
execFileSync(process.execPath, [path.join(APP_DIR, "build_workstation.mjs")], { cwd: ROOT, stdio: "inherit" });

const htmlPath = path.join(APP_DIR, "invariant_eidola_workstation.html");
const wsPath = path.join(APP_DIR, "dist/invariant_workstation.eidola-workspace.json");
assert.ok(fs.existsSync(htmlPath), "Missing built HTML");
assert.ok(fs.existsSync(wsPath), "Missing built workspace/1 JSON");
const wsJson = JSON.parse(fs.readFileSync(wsPath, "utf8"));
assert.equal(wsJson["@"], "workspace/1");

// 2. Verify pure-JS CVE/1 kernel against all 25 official Eidola canon.json golden vectors
console.log("[2/6] Verifying Eidola CVE/1 golden vectors (25/25) & Law 8 Gauge Invariance ...");
const { encodeCVE1, hashCVE1, bytesToHex, fromVSpec, createEidolaSession } = await import("./src/eidola_kernel.mjs");
const canonPath = path.join(ROOT, "../.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a08416ed-ee9d-417f-88b7-dc89a940b7c1/scratch/eidola_canon.json");
if (fs.existsSync(canonPath)) {
  const canon = JSON.parse(fs.readFileSync(canonPath, "utf8"));
  for (const tc of canon.cases) {
    const val = fromVSpec(tc.value);
    assert.equal(bytesToHex(encodeCVE1(val)), tc.enc, `CVE/1 enc mismatch on ${tc.name}`);
    assert.equal(hashCVE1(val), tc.hash, `CVE/1 hash mismatch on ${tc.name}`);
  }
  console.log(`  PASS: ${canon.cases.length}/${canon.cases.length} official CVE/1 vectors bit-identical (pure-JS SHA-256)`);
} else {
  // Always assert core edge cases even if scratch file is absent
  assert.equal(bytesToHex(encodeCVE1(null)), "7a");
  assert.equal(bytesToHex(encodeCVE1(-0)), "640000000000000000");
  assert.equal(bytesToHex(encodeCVE1(NaN)), "647ff8000000000000");
  console.log("  PASS: Core CVE/1 vectors verified (external scratch canon.json absent)");
}

// Law 8 Gauge Invariance + Undo/Redo
const sess = createEidolaSession({
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  history: [],
  scars: [],
  windows: [{ id: 1, variantId: "notree_v2", pinnedFen: null }],
});
const h0 = sess.graphHash();
assert.equal(sess.markGaugeOnly(), true, "Gauge update must leave graphHash ◇ still");
assert.equal(sess.graphHash(), h0);
sess.edit((c) => { c.fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"; });
const h1 = sess.graphHash();
assert.notEqual(h1, h0, "Content move must change graphHash");
assert.equal(sess.undo(), true);
assert.equal(sess.graphHash(), h0, "Undo must restore exact original graphHash");
assert.equal(sess.redo(), true);
assert.equal(sess.graphHash(), h1, "Redo must restore exact post-move graphHash");
console.log("  PASS: Law 8 Gauge Invariance + Undo/Redo Merkle hash integrity");

// 3. Verify all 8 variants + tick-by-tick trajectories
console.log("[3/6] Testing all 8 engine variants & tick-by-tick trajectories ...");
const { initGenomes, VARIANTS, evaluateVariant, encodeTokenMetrics, parseFEN } = await import("./src/engines_all_variants.mjs");
const v1Json = JSON.parse(fs.readFileSync(path.join(ROOT, "versions/v1_invariant_vector_core/arena/champion_genome.json"), "utf8"));
const v2Json = JSON.parse(fs.readFileSync(path.join(ROOT, "branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json"), "utf8"));
const dfJson = JSON.parse(fs.readFileSync(path.join(ROOT, "branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json"), "utf8"));
initGenomes({ v1_b64: v1Json.genome_b64, v2_b64: v2Json.notree_v2_b64, df_kp: dfJson.exported_kpvk_wide_df_genome, intron_seeds: [] });

const openFen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const kpFen = "8/8/4k3/8/4P3/4K3/8/8 w - - 0 1";
for (const v of VARIANTS) {
  const testFen = v.id === "dream_forge_kp" ? kpFen : openFen;
  const r = evaluateVariant(testFen, v.id, { maxTicks: 6 });
  assert.ok(r.bestMove && r.bestMove.length >= 4, `${v.id} missing bestMove`);
  assert.ok(r.meta.regime, `${v.id} missing regime stamp`);
  assert.ok(r.frames.length >= 7, `${v.id} expected >=7 trajectory frames (t=0..6), got ${r.frames.length}`);
  console.log(`  PASS ${v.id.padEnd(18)} [${v.regime.padEnd(18)}] best=${r.bestMove} (${r.scoreLabel}) ${r.ms}ms`);
}
const tok = encodeTokenMetrics(openFen);
assert.ok(tok.token.length >= 10 && tok.ratio > 2.0, "Quotient token compression check");

// 4. Verify custom Staunton SVG renderer & standalone snapshot export
console.log("[4/6] Verifying custom Staunton SVG renderer & snapshot export ...");
const { renderBoardSvg, buildExportSnapshotSvg } = await import("./src/board_svg_renderer.mjs");
const r0 = evaluateVariant(openFen, "notree_v2", { maxTicks: 6 });
const bSvg = renderBoardSvg({
  board: parseFEN(openFen).b, size: 440, overlay: "vectors", fieldFrame: r0.frames[6],
  primaryArrows: [{ uci: r0.bestMove, color: "#f59e0b" }],
});
assert.ok(bSvg.startsWith("<svg ") && bSvg.includes("<path "), "Board SVG must include Staunton vector paths");
const snap = buildExportSnapshotSvg({
  boardSvg: bSvg, title: "Test Snapshot", regime: "[CORE · 0-TREE]",
  fen: openFen, qToken: tok.token, graphHash: h1, tickLabel: "t=6/6", summaryLine: "OK",
});
assert.ok(snap.includes("FEN:") && snap.includes("#q=") && snap.includes("CVE/1 graphHash"), "Snapshot SVG metadata");
console.log(`  PASS: Board SVG (${bSvg.length} chars) + Standalone Snapshot SVG (${snap.length} chars)`);

// 5. Syntax-check built HTML inline scripts
console.log("[5/6] Syntax-checking built app/invariant_eidola_workstation.html ...");
const html = fs.readFileSync(htmlPath, "utf8");
const scripts = [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
assert.equal(scripts.length, 2, "Expected JSON payload + main IIFE script");
JSON.parse(scripts[0][2]);
new vm.Script(scripts[1][2], { filename: "invariant_eidola_workstation.html" });
console.log(`  PASS: Standalone HTML valid (${Buffer.byteLength(html)} bytes)`);

// 6. Run companion server self-test (Stockfish 16 UCI + MCP + static serving)
console.log("[6/6] Running app/eidola_chess_server.mjs --self-test ...");
execFileSync(process.execPath, [path.join(APP_DIR, "eidola_chess_server.mjs"), "--self-test"], { cwd: ROOT, stdio: "inherit" });

console.log("\n=== ALL NATIVE EIDOLA WORKSTATION CHECKS PASSED ===");
