/**
 * notree_core/contracts.mjs
 * Regime: [CORE · 0-TREE]
 *
 * Zero-dependency ESM runtime contract and anti-smuggling firewall for
 * strict No-Tree (0-search) Bounded Coherence evaluators.
 *
 * Design invariant:
 *   runZeroTreeDecision(adapter, operator, state) NEVER passes a `step()`
 *   function or game-tree handle to the operator — only the current state's
 *   immediate 1-step candidate projections `{ actionId, canonicalState,
 *   stencil, ratchet }`. Thus `treePlies === 0` is enforced by construction.
 */

import { hashCVE1 } from "../tools/provenance_kit/cve1_hash.mjs";

export const REGIMES = Object.freeze({
  CORE_0TREE: "[CORE · 0-TREE]",
  CORE_MEM_0TREE: "[CORE + ASSOCIATIVE MEMORY · 0-TREE]",
  HYBRID_NON_0TREE: "[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]",
  AUX_YARDSTICK: "[AUXILIARY YARDSTICK · CLASSICAL / ROLLOUT]",
});

const ALLOWED_NOTREE_REGIMES = new Set([
  REGIMES.CORE_0TREE,
  REGIMES.CORE_MEM_0TREE,
]);

export function assertDomainAdapter(adapter) {
  if (!adapter || typeof adapter !== "object") {
    throw new TypeError("DomainAdapter must be an object.");
  }
  if (typeof adapter.name !== "string" || !adapter.name.trim()) {
    throw new TypeError("DomainAdapter.name must be a non-empty string.");
  }
  for (const fn of ["canonicalize", "buildStencil", "ratchetState", "immediateCandidates"]) {
    if (typeof adapter[fn] !== "function") {
      throw new TypeError(`DomainAdapter '${adapter.name}' is missing required method '${fn}()'.`);
    }
  }
  return adapter;
}

export function assertFieldOperator(operator) {
  if (!operator || typeof operator !== "object") {
    throw new TypeError("FieldOperator must be an object.");
  }
  if (typeof operator.name !== "string" || !operator.name.trim()) {
    throw new TypeError("FieldOperator.name must be a non-empty string.");
  }
  if (!ALLOWED_NOTREE_REGIMES.has(operator.regime)) {
    throw new RangeError(
      `AntiSmugglingFirewall rejected operator '${operator.name}': regime '${operator.regime}' is not a strict 0-Tree regime (allowed: ${[...ALLOWED_NOTREE_REGIMES].join(", ")}). Route hybrids through hybrids/ instead.`
    );
  }
  if (typeof operator.scoreCandidate !== "function") {
    throw new TypeError(`FieldOperator '${operator.name}' is missing required method 'scoreCandidate()'.`);
  }
  return operator;
}

/**
 * Execute a strictly 0-Tree (1-step argmin) decision.
 * Lower trauma score wins. Throws if any candidate contains a callable
 * transition handle (anti-smuggling check) or if contraction rho >= 1.
 */
export function runZeroTreeDecision(adapter, operator, state, opts = {}) {
  assertDomainAdapter(adapter);
  assertFieldOperator(operator);

  const allowNonContractive = Boolean(opts.allowNonContractive);
  const rawCandidates = adapter.immediateCandidates(state);
  if (!Array.isArray(rawCandidates) || rawCandidates.length === 0) {
    throw new Error(`DomainAdapter '${adapter.name}' returned no immediate candidates.`);
  }

  let best = null;
  const evaluations = [];

  for (const raw of rawCandidates) {
    if (raw === null || typeof raw !== "object" || typeof raw.actionId !== "string") {
      throw new TypeError("Each immediate candidate must be { actionId: string, state: any }.");
    }
    if ("step" in raw || "nextStates" in raw || "children" in raw) {
      throw new Error(
        `AntiSmugglingFirewall rejected candidate '${raw.actionId}': candidate object exposes tree/transition handle.`
      );
    }

    // Build frozen projection — zero transition callbacks reach the operator.
    const projection = Object.freeze({
      actionId: raw.actionId,
      canonicalState: adapter.canonicalize(raw.state),
      stencil: adapter.buildStencil(raw.state),
      ratchet: adapter.ratchetState(raw.state),
    });

    const out = operator.scoreCandidate(projection);
    if (!out || typeof out.score !== "number" || !Number.isFinite(out.score)) {
      throw new TypeError(
        `FieldOperator '${operator.name}' returned non-finite score for '${raw.actionId}'.`
      );
    }
    const rho = out.rho ?? null;
    if (rho !== null) {
      if (typeof rho !== "number" || !Number.isFinite(rho) || rho < 0) {
        throw new RangeError(`Invalid contraction factor rho=${rho} from '${operator.name}'.`);
      }
      if (!allowNonContractive && rho >= 1) {
        throw new RangeError(
          `Contraction violation in '${operator.name}' on '${raw.actionId}': rho=${rho} >= 1.`
        );
      }
    }

    const entry = {
      actionId: raw.actionId,
      score: out.score,
      rho,
      diagnostics: out.diagnostics ?? {},
    };
    evaluations.push(entry);

    if (!best || entry.score < best.score) {
      best = entry;
    }
  }

  return {
    actionId: best.actionId,
    score: best.score,
    rho: best.rho,
    regime: operator.regime,
    treePlies: 0,
    candidateCount: evaluations.length,
    diagnostics: best.diagnostics,
    evaluations,
  };
}

/**
 * Create a canonical, hash-locked NoTree-Bench receipt (`notree-bench-receipt/1`).
 */
export function createBenchmarkReceipt({
  track,
  domain,
  operatorName,
  regime,
  treePlies,
  paramBytes,
  runtimeRamBytes = null,
  latencyUs = null,
  priorTier = "zero-prior",
  metrics = {},
  gitCommit = null,
}) {
  if (typeof track !== "string" || typeof domain !== "string" || typeof operatorName !== "string") {
    throw new TypeError("track, domain, and operatorName must be strings.");
  }
  if (ALLOWED_NOTREE_REGIMES.has(regime) && treePlies !== 0) {
    throw new RangeError(`Strict 0-Tree regime '${regime}' cannot record treePlies=${treePlies}.`);
  }
  const body = {
    schema: "notree-bench-receipt/1",
    track,
    domain,
    operatorName,
    regime,
    treePlies,
    paramBytes,
    runtimeRamBytes,
    latencyUs,
    priorTier,
    gitCommit,
    metrics,
  };
  return {
    ...body,
    receipt_cve1_hash: hashCVE1(body),
  };
}
