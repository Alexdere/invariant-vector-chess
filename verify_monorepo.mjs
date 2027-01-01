import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const ROOT = import.meta.dirname;

function runNodeTest(relPath, args = []) {
  console.log(`\n>>> Running ${relPath}${args.length ? " " + args.join(" ") : ""}`);
  execFileSync(process.execPath, [path.join(ROOT, relPath), ...args], {
    cwd: path.join(ROOT, path.dirname(relPath)),
    stdio: "inherit"
  });
}

function runPythonTest(relPath, args = []) {
  console.log(`\n>>> Running python3 ${relPath}${args.length ? " " + args.join(" ") : ""}`);
  execFileSync("python3", [path.join(ROOT, relPath), ...args], {
    cwd: path.join(ROOT, path.dirname(relPath)),
    stdio: "inherit",
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }
  });
}

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === ".git" || ent.name === "node_modules") continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// 1. Run all executable test suites
runNodeTest("versions/v1_invariant_vector_core/tests/verify_all.mjs");
runNodeTest("branches/01_precedent_and_novelty_explorer/test_precedent.mjs");
runNodeTest("branches/02_uci_and_lichess_bot_bridge/test_uci.mjs");
runNodeTest("branches/03_quotient_url_and_living_audio_lab/test_quotient_url.mjs");
runNodeTest("branches/10_eidola_bridge_and_bazaar_chips/test_eidola_bridge.mjs");
runNodeTest("app/test_main_app.mjs");
runNodeTest("tools/provenance_kit/test_provenance_kit.mjs");
runNodeTest("tools/provenance_kit/test_lifecycle_and_vault.mjs");
runNodeTest("notree_core/test_contracts.mjs");
runNodeTest("notree_core/operators/m1_gated_introns.mjs");
runNodeTest("notree_core/operators/v3_kr_hysteresis.mjs");
runNodeTest("adapters/chess_adapter.mjs");
runNodeTest("tools/provenance_kit/release_and_split.mjs", ["--audit-license", "--repo", ROOT]);
runPythonTest("notree_bench/kaggle_connectx/test_submission.py");

// 2. Validate ALL required JSON artifacts across v1, branches 01-10, app, and exploring_related_math
console.log("\n>>> Checking key JSON artifacts (v1 + branches 01-10 + app + math probes + provenance)");
const requiredJson = [
  "versions/v1_invariant_vector_core/analysis/results_spectral_hodge.json",
  "versions/v1_invariant_vector_core/arena/champion_genome.json",
  "versions/v1_invariant_vector_core/arena/evolution_metrics.json",
  "versions/v1_invariant_vector_core/compression/codec_metrics.json",
  "versions/v1_invariant_vector_core/dist/size_budget.json",
  "branches/01_precedent_and_novelty_explorer/data/eco_openings_cc0.json",
  "branches/01_precedent_and_novelty_explorer/data/champion_precedent_study.json",
  "branches/03_quotient_url_and_living_audio_lab/dist/deluxe_budget.json",
  "branches/04_hodge_laplacian_and_pn_hybrid_lab/tactical_suite_bench.json",
  "branches/05_cross_topology_hex_invariant_lab/hex_metrics.json",
  "branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json",
  "branches/06_temporal_continuity_and_wall_backpressure/blunder_shadow_study.json",
  "branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json",
  "branches/08_downhill_water_wind_shear_control/downhill_metrics.json",
  "branches/09_go_topological_eye_immortality/go_metrics.json",
  "branches/10_eidola_bridge_and_bazaar_chips/intron_benchmark_results.json",
  "branches/10_eidola_bridge_and_bazaar_chips/dist/invariant_coherence_explainer.eidola-explain.json",
  "app/dist/invariant_workstation.eidola-workspace.json",
  "parked_and_pinned_ledger.json",
  ".zenodo.json",
  "PROVENANCE_MANIFEST.json",
  "exploring_related_math/experiments/conjecture_test_results.json",
  "exploring_related_math/experiments/hidden_algebra_results.json",
  "exploring_related_math/experiments/park09_lambda_sweep_results.json",
  "notree_bench/results/notree_bench_v1_receipts.json",
  "docs/inventory/DOCUMENTS_INVENTORY_LEDGER.json",
  "RELEASE_LEDGER.json"
];
for (const rel of requiredJson) {
  const full = path.join(ROOT, rel);
  assert.ok(fs.existsSync(full), `Missing JSON: ${rel}`);
  JSON.parse(fs.readFileSync(full, "utf8"));
  console.log(`PASS JSON: ${rel}`);
}

// 2b. Validate parked_and_pinned_ledger.json schema & livePaths existence
const ppLedger = JSON.parse(fs.readFileSync(path.join(ROOT, "parked_and_pinned_ledger.json"), "utf8"));
assert.equal(ppLedger.pinned.length, 8, `Expected 8 pinned steps, found ${ppLedger.pinned.length}`);
assert.equal(ppLedger.parked.length, 9, `Expected 9 parked walls, found ${ppLedger.parked.length}`);
for (const entry of [...ppLedger.pinned, ...ppLedger.parked]) {
  assert.ok(Array.isArray(entry.livePaths) && entry.livePaths.length > 0, `Missing livePaths on ${entry.id}`);
  for (const lp of entry.livePaths) {
    assert.ok(fs.existsSync(path.join(ROOT, lp)), `Dead livePath in ${entry.id}: ${lp}`);
  }
}
console.log("PASS VAULT: parked_and_pinned_ledger.json (PIN-01..08, PARK-01..09, all livePaths exist)");

