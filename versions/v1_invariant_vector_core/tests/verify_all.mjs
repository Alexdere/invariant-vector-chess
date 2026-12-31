import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";

const ROOT = path.resolve(import.meta.dirname, "..");
const FULL_HTML = path.join(ROOT, "dist/invariant_nca_chess.html");
const JS13K_HTML = path.join(ROOT, "dist/js13k_invariant_chess.html");
const JS13K_ZIP = path.join(ROOT, "dist/js13k_invariant_chess.zip");
const CHAMP_JSON = path.join(ROOT, "arena/champion_genome.json");

function extractScriptAndCheck(filePath) {
  const html = fs.readFileSync(filePath, "utf8");
  // Check for upstream Google-Doc LaTeX template literal corruptions
  const badPatterns = [
    /\$G\|0/,
    /\$cols\[/,
    /\$popCount/,
    /rgb\(\$\{R\|0\},\$G\|0/,
    /\$[A-Za-z_]\w*\|0/
  ];
  for (const pat of badPatterns) {
    assert.equal(pat.test(html), false, `Found corrupted template pattern ${pat} in ${filePath}`);
  }
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, `Missing <script> tag in ${filePath}`);
  const code = m[1];
  // Syntax compile check
  new vm.Script(code, { filename: path.basename(filePath) });
  // Execute in clean Node VM context (no document => headless engine mode)
  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    Buffer,
    console,
    Math,
    BigInt,
    BigUint64Array,
    Int8Array,
    Int32Array,
    Uint32Array,
    Float32Array,
    ArrayBuffer,
    Array,
    Object,
    String,
    Number,
    parseInt,
    isNaN,
    isFinite,
    setTimeout,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    performance: { now: () => Number(process.hrtime.bigint()) / 1e6 }
  };
  vm.runInNewContext(code, sandbox, { filename: path.basename(filePath) });
  return mod.exports;
}

console.log("=== 1. Template Hygiene & VM Extraction ===");
const full = extractScriptAndCheck(FULL_HTML);
const tiny = extractScriptAndCheck(JS13K_HTML);
console.log("PASS: Both dist/invariant_nca_chess.html and dist/js13k_invariant_chess.html extracted with zero corruptions & zero syntax errors.");

console.log("\n=== 2. Perft Verification (JS <-> C++20 Move-Gen Parity) ===");
for (const [label, eng] of [["full", full], ["js13k", tiny]]) {
  const s = eng.initState();
  const p1 = eng.perft(s, 1);
  const p2 = eng.perft(s, 2);
  const p3 = eng.perft(s, 3);
  assert.equal(p1, 20, `${label} perft(1)`);
  assert.equal(p2, 400, `${label} perft(2)`);
  assert.equal(p3, 8902, `${label} perft(3)`);
  console.log(`PASS [${label}]: perft(1)=${p1}, perft(2)=${p2}, perft(3)=${p3}`);
}

console.log("\n=== 3. Canonical Z2 Color-Rank Symmetry ===");
const champMeta = JSON.parse(fs.readFileSync(CHAMP_JSON, "utf8"));
const champGenome = full.decodeGenomeB64(full.CHAMPION_B64);
const tinyGenome = tiny.decodeGenomeB64(tiny.CHAMPION_B64);
assert.equal(full.W_COUNT, 684);
assert.equal(full.CHAMPION_B64, champMeta.genome_b64);
assert.equal(tiny.CHAMPION_B64, champMeta.genome_b64);

// Cross-check g_charges, leak, xray against C++20 JSON
const meta = full.unpackGenomeMeta(champGenome);
const names = ["", "P", "N", "B", "R", "Q", "K"];
for (let t = 1; t <= 6; t++) {
  const diff = Math.abs(meta.charges[t] - champMeta.g_charges[names[t]]);
  assert.ok(diff < 0.015, `g_charge mismatch for ${names[t]}: js=${meta.charges[t]} cpp=${champMeta.g_charges[names[t]]}`);
}
assert.ok(Math.abs(meta.leak - champMeta.leak) < 0.015);
assert.ok(Math.abs(meta.xray - champMeta.xray) < 0.015);
console.log(`PASS: Genome meta matches C++20 (leak=${meta.leak.toFixed(4)}, xray=${meta.xray.toFixed(4)})`);

const initPos = full.initState();
const eW = full.runNCACPU(initPos.b, 1, champGenome, 6, true);
const eB = full.runNCACPU(initPos.b, -1, champGenome, 6, true);
const symDiff = Math.abs(eW.trauma - eB.trauma);
assert.ok(symDiff < 1e-5, `Initial Z2 symmetry broken: ${symDiff}`);
console.log(`PASS: Initial position Z2 symmetry |E(+1)-E(-1)| = ${symDiff.toExponential(3)}`);

