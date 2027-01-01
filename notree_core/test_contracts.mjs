import assert from "node:assert/strict";
import {
  REGIMES,
  assertDomainAdapter,
  assertFieldOperator,
  runZeroTreeDecision,
  createBenchmarkReceipt,
} from "./contracts.mjs";

// Tiny toy 1D sealed-corridor adapter (walls at 0 and 4; center = 2)
const toyCorridorAdapter = {
  name: "toy-corridor-1d",
  canonicalize(state) {
    // Mirror-fold Z2 around center 2
    return { distFromWall: Math.min(state.pos, 4 - state.pos), clock: state.clock };
  },
  buildStencil(state) {
    return {
      nodes: 5,
      wallMask: [1, 0, 0, 0, 1],
      pos: state.pos,
    };
  },
  ratchetState(state) {
    return { clock: state.clock };
  },
  immediateCandidates(state) {
    const moves = [];
    if (state.pos > 0) moves.push({ actionId: "left", state: { pos: state.pos - 1, clock: state.clock + 1 } });
    if (state.pos < 4) moves.push({ actionId: "right", state: { pos: state.pos + 1, clock: state.clock + 1 } });
    return moves;
  },
};

// Contractive 0-Tree operator minimizing wall-pressure trauma
const toyFieldOp = {
  name: "toy-contractive-field",
  regime: REGIMES.CORE_0TREE,
  scoreCandidate(proj) {
    // Simple 4-tick contractive relaxation toward interior equilibrium
    const lambda = 0.25;
    let v = 1 / (proj.canonicalState.distFromWall + 0.5);
    let prev = v;
    let d1 = 0;
    let dk = 0;
    for (let t = 0; t < 4; t++) {
      prev = v;
      v = (1 - lambda) * v + lambda * (1 / (proj.canonicalState.distFromWall + 1));
      const d = Math.abs(v - prev);
      if (t === 0) d1 = d;
      dk = d;
    }
    return {
      score: v,
      rho: d1 > 0 ? dk / d1 : 0,
      diagnostics: { distFromWall: proj.canonicalState.distFromWall },
    };
  },
};

// 1. Valid adapter + strict 0-Tree operator selects move away from wall with treePlies === 0
assertDomainAdapter(toyCorridorAdapter);
assertFieldOperator(toyFieldOp);
const dec = runZeroTreeDecision(toyCorridorAdapter, toyFieldOp, { pos: 1, clock: 0 });
assert.equal(dec.actionId, "right", "Should step toward center away from wall at 0");
assert.equal(dec.treePlies, 0);
assert.ok(dec.rho >= 0 && dec.rho < 1, `Expected rho < 1, got ${dec.rho}`);
assert.equal(dec.candidateCount, 2);
console.log(`PASS 0-Tree decision: action=${dec.actionId} score=${dec.score.toFixed(4)} rho=${dec.rho.toFixed(4)} treePlies=0`);

// 2. Anti-smuggling firewall rejects HYBRID_NON_0TREE operator
assert.throws(
  () => assertFieldOperator({ name: "sneaky-hybrid", regime: REGIMES.HYBRID_NON_0TREE, scoreCandidate: () => ({ score: 0 }) }),
  /AntiSmugglingFirewall/,
  "Firewall must reject non-0-Tree regime"
);
console.log("PASS firewall rejects HYBRID_NON_0TREE operator");

// 3. Anti-smuggling firewall rejects missing adapter hook
assert.throws(
  () => assertDomainAdapter({ name: "bad-adapter", canonicalize: () => ({}) }),
  /missing required method/,
  "Must reject incomplete DomainAdapter"
);
console.log("PASS firewall rejects incomplete DomainAdapter");

// 4. Anti-smuggling firewall rejects candidate exposing a transition handle
const leakyAdapter = {
  ...toyCorridorAdapter,
  immediateCandidates: () => [{ actionId: "peek", state: { pos: 2, clock: 1 }, step: () => {} }],
};
assert.throws(
  () => runZeroTreeDecision(leakyAdapter, toyFieldOp, { pos: 1, clock: 0 }),
  /tree\/transition handle/,
  "Firewall must block candidates exposing step()"
);
console.log("PASS firewall blocks candidate exposing step()");

// 5. Contraction check rejects rho >= 1
assert.throws(
  () =>
    runZeroTreeDecision(
      toyCorridorAdapter,
      { name: "divergent", regime: REGIMES.CORE_0TREE, scoreCandidate: () => ({ score: 0.1, rho: 1.25 }) },
      { pos: 1, clock: 0 }
    ),
  /Contraction violation/,
  "Must reject rho >= 1"
);
console.log("PASS contraction check rejects rho >= 1");

// 6. Benchmark receipt produces deterministic CVE/1 hash and rejects non-zero plies on 0-Tree regime
const r1 = createBenchmarkReceipt({
  track: "T1",
  domain: "toy-corridor-1d",
  operatorName: "toy-contractive-field",
  regime: REGIMES.CORE_0TREE,
  treePlies: 0,
  paramBytes: 4,
  metrics: { centerChoiceRate: 1.0 },
});
const r2 = createBenchmarkReceipt({
  track: "T1",
  domain: "toy-corridor-1d",
  operatorName: "toy-contractive-field",
  regime: REGIMES.CORE_0TREE,
  treePlies: 0,
  paramBytes: 4,
  metrics: { centerChoiceRate: 1.0 },
});
assert.equal(r1.receipt_cve1_hash, r2.receipt_cve1_hash);
assert.equal(r1.receipt_cve1_hash.length, 64);
assert.throws(
  () =>
    createBenchmarkReceipt({
      track: "T1",
      domain: "chess",
      operatorName: "liar",
      regime: REGIMES.CORE_0TREE,
      treePlies: 2,
      paramBytes: 684,
    }),
  /cannot record treePlies=2/
);
console.log(`PASS deterministic CVE/1 receipt: ${r1.receipt_cve1_hash.slice(0, 16)}...`);
console.log("PASS: notree_core/test_contracts.mjs ALL CHECKS PASSED");