// 3. Verify ledger, atlas, vault, license, citation, provenance kit, notree_core, GUIDE_FOR_HUMANS.md, branch 10, and exploring_related_math/ docs exist
const requiredDocs = [
  "LICENSE",
  "COMMERCIAL_LICENSE.md",
  "NOTICE",
  "CONTRIBUTING.md",
  "CITATION.cff",
  ".github/workflows/provenance-release.yml",
  "tools/provenance_kit/README.md",
  "notree_core/README.md",
  "WHERE_WE_ARE.md",
  "llms.txt",
  "docs/PROVENANCE_ORGANIZATION_AND_LLM_PLAYBOOK.md",
  "docs/inventory/DOCUMENTS_INVENTORY.md",
  "notree_bench/kaggle_connectx/submission_0tree.py",
  "PARKED_AND_PINNED.md",
  "GUIDE_FOR_HUMANS.md",
  "REGIME_AND_PROVENANCE_LEDGER.md",
  "app/README.md",
  "branches/10_eidola_bridge_and_bazaar_chips/README.md",
  "exploring_related_math/README.md",
  "exploring_related_math/01_from_intuition_to_formal_conjectures.md",
  "exploring_related_math/02_what_current_math_says_and_open_gaps.md",
  "exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md",
  "exploring_related_math/generalizations/README.md",
  "exploring_related_math/generalizations/01_generalizing_into_other_spaces.md",
  "exploring_related_math/generalizations/02_framework_vs_current_paradigms.md",
  "exploring_related_math/generalizations/03_what_we_borrow_verbatim.md",
  "exploring_related_math/generalizations/04_is_there_true_emergence_and_why.md"
];
for (const d of requiredDocs) {
  assert.ok(fs.existsSync(path.join(ROOT, d)), `Missing doc: ${d}`);
  console.log(`PASS DOC: ${d}`);
}
const licenseText = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8");
assert.ok(licenseText.includes("GNU AFFERO GENERAL PUBLIC LICENSE"), "LICENSE missing GNU AFFERO header");
assert.ok(licenseText.includes("Version 3"), "LICENSE missing Version 3 marker");
const cffText = fs.readFileSync(path.join(ROOT, "CITATION.cff"), "utf8");
assert.ok(cffText.includes("AGPL-3.0-or-later"), "CITATION.cff missing AGPL-3.0-or-later license");
console.log("PASS LICENSE/CFF: AGPL-3.0-or-later header & CFF metadata verified");

// 4. Syntax-check every non-v0 HTML file's inline <script> blocks (index.html is pure redirect markup)
console.log("\n>>> Syntax-checking all v1, branch & flagship app HTML files");
const allFiles = walk(ROOT);
let htmlCount = 0;
for (const f of allFiles) {
  const rel = path.relative(ROOT, f);
  if (!f.endsWith(".html") || rel.startsWith("versions/v0_original_google_doc/") || rel === "index.html") continue;
  const html = fs.readFileSync(f, "utf8");
  const scripts = [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length > 0, `No <script> in ${rel}`);
  for (const m of scripts) {
    const attrs = m[1] || "";
    const body = m[2];
    if (/application\/(?:[\w.-]+\+)?json/i.test(attrs)) {
      JSON.parse(body.replace(/<\\\//g, "</"));
      continue;
    }
    if (/\bexport\s/.test(body) || /\bimport\s/.test(body)) continue;
    new vm.Script(body, { filename: rel });
  }
  console.log(`PASS HTML JS: ${rel}`);
  htmlCount++;
}
assert.ok(htmlCount >= 15, `Expected >=15 HTML labs/builds/recipes/app, found ${htmlCount}`);

// 5. Cleanliness gate: zero ELF binaries, zero __pycache__
console.log("\n>>> Checking repository cleanliness (no ELF binaries, no __pycache__)");
for (const f of allFiles) {
  const rel = path.relative(ROOT, f);
  assert.ok(!rel.includes("__pycache__"), `Found __pycache__ artifact: ${rel}`);
  const st = fs.statSync(f);
  if (st.size >= 4) {
    const fd = fs.openSync(f, "r");
    const hdr = Buffer.alloc(4);
    fs.readSync(fd, hdr, 0, 4, 0);
    fs.closeSync(fd);
    const isElf = hdr[0] === 0x7f && hdr[1] === 0x45 && hdr[2] === 0x4c && hdr[3] === 0x46;
    assert.ok(!isElf, `Found stray ELF binary in repo: ${rel}`);
  }
}
console.log("PASS: No __pycache__ or ELF binaries found anywhere in repository.");
console.log("\n=== FLAGSHIP + 10-BRANCH MONOREPO VERIFICATION COMPLETE: ALL GATES PASSED ===");