// Mirrored asymmetric tactical test: White Queen on d5 attacking f7 vs Black Queen on d4 attacking f2
const fenW = "rnbqkbnr/pppp1ppp/8/3Q4/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 1";
const fenB = "rnb1kbnr/pppp1ppp/8/4p3/3q4/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const stW = full.parseFEN(fenW);
const stB = full.parseFEN(fenB);
const tW = full.runNCACPU(stW.b, 1, champGenome, 6, false);
const tB = full.runNCACPU(stB.b, -1, champGenome, 6, false);
const tacSymDiff = Math.abs(tW.trauma - tB.trauma);
assert.ok(tacSymDiff < 1e-5, `Mirrored tactical Z2 symmetry broken: ${tacSymDiff}`);
console.log(`PASS: Mirrored tactical Z2 symmetry |E_W - E_B| = ${tacSymDiff.toExponential(3)}`);

// Full vs JS13K bit-level parity
const tinyInit = tiny.runNCACPU(initPos.b, 1, tinyGenome, 6, false);
assert.ok(Math.abs(eW.trauma - tinyInit.trauma) < 1e-6, `Full vs js13k trauma mismatch`);
console.log(`PASS: Full vs js13k NCA parity |diff| = ${Math.abs(eW.trauma - tinyInit.trauma).toExponential(3)}`);

console.log("\n=== 4. Fixed-Point Coherence Contraction ===");
const tick1 = full.runNCACPU(stW.b, 1, champGenome, 1, false);
const tick6 = full.runNCACPU(stW.b, 1, champGenome, 6, false);
const tick10 = full.runNCACPU(stW.b, 1, champGenome, 10, false);
assert.ok(tick6.cohResidual < tick1.cohResidual, `Expected contraction: tick6=${tick6.cohResidual} vs tick1=${tick1.cohResidual}`);
assert.ok(tick10.cohResidual <= tick6.cohResidual + 1e-5, `Expected stability: tick10=${tick10.cohResidual} vs tick6=${tick6.cohResidual}`);
console.log(`PASS: Contraction verified: resid(t1)=${tick1.cohResidual.toFixed(5)} -> resid(t6)=${tick6.cohResidual.toFixed(5)} -> resid(t10)=${tick10.cohResidual.toFixed(5)} (rho=${tick6.rho.toFixed(4)})`);

console.log("\n=== 5. Automated 30-Ply Match (Champion 2-Ply vs Gen-0 Flat Prior 1-Ply) ===");
const gen0Genome = full.makeFlatPriorGenome();
let matchSt = full.initState();
let totalMoveMs = 0;
let champMoves = 0;
for (let ply = 0; ply < 30; ply++) {
  const mvs = full.legalMoves(matchSt, true);
  if (mvs.length === 0) break;
  const t0 = performance.now();
  let chosen = mvs[0], best = Infinity;
  if (matchSt.turn === 1) {
    // Coherent Champion 2-Ply
    for (const m of mvs) {
      const reps = full.legalMoves(m.nxt, false);
      let worst;
      if (reps.length === 0) {
        worst = full.isSquareAttacked(m.nxt.b, m.nxt.b.indexOf(-6), 1) ? -999 : 0;
      } else {
        worst = -Infinity;
        for (const r of reps) {
          const sc = full.evaluatePositionCPU(r.nxt.b, 1, champGenome, 6);
          assert.ok(Number.isFinite(sc), "Non-finite trauma in Champion 2-Ply");
          if (sc > worst) worst = sc;
        }
      }
      if (worst < best) { best = worst; chosen = m; }
    }
    const dt = performance.now() - t0;
    totalMoveMs += dt;
    champMoves++;
  } else {
    // Gen-0 Flat Prior 1-Ply
    for (const m of mvs) {
      const sc = full.evaluatePositionCPU(m.nxt.b, -1, gen0Genome, 6);
      assert.ok(Number.isFinite(sc), "Non-finite trauma in Gen-0 1-Ply");
      if (sc < best) { best = sc; chosen = m; }
    }
  }
  matchSt = chosen.nxt;
}
const avgChampMs = totalMoveMs / Math.max(1, champMoves);
console.log(`PASS: Completed 30-ply match (${champMoves} Champion 2-Ply moves, avg ${avgChampMs.toFixed(1)} ms/move, FEN="${full.toFEN(matchSt)}")`);
// Note: pure JS 2-ply evaluates ~600-900 boards x 6 ticks; report latency honestly

console.log("\n=== 6. js13k Archive Size Gate ===");
const zipSize = fs.statSync(JS13K_ZIP).size;
assert.ok(zipSize <= 13312, `js13k zip exceeds 13,312 bytes: ${zipSize}`);
console.log(`PASS: dist/js13k_invariant_chess.zip = ${zipSize} bytes (<= 13,312 limit, ${13312 - zipSize} bytes free).`);

console.log("\nALL VERIFICATION CHECKS PASSED.");
