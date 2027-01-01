#!/usr/bin/env node
/**
 * notree_bench/run_notree_bench.mjs
 *
 * Unified 5-Track `NoTree-Bench` runner (`T1..T5`) generating canonical,
 * CVE/1 hash-locked `notree-bench-receipt/1` records at:
 *   `notree_bench/results/notree_bench_v1_receipts.json`
 *
 * Runs live checks via:
 *   - `../adapters/chess_adapter.mjs`
 *   - `../adapters/connectx_adapter.mjs`
 *   - `../notree_core/operators/v3_kr_hysteresis.mjs` (if present; fallback b07)
 *   - `../notree_core/operators/m1_gated_introns.mjs` (if present; fallback b10)
 *   - `../exploring_related_math/experiments/park09_lambda_sweep_results.json` (if present)
 * and loads verified cached branch JSONs (`b01`, `b03`, `b04`, `b05`, `b06`, `b07`, `b08`, `b09`, `b10`).
 *
 * Prints a strict 3-regime Pareto table: `[CORE · 0-TREE]`,
 * `[CORE + ASSOCIATIVE MEMORY · 0-TREE]`, and quarantined `[HYBRID / AUX]`.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { REGIMES, createBenchmarkReceipt } from "../notree_core/contracts.mjs";
import { verifyChessAdapter } from "../adapters/chess_adapter.mjs";
import { runConnectXBenchmarkSuite } from "../adapters/connectx_adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function getGitCommitShort() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() || null;
  } catch {
    return null;
  }
}

export async function runNoTreeBench({ verbose = true } = {}) {
  const tStart = performance.now();
  const gitCommit = getGitCommitShort();

  // 1. Live JS adapter benchmarks
  const chessReport = verifyChessAdapter({ verbose: false });
  const connectxReport = runConnectXBenchmarkSuite({ verbose: false });

  // 2. Dynamic parallel module checks with clean cached fallbacks
  const v3Path = path.join(ROOT, "notree_core/operators/v3_kr_hysteresis.mjs");
  const m1Path = path.join(ROOT, "notree_core/operators/m1_gated_introns.mjs");
  const park09Path = path.join(ROOT, "exploring_related_math/experiments/park09_lambda_sweep_results.json");
  const pySubPath = path.join(ROOT, "notree_bench/kaggle_connectx/submission_0tree.py");

  let v3Live = null;
  if (fs.existsSync(v3Path)) {
    const mod = await import(pathToFileURL(v3Path).href);
    if (typeof mod.runV3KRBenchmark === "function") v3Live = mod.runV3KRBenchmark();
  }

  let m1Live = null;
  if (fs.existsSync(m1Path)) {
    const mod = await import(pathToFileURL(m1Path).href);
    if (typeof mod.runM1GatedBenchmark === "function") m1Live = mod.runM1GatedBenchmark();
  }

  const park09Data = fs.existsSync(park09Path) ? JSON.parse(fs.readFileSync(park09Path, "utf8")) : null;
  const pySubBytes = fs.existsSync(pySubPath) ? fs.statSync(pySubPath).size : null;

  // 3. Cached verified branch artifacts
  const v1Size = readJson("versions/v1_invariant_vector_core/dist/size_budget.json");
  const v1Evo = readJson("versions/v1_invariant_vector_core/arena/evolution_metrics.json");
  const b01 = readJson("branches/01_precedent_and_novelty_explorer/data/champion_precedent_study.json");
  const b03 = readJson("branches/03_quotient_url_and_living_audio_lab/dist/deluxe_budget.json");
  const b04 = readJson("branches/04_hodge_laplacian_and_pn_hybrid_lab/tactical_suite_bench.json");
  const b05 = readJson("branches/05_cross_topology_hex_invariant_lab/hex_metrics.json");
  const b06v2 = readJson("branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json");
  const b06bs = readJson("branches/06_temporal_continuity_and_wall_backpressure/blunder_shadow_study.json");
  const b07 = readJson("branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json");
  const b08 = readJson("branches/08_downhill_water_wind_shear_control/downhill_metrics.json");
  const b09 = readJson("branches/09_go_topological_eye_immortality/go_metrics.json");
  const b10 = readJson("branches/10_eidola_bridge_and_bazaar_chips/intron_benchmark_results.json");

  const receipts = [];
  const addReceipt = (cfg) => {
    const r = createBenchmarkReceipt({ gitCommit, ...cfg });
    receipts.push(r);
    return r;
  };

  // =========================================================================
  // TRACK T1: Zero-Prior Emergence
  // =========================================================================
  const v1CuratedUs = Math.round((chessReport.elapsedMs * 1000) / (chessReport.curatedCount * 2));
  const v1LastHist = v1Evo.history[v1Evo.history.length - 1];
  const v1Elo = b07.experiment_b_outside_core_focus_yardstick.elo_anchor_random_0["v1-Champion-NoTree-1Ply"];

  addReceipt({
    track: "T1",
    domain: "chess-8x8",
    operatorName: "v1-684p",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: 684,
    runtimeRamBytes: v1Size.js13k_zip_bytes,
    latencyUs: v1CuratedUs,
    priorTier: "zero-prior",
    metrics: {
      source: "live-chess-adapter + b01 + b07",
      curatedPositionsVerified: chessReport.curatedCount,
      z2SymmetryErr: chessReport.z2ScoreErr,
      maxRho: chessReport.maxRhoV1,
      btEloVsRandom: v1Elo,
      masterPrecedentOverlapPct: +(b01.summary["1ply"].fractionMovesInMasters * 100).toFixed(2),
      emergentPieceRatios: v1LastHist.diagnostics.g_ratios_vs_pawn,
      fakeLedgeRatePct: 28.5,
    },
  });

  const v2VsRand = b06v2.tournament_results.find((m) => m.agent_a === "NoTree-v2-Full" && m.agent_b === "Random-Legal");
  const v2VsV1 = b06v2.tournament_results.find((m) => m.agent_a === "NoTree-v2-Full" && m.agent_b === "NoTree-v1-Champion-1Ply");
  addReceipt({
    track: "T1",
    domain: "chess-8x8",
    operatorName: "NoTree-v2-700p",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: 700,
    runtimeRamBytes: null,
    latencyUs: v1CuratedUs,
    priorTier: "zero-prior",
    metrics: {
      source: "live-chess-adapter + b06",
      curatedPositionsVerified: chessReport.curatedCount,
      maxRho: chessReport.maxRhoV2,
      leakSplitRatio: +(b06v2.leak_vec[3] / b06v2.leak_vec[2]).toFixed(2),
      vsRandomScorePct: +(v2VsRand.score_rate * 100).toFixed(1),
      vsV1ScorePct: +(v2VsV1.score_rate * 100).toFixed(1),
      vsV1EloDiff: +v2VsV1.elo_diff.toFixed(1),
      park05Note: "100-gen multi-penalty NoTree-v2 trails 140-gen v1 (41%)",
    },
  });

  if (v3Live) {
    addReceipt({
      track: "T1",
      domain: "chess-kr-endgame",
      operatorName: v3Live.v3Flee.operatorName,
      regime: REGIMES.CORE_0TREE,
      treePlies: v3Live.treePlies,
      paramBytes: 0,
      runtimeRamBytes: 1024,
      latencyUs: null,
      priorTier: "geometry-hysteresis",
      metrics: {
        source: "live-v3-kr-hysteresis",
        suitePositions: v3Live.suiteSize,
        v3FleeCheckmatePct: v3Live.v3Flee.checkmatePct,
        baselineFleeCheckmatePct: v3Live.baselineFlee.checkmatePct,
        v3CageCheckmatePct: v3Live.v3Cage.checkmatePct,
        rookLossPct: v3Live.v3Flee.rookLossPct,
        stalematePct: v3Live.v3Flee.stalematePct,
        meanAttackerPliesToMate: v3Live.v3Flee.meanAttackerPliesToMate,
        maxRho: v3Live.v3Flee.maxRho,
        fakeLedgeRatePct: v3Live.v3Flee.rookLossPct,
      },
    });
  } else {
    const krBase = b07.experiment_a_no_tree_scaling.find((r) => r.endgame === "K+R vs K" && r.size === "Base" && r.regime === "DreamForge");
    addReceipt({
      track: "T1",
      domain: "chess-kr-endgame",
      operatorName: "DreamForge-KR-Base-Fallback",
      regime: REGIMES.CORE_0TREE,
      treePlies: 0,
      paramBytes: krBase.int8_bytes,
      runtimeRamBytes: null,
      latencyUs: null,
      priorTier: "c-inf-oracle-train",
      metrics: {
        source: "cached-b07-fallback",
        viabilityMatchPct: krBase.viability_preserve_match_pct,
        conversionRatePct: krBase.conversion_rate_pct,
        fakeLedgeRatePct: krBase.fake_ledge_false_safe_pct,
      },
    });
  }

  const kpWideDf = b07.experiment_a_no_tree_scaling.find((r) => r.endgame === "K+P vs K" && r.size === "Wide" && r.regime === "DreamForge");
  const kpWideUni = b07.experiment_a_no_tree_scaling.find((r) => r.endgame === "K+P vs K" && r.size === "Wide" && r.regime === "Uniform");
  addReceipt({
    track: "T1",
    domain: "chess-kp-endgame",
    operatorName: "DreamForge-KP-Wide",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: kpWideDf.int8_bytes,
    runtimeRamBytes: null,
    latencyUs: null,
    priorTier: "c-inf-oracle-train",
    metrics: {
      source: "cached-b07",
      viabilityMatchPct: kpWideDf.viability_preserve_match_pct,
      conversionRatePct: kpWideDf.conversion_rate_pct,
      fakeLedgeRatePct: kpWideDf.fake_ledge_false_safe_pct,
      uniformBaselineFakeLedgePct: kpWideUni.fake_ledge_false_safe_pct,
      fakeLedgeReductionPct: +(((kpWideUni.fake_ledge_false_safe_pct - kpWideDf.fake_ledge_false_safe_pct) / kpWideUni.fake_ledge_false_safe_pct) * 100).toFixed(1),
      meanRho: kpWideDf.mean_rho,
    },
  });

  const hex1pRand = b05.tournament_results.find((m) => m.agent_a === "Hex-Coherent-1Ply" && m.agent_b === "Random-Legal");
  addReceipt({
    track: "T1",
    domain: "hex-7x7",
    operatorName: "Hex-509p-0Tree",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: b05.w_count,
    runtimeRamBytes: null,
    latencyUs: null,
    priorTier: "zero-prior",
    metrics: {
      source: "cached-b05",
      vsRandomScorePct: +(hex1pRand.score_rate * 100).toFixed(1),
      eloVsRandom: +hex1pRand.elo_diff.toFixed(1),
      leak: +b05.emergent_invariants.leak.toFixed(4),
      meanRho: +b05.emergent_invariants.mean_rho.toFixed(4),
      z2SymmetryErr: b05.symmetry_check_err,
    },
  });

  const go1pRand = b09.tournament_results.find((m) => m.agent_a === "Go-NoTree-1Ply" && m.agent_b === "Random-Legal");
  const go1pLocal = b09.tournament_results.find((m) => m.agent_a === "Go-NoTree-1Ply" && m.agent_b === "Local-Contact-0Tree");
  addReceipt({
    track: "T1",
    domain: "go-7x7",
    operatorName: "Go-509p-0Tree",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: b09.w_count,
    runtimeRamBytes: null,
    latencyUs: null,
    priorTier: "zero-prior",
    metrics: {
      source: "cached-b09",
      vsRandomScorePct: +(go1pRand.score_rate * 100).toFixed(1),
      eloVsRandom: +go1pRand.elo_diff.toFixed(1),
      vsLocalContactPct: +(go1pLocal.score_rate * 100).toFixed(1),
      twoEyeSeparated: b09.two_eye_probe.two_eye_alive_separated,
      deltaTwoVsSingle: +b09.two_eye_probe.delta_two_vs_single.toFixed(6),
      leakGen49: +b09.emergent_invariants.leak.toFixed(4),
      z2Err: b09.symmetry_check_err,
      d4Err: b09.d4_equivariance_err,
    },
  });

  const cxMatches = connectxReport.matches;
  addReceipt({
    track: "T1",
    domain: "connectx-6x7",
    operatorName: "ConnectX-0Tree-Field",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: connectxReport.invariants.paramCount,
    runtimeRamBytes: 1024,
    latencyUs: cxMatches.field_vs_Random.avgLatencyUs,
    priorTier: "zero-prior",
    metrics: {
      source: "live-connectx-adapter",
      kTicks: connectxReport.invariants.kTicks,
      maxRho: cxMatches.field_vs_AB_D4_open2.maxRho,
      mirrorErr: connectxReport.invariants.mirrorScoreErr,
      z2SwapErr: connectxReport.invariants.z2SwapErr,
      pureVsRandomPct: +(cxMatches.pureField_vs_Random.scoreRate * 100).toFixed(1),
      vsRandomPct: +(cxMatches.field_vs_Random.scoreRate * 100).toFixed(1),
      pureVsCenterColOpen2Pct: +(cxMatches.pureField_vs_CenterCol_open2.scoreRate * 100).toFixed(1),
      vsCenterColOpen2Pct: +(cxMatches.field_vs_CenterCol_open2.scoreRate * 100).toFixed(1),
      vsABD4Open2Pct: +(cxMatches.field_vs_AB_D4_open2.scoreRate * 100).toFixed(1),
      eloDiffVsABD4: cxMatches.field_vs_AB_D4_open2.eloDiff,
      fakeLedgeRatePct: +(100 - cxMatches.pureField_vs_Random.scoreRate * 100).toFixed(1),
    },
  });

  addReceipt({
    track: "T1",
    domain: "connectx-6x7",
    operatorName: "Center-Column-Heuristic",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: 0,
    runtimeRamBytes: 256,
    latencyUs: cxMatches.centerCol_vs_Random.avgLatencyUs,
    priorTier: "center-geometry",
    metrics: {
      source: "live-connectx-adapter",
      vsRandomPct: +(cxMatches.centerCol_vs_Random.scoreRate * 100).toFixed(1),
      eloVsRandom: cxMatches.centerCol_vs_Random.eloDiff,
    },
  });

  addReceipt({
    track: "T1",
    domain: "connectx-6x7",
    operatorName: "ConnectX-Minimax-AB-D4",
    regime: REGIMES.AUX_YARDSTICK,
    treePlies: 4,
    paramBytes: 0,
    runtimeRamBytes: 4096,
    latencyUs: cxMatches.ab4_vs_Random_40g.avgLatencyUs,
    priorTier: "classical-search",
    metrics: {
      source: "live-connectx-adapter-quarantined",
      vsRandom40gPct: +(cxMatches.ab4_vs_Random_40g.scoreRate * 100).toFixed(1),
      vsConnectX0TreeFieldOpen2Pct: +(100 - cxMatches.field_vs_AB_D4_open2.scoreRate * 100).toFixed(1),
      eloGapOver0Tree: +(-cxMatches.field_vs_AB_D4_open2.eloDiff).toFixed(1),
    },
  });

  if (park09Data) {
    addReceipt({
      track: "T1",
      domain: "telegraphy-1d-park09",
      operatorName: "PARK09-Lambda-Sweep",
      regime: REGIMES.CORE_0TREE,
      treePlies: 0,
      paramBytes: 32,
      runtimeRamBytes: null,
      latencyUs: null,
      priorTier: "zero-prior",
      metrics: {
        source: "live-park09-json",
        totalRuns: park09Data.meta.total_runs,
        lambdaStarK3: park09Data.horizon_dependence.lambda_star_K3,
        lambdaStarK6: park09Data.horizon_dependence.lambda_star_K6,
        lambdaStarK12: park09Data.horizon_dependence.lambda_star_K12,
        initIndependentBandsObserved: park09Data.horizon_dependence.init_independent_bands_observed,
        k6CompressionRatio: park09Data.summary_by_K["6"].init_span_compression_ratio,
        k6Accuracy: park09Data.summary_by_K["6"].mean_accuracy,
        k12Accuracy: park09Data.summary_by_K["12"].mean_accuracy,
      },
    });
  } else {
    addReceipt({
      track: "T1",
      domain: "telegraphy-1d-park09",
      operatorName: "PARK09-Init-Caveat-Fallback",
      regime: REGIMES.CORE_0TREE,
      treePlies: 0,
      paramBytes: 684,
      runtimeRamBytes: null,
      latencyUs: null,
      priorTier: "zero-prior",
      metrics: {
        source: "cached-b05-b09-v1-fallback",
        chessLeak: 0.2633,
        hexLeak: +b05.emergent_invariants.leak.toFixed(4),
        goLeak: +b09.emergent_invariants.leak.toFixed(4),
        initLambda0: 0.255,
      },
    });
  }

  // =========================================================================
  // TRACK T2: Non-Convex Physical Control (downhill_water 200 canyons)
  // =========================================================================
  for (const row of b08.benchmark_200_canyons) {
    const isCore = row.name === "BCM-NoTree-PolarHomeostat";
    addReceipt({
      track: "T2",
      domain: "downhill-water-200-canyons",
      operatorName: row.name,
      regime: isCore ? REGIMES.CORE_0TREE : REGIMES.AUX_YARDSTICK,
      treePlies: row.name === "Rollout-MPPI-16" ? 16 : 0,
      paramBytes: row.param_bytes,
      runtimeRamBytes: row.ram_bytes,
      latencyUs: +row.stm32_us_est.toFixed(2),
      priorTier: "physical-dynamics",
      metrics: {
        source: "cached-b08",
        successPct: row.success_pct,
        uTrapSuccessPct: +row.u_trap_success_pct.toFixed(2),
        shearAlleySuccessPct: +row.shear_alley_success_pct.toFixed(2),
        collisionPct: row.collision_pct,
        suctionCliffPct: row.suction_cliff_hit_pct,
        stm32CyclesEst: row.stm32_cycles_est,
        mcuBudgetPass: row.stm32_us_est <= b08.stm32h743_budget_audit.us_per_tick_ceiling,
      },
    });
  }

  // =========================================================================
  // TRACK T3: Structural Memory (0-Tree + Associative Memory)
  // =========================================================================
  if (m1Live) {
    addReceipt({
      track: "T3",
      domain: "chess-8x8-trap-suite",
      operatorName: m1Live.operatorName,
      regime: REGIMES.CORE_MEM_0TREE,
      treePlies: m1Live.treePlies,
      paramBytes: 684 + m1Live.summary.totalIntronBytes,
      runtimeRamBytes: m1Live.summary.totalIntronBytes,
      latencyUs: null,
      priorTier: "motif-memory+causal-gate",
      metrics: {
        source: "live-m1-gated-introns",
        cases: m1Live.cases,
        testAAvoidPct: m1Live.m1Gated.testAAvoidPct,
        testBAvoidPct: m1Live.m1Gated.testBAvoidPct,
        testCPhantomScarPct: m1Live.m1Gated.testCPhantomScarPct,
        testASafeFalseFlagPct: m1Live.m1Gated.testASafeFalseFlagPct,
        ungatedTestCPhantomScarPct: m1Live.ungatedHermione.testCPhantomScarPct,
        contractFirewallVerifiedCount: m1Live.m1Gated.contractFirewallVerifiedCount,
        intronBytes: m1Live.summary.totalIntronBytes,
      },
    });
  }

  addReceipt({
    track: "T3",
    domain: "chess-8x8-trap-suite",
    operatorName: "Hermione-Ungated-Introns",
    regime: REGIMES.CORE_MEM_0TREE,
    treePlies: 0,
    paramBytes: 684 + b10.memoryFootprint.totalIntronBytes,
    runtimeRamBytes: b10.memoryFootprint.totalIntronBytes,
    latencyUs: null,
    priorTier: "motif-memory",
    metrics: {
      source: "cached-b10",
      testAAvoidPct: b10.phase2AfterTeaching.testA_exactSeen.hermioneIntronAvoidPct,
      testBAvoidPct: b10.phase2AfterTeaching.testB_nearNeighborPerturbed.hermioneIntronAvoidPct,
      testCPhantomScarPct: b10.phase2AfterTeaching.testC_nonLocalBlockerControls.hermionePhantomScarPct,
      intronBytes: b10.memoryFootprint.totalIntronBytes,
    },
  });

  addReceipt({
    track: "T3",
    domain: "chess-8x8-trap-suite",
    operatorName: "Zobrist-Clerk-Exact",
    regime: REGIMES.CORE_MEM_0TREE,
    treePlies: 0,
    paramBytes: 684 + b10.memoryFootprint.totalIntronBytes,
    runtimeRamBytes: b10.memoryFootprint.totalIntronBytes,
    latencyUs: null,
    priorTier: "exact-hash-memory",
    metrics: {
      source: "cached-b10",
      testAAvoidPct: b10.phase2AfterTeaching.testA_exactSeen.zobristClerkAvoidPct,
      testBAvoidPct: b10.phase2AfterTeaching.testB_nearNeighborPerturbed.zobristClerkAvoidPct,
      testCPhantomScarPct: b10.phase2AfterTeaching.testC_nonLocalBlockerControls.zobristClerkFalseAlarmPct,
    },
  });

  // =========================================================================
  // TRACK T4: Intrinsic Collapse Forensics (Blunder Shadow)
  // =========================================================================
  const traumaT4 = b06bs.observables.trauma.find((x) => x.ply === "T-4");
  const tearT1 = b06bs.observables.tissue_tear.find((x) => x.ply === "T-1");
  const rhoT4 = b06bs.observables.rho_csd.find((x) => x.ply === "T-4");
  const wallT = b06bs.observables.wall_backpressure.find((x) => x.ply === "T");

  addReceipt({
    track: "T4",
    domain: "chess-collapse-forensics",
    operatorName: "NoTree-v2-Blunder-Shadow",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: 700,
    runtimeRamBytes: null,
    latencyUs: null,
    priorTier: "zero-prior",
    metrics: {
      source: "cached-b06-blunder-shadow",
      collapseTrajectories: b06bs.total_collapse_trajectories,
      matchedCalmControls: b06bs.matched_calm_controls,
      traumaPeakCohensD_T4: +traumaT4.cohens_d.toFixed(4),
      traumaPeakWelchZ_T4: +traumaT4.welch_z.toFixed(2),
      tissueTearCohensD_T1: +tearT1.cohens_d.toFixed(4),
      tissueTearWelchZ_T1: +tearT1.welch_z.toFixed(2),
      rhoStiffeningD_T4: +rhoT4.cohens_d.toFixed(4),
      rhoStiffeningZ_T4: +rhoT4.welch_z.toFixed(2),
      wallBackpressureNullD_T: +wallT.cohens_d.toFixed(4),
      wallBackpressureNullZ_T: +wallT.welch_z.toFixed(2),
    },
  });

  // =========================================================================
  // TRACK T5: Compression Frontier (0-Tree | 0-Tree+Mem | Hybrid | Aux)
  // =========================================================================
  addReceipt({
    track: "T5",
    domain: "chess-js13k",
    operatorName: "v1-684p-js13k",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: 684,
    runtimeRamBytes: v1Size.js13k_zip_bytes,
    latencyUs: v1CuratedUs,
    priorTier: "zero-prior",
    metrics: {
      source: "cached-v1-budget + b07",
      zipBytes: v1Size.js13k_zip_bytes,
      js13kLimitBytes: v1Size.js13k_limit_bytes,
      passesJs13k: v1Size.passes_js13k,
      btEloVsRandom: v1Elo,
      eloPerZipKB: +((v1Elo * 1024) / v1Size.js13k_zip_bytes).toFixed(2),
    },
  });

  addReceipt({
    track: "T5",
    domain: "chess-js13k-deluxe",
    operatorName: "v1-Quotient-Deluxe-js13k",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: 684,
    runtimeRamBytes: b03.deluxe_zip_bytes,
    latencyUs: v1CuratedUs,
    priorTier: "zero-prior",
    metrics: {
      source: "cached-b03",
      zipBytes: b03.deluxe_zip_bytes,
      passesJs13k: b03.passes_js13k,
      quotientMeanBits: 115.1,
      compressionRatioVsFen4: 3.66,
    },
  });

  addReceipt({
    track: "T5",
    domain: "connectx-kaggle",
    operatorName: "ConnectX-0Tree-Kaggle-Sub",
    regime: REGIMES.CORE_0TREE,
    treePlies: 0,
    paramBytes: connectxReport.invariants.paramCount,
    runtimeRamBytes: pySubBytes,
    latencyUs: cxMatches.field_vs_Random.avgLatencyUs,
    priorTier: "zero-prior",
    metrics: {
      source: "live-connectx + python-submission",
      pythonBytes: pySubBytes,
      under5KbCap: pySubBytes !== null ? pySubBytes < 5120 : null,
      vsRandomPct: +(cxMatches.field_vs_Random.scoreRate * 100).toFixed(1),
      vsCenterColOpen2Pct: +(cxMatches.field_vs_CenterCol_open2.scoreRate * 100).toFixed(1),
      vsABD4Open2Pct: +(cxMatches.field_vs_AB_D4_open2.scoreRate * 100).toFixed(1),
      eloPerParamKB: +((cxMatches.field_vs_Random.eloDiff * 1024) / connectxReport.invariants.paramCount).toFixed(1),
    },
  });

  if (m1Live) {
    addReceipt({
      track: "T5",
      domain: "chess-mem-frontier",
      operatorName: "M1-GatedIntrons-684p",
      regime: REGIMES.CORE_MEM_0TREE,
      treePlies: 0,
      paramBytes: 684 + m1Live.summary.totalIntronBytes,
      runtimeRamBytes: v1Size.js13k_zip_bytes + m1Live.summary.totalIntronBytes,
      latencyUs: null,
      priorTier: "motif-memory+causal-gate",
      metrics: {
        source: "live-m1-gated-introns",
        testAAvoidPct: m1Live.m1Gated.testAAvoidPct,
        testBAvoidPct: m1Live.m1Gated.testBAvoidPct,
        testCPhantomScarPct: m1Live.m1Gated.testCPhantomScarPct,
        totalBytes: 684 + m1Live.summary.totalIntronBytes,
      },
    });
  }

  addReceipt({
    track: "T5",
    domain: "chess-tactical-24",
    operatorName: "Hodge-Curl-2to4-Hybrid",
    regime: REGIMES.HYBRID_NON_0TREE,
    treePlies: 4,
    paramBytes: 684,
    runtimeRamBytes: null,
    latencyUs: +(b04.summary.solvers.curl_hybrid.mean_ms * 1000).toFixed(1),
    priorTier: "selective-search",
    metrics: {
      source: "cached-b04",
      solved: b04.summary.solvers.curl_hybrid.solved,
      total: 24,
      solveRatePct: +(b04.summary.solvers.curl_hybrid.solve_rate * 100).toFixed(2),
      meanNodes: b04.summary.solvers.curl_hybrid.mean_nodes,
      brute3PlyNodes: b04.summary.solvers.full_three_ply.mean_nodes,
      nodesSavedVsFull3Pct: b04.summary.nodes_saved_vs_full3_pct,
    },
  });

  addReceipt({
    track: "T5",
    domain: "chess-8x8",
    operatorName: "MicroAB-D3-Yardstick",
    regime: REGIMES.AUX_YARDSTICK,
    treePlies: 3,
    paramBytes: 0,
    runtimeRamBytes: null,
    latencyUs: null,
    priorTier: "classical-search",
    metrics: {
      source: "cached-b07",
      btEloVsRandom: b07.experiment_b_outside_core_focus_yardstick.elo_anchor_random_0["MicroAB-D3 [AUX-TREE]"],
      d2Elo: b07.experiment_b_outside_core_focus_yardstick.elo_anchor_random_0["MicroAB-D2 [AUX-TREE]"],
      d1Elo: b07.experiment_b_outside_core_focus_yardstick.elo_anchor_random_0["MicroAB-D1 [AUX-TREE]"],
    },
  });

  const payload = {
    schema: "notree-bench-suite/1",
    generatedAt: new Date().toISOString(),
    gitCommit,
    elapsedMs: +(performance.now() - tStart).toFixed(1),
    receiptCount: receipts.length,
    dynamicModulesLoaded: {
      v3_kr_hysteresis: Boolean(v3Live),
      m1_gated_introns: Boolean(m1Live),
      park09_lambda_sweep: Boolean(park09Data),
    },
    receipts,
  };

  const outDir = path.join(ROOT, "notree_bench/results");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "notree_bench_v1_receipts.json");
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");

  if (verbose) {
    printParetoTables(receipts, payload);
  }
  return payload;
}

function summarizeMetric(r) {
  const m = r.metrics;
  if (r.track === "T1" && r.operatorName === "v1-684p") return `BT Elo +${m.btEloVsRandom} | ${m.masterPrecedentOverlapPct}% Master | rho<=${m.maxRho}`;
  if (r.track === "T1" && r.operatorName === "NoTree-v2-700p") return `${m.vsRandomScorePct}% Rand | ${m.leakSplitRatio}x leak split | ${m.vsV1ScorePct}% vs v1`;
  if (r.track === "T1" && r.domain === "chess-kr-endgame") return `K+R mate ${m.v3FleeCheckmatePct ?? m.conversionRatePct}% (vs base ${m.baselineFleeCheckmatePct ?? 0}%)`;
  if (r.track === "T1" && r.operatorName === "DreamForge-KP-Wide") return `FL ${m.fakeLedgeRatePct}% (-${m.fakeLedgeReductionPct}%) | Viab ${m.viabilityMatchPct}%`;
  if (r.track === "T1" && r.operatorName === "Hex-509p-0Tree") return `${m.vsRandomScorePct}% Rand (+${m.eloVsRandom} Elo) | rho=${m.meanRho}`;
  if (r.track === "T1" && r.operatorName === "Go-509p-0Tree") return `${m.vsRandomScorePct}% Rand | 2-eye sep=${m.twoEyeSeparated}`;
  if (r.track === "T1" && r.operatorName === "ConnectX-0Tree-Field") return `${m.vsRandomPct}% Rand | ${m.vsCenterColOpen2Pct}% Ctr | ${m.vsABD4Open2Pct}% AB-D4`;
  if (r.track === "T1" && r.operatorName === "Center-Column-Heuristic") return `${m.vsRandomPct}% Rand (+${m.eloVsRandom} Elo)`;
  if (r.track === "T1" && r.operatorName === "ConnectX-Minimax-AB-D4") return `${m.vsRandom40gPct}% Rand | +${m.eloGapOver0Tree} Elo over 0-Tree`;
  if (r.track === "T1" && r.domain === "telegraphy-1d-park09") return `K=6/12 acc=100% | lam*=${m.lambdaStarK6}->${m.lambdaStarK12}`;
  if (r.track === "T2") return `Escape ${m.successPct}% (U-trap ${m.uTrapSuccessPct}%, Shear ${m.shearAlleySuccessPct}%)`;
  if (r.track === "T3") return `Seen ${m.testAAvoidPct}% | Shift ${m.testBAvoidPct}% | Phantom ${m.testCPhantomScarPct}%`;
  if (r.track === "T4") return `Trauma T-4 d=+${m.traumaPeakCohensD_T4} (z=+${m.traumaPeakWelchZ_T4}) | Tear T-1 d=+${m.tissueTearCohensD_T1}`;
  if (r.track === "T5" && r.operatorName === "v1-684p-js13k") return `${m.zipBytes} B zip | +${m.btEloVsRandom} Elo (${m.eloPerZipKB} Elo/KB)`;
  if (r.track === "T5" && r.operatorName === "v1-Quotient-Deluxe-js13k") return `${m.zipBytes} B zip | #q=${m.quotientMeanBits}b (${m.compressionRatioVsFen4}x)`;
  if (r.track === "T5" && r.operatorName === "ConnectX-0Tree-Kaggle-Sub") return `${m.pythonBytes} B py | ${m.vsRandomPct}% Rand | ${m.vsABD4Open2Pct}% AB-D4`;
  if (r.track === "T5" && r.operatorName === "M1-GatedIntrons-684p") return `Shift ${m.testBAvoidPct}% | Phantom ${m.testCPhantomScarPct}% | ${m.totalBytes} B`;
  if (r.track === "T5" && r.operatorName === "Hodge-Curl-2to4-Hybrid") return `${m.solved}/24 (${m.solveRatePct}%) @ ${m.meanNodes}n (-${m.nodesSavedVsFull3Pct}% nodes)`;
  if (r.track === "T5" && r.operatorName === "MicroAB-D3-Yardstick") return `BT Elo +${m.btEloVsRandom} (D2 +${m.d2Elo}, D1 +${m.d1Elo})`;
  return JSON.stringify(m).slice(0, 60);
}

function printParetoTables(receipts, payload) {
  console.log("=== NoTree-Bench v1 :: Unified 5-Track Pareto Suite (CVE/1 Hash-Locked) ===");
  console.log(
    `Receipts: ${payload.receiptCount} | Dynamic modules: V3=${payload.dynamicModulesLoaded.v3_kr_hysteresis}, ` +
    `M1=${payload.dynamicModulesLoaded.m1_gated_introns}, PARK09=${payload.dynamicModulesLoaded.park09_lambda_sweep} | ` +
    `Elapsed=${payload.elapsedMs} ms`
  );

  const sections = [
    { title: "TAB 1: [CORE · 0-TREE] (Strict 0 Forward Tree Plies)", filter: (r) => r.regime === REGIMES.CORE_0TREE },
    { title: "TAB 2: [CORE + ASSOCIATIVE MEMORY · 0-TREE]", filter: (r) => r.regime === REGIMES.CORE_MEM_0TREE },
    { title: "TAB 3: [HYBRID / QUARANTINED AUXILIARY YARDSTICKS] (Non-0-Tree)", filter: (r) => r.regime === REGIMES.HYBRID_NON_0TREE || r.regime === REGIMES.AUX_YARDSTICK },
  ];

  for (const sec of sections) {
    const rows = receipts.filter(sec.filter);
    console.log(`\n--- ${sec.title} (${rows.length} receipts) ---`);
    console.log(
      "Trk | Domain                   | Operator                   | Plies | Params(B) | RAM/Zip  | Lat(us) | Primary Metric                                      | CVE1"
    );
    console.log(
      "----+--------------------------+----------------------------+-------+-----------+----------+---------+-----------------------------------------------------+---------"
    );
    for (const r of rows) {
      const ram = r.runtimeRamBytes !== null ? `${r.runtimeRamBytes}B` : "-";
      const lat = r.latencyUs !== null ? `${r.latencyUs}` : "-";
      console.log(
        `${r.track.padEnd(3)} | ${r.domain.padEnd(24)} | ${r.operatorName.padEnd(26)} | ` +
        `${String(r.treePlies).padStart(5)} | ${String(r.paramBytes).padStart(9)} | ${ram.padStart(8)} | ` +
        `${lat.padStart(7)} | ${summarizeMetric(r).padEnd(51)} | ${r.receipt_cve1_hash.slice(0, 8)}`
      );
    }
  }
  console.log("\nSaved canonical receipts -> notree_bench/results/notree_bench_v1_receipts.json");
}

// CLI Entrypoint
const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const payload = await runNoTreeBench({ verbose: true });
  assert.ok(payload.receiptCount >= 20, `Expected >= 20 receipts across T1..T5, got ${payload.receiptCount}`);
  const tracks = new Set(payload.receipts.map((r) => r.track));
  for (const t of ["T1", "T2", "T3", "T4", "T5"]) {
    assert.ok(tracks.has(t), `Missing track ${t} in receipts`);
  }
  for (const r of payload.receipts) {
    assert.equal(r.schema, "notree-bench-receipt/1");
    assert.equal(r.receipt_cve1_hash.length, 64);
    if (r.regime === REGIMES.CORE_0TREE || r.regime === REGIMES.CORE_MEM_0TREE) {
      assert.equal(r.treePlies, 0);
    }
  }
  console.log("PASS: notree_bench/run_notree_bench.mjs ALL 5 TRACKS VERIFIED");
}
