#!/usr/bin/env node
/**
 * run_precedent_study.mjs
 * Runs the Zero-Assumption C++20 Champion (CHAMPION_B64) in BOTH 1ply and 2ply
 * modes against live Lichess OTB Masters history + offline CC0 ECO opening index.
 *
 * Writes empirical results to data/champion_precedent_study.json.
 * Polite rate limiting: >= 400ms spacing with persistent disk cache.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHAMPION_B64,
  DEFAULT_CACHE_PATH,
  DEFAULT_ECO_PATH,
  EcoIndex,
  PrecedentHttpClient,
  decodeGenomeB64,
  getGameStatus,
  initState,
  parseMove,
  queryLichessMasters,
  selectChampionMove,
  toEPD,
  toFEN,
} from "./precedent_engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.join(__dirname, "data", "champion_precedent_study.json");

const SCENARIOS = [
  { id: "startpos_white", label: "White from Startpos", side: "white", seedMoves: [], maxPlies: 12 },
  { id: "black_vs_e4", label: "Black vs 1.e4", side: "black", seedMoves: ["e4"], maxPlies: 8 },
  { id: "black_vs_d4", label: "Black vs 1.d4", side: "black", seedMoves: ["d4"], maxPlies: 8 },
  { id: "black_vs_c4", label: "Black vs 1.c4", side: "black", seedMoves: ["c4"], maxPlies: 8 },
  { id: "black_vs_nf3", label: "Black vs 1.Nf3", side: "black", seedMoves: ["Nf3"], maxPlies: 8 },
  { id: "sicilian_book", label: "Sicilian Defense Continuation", side: "both", seedMoves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3"], maxPlies: 6 },
  { id: "ruy_lopez_book", label: "Ruy Lopez Continuation", side: "both", seedMoves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O"], maxPlies: 6 },
  { id: "qgd_book", label: "Queen's Gambit Declined Continuation", side: "both", seedMoves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5"], maxPlies: 6 },
  { id: "french_book", label: "French Defense Continuation", side: "both", seedMoves: ["e4", "e6", "d4", "d5", "Nc3"], maxPlies: 6 },
];

// Hard ceiling on unique uncached HTTP calls to keep Lichess API load minimal & polite
const MAX_NEW_CALLS = 60;

async function runScenario(scenario, mode, genome, ecoIndex, http) {
  let st = initState();
  const epdHistory = [toEPD(st)];
  const seedSans = [];
  for (const mTok of scenario.seedMoves) {
    const mv = parseMove(st, mTok);
    st = mv.nxt;
    seedSans.push(mTok);
    epdHistory.push(toEPD(st));
  }

  const startFen = toFEN(st);
  const startEco = ecoIndex.findLastKnown(epdHistory);
  const plies = [];
  let noveltyPlyFromStart = null;
  let noveltyPlyInWindow = null;
  let postNoveltyCount = 0;
  let namedOpenings = [];
  let seenMovesCount = 0;
  let queriedMovesCount = 0;
  const citedSample = [];

  for (let step = 0; step < scenario.maxPlies; step++) {
    if (getGameStatus(st).over) break;
    const fen = toFEN(st);
    const pick = selectChampionMove(st, genome, mode);

    // Check cache first or respect polite network cap
    const canQuery = http.stats.networkCalls < MAX_NEW_CALLS;
    let masters;
    if (canQuery) {
      masters = await queryLichessMasters(fen, http, { moves: 40, topGames: 3, targetUci: pick.uci });
    } else {
      // Still allow cached hits
      const qs = new URLSearchParams({ fen, moves: "40", topGames: "3" });
      const url = `https://explorer.lichess.ovh/masters?${qs.toString()}`;
      if (http.cache.has(url)) {
        masters = await queryLichessMasters(fen, http, { moves: 40, topGames: 3, targetUci: pick.uci });
      } else {
        masters = { status: "skipped_budget" };
      }
    }

    const nextEpd = toEPD(pick.move.nxt);
    epdHistory.push(nextEpd);
    const ecoHit = ecoIndex.lookup(nextEpd);
    if (ecoHit) {
      const label = `${ecoHit.eco}: ${ecoHit.name}`;
      if (!namedOpenings.includes(label)) namedOpenings.push(label);
    }

    let isTN = false;
    let moveGames = null;
    let moveRank = null;
    let posTotal = null;
    let posWDL = null;
    let topGame = null;
    let avgRating = null;

    if (masters.status === "ok") {
      queriedMovesCount++;
      posTotal = masters.totalGames;
      posWDL = [masters.white, masters.draws, masters.black];
      moveGames = masters.targetMove ? masters.targetMove.total : 0;
      moveRank = masters.targetMove ? masters.targetMove.rank : null;
      avgRating = masters.targetMove ? masters.targetMove.averageRating : null;
      isTN = masters.isMasterNovelty;
      if (!isTN) seenMovesCount++;
      if (masters.citedGames && masters.citedGames.length > 0) {
        topGame = masters.citedGames[0];
        if (citedSample.length < 3 && !citedSample.some((g) => g.id === topGame.id)) {
          citedSample.push({ ...topGame, atPly: seedSans.length + step + 1, afterSan: pick.san });
        }
      }
      if (isTN && noveltyPlyInWindow === null) {
        noveltyPlyInWindow = step + 1;
        noveltyPlyFromStart = seedSans.length + step + 1;
      }
    }

    plies.push({
      plyFromStart: seedSans.length + step + 1,
      step: step + 1,
      side: st.turn === 1 ? "W" : "B",
      san: pick.san,
      uci: pick.uci,
      fenAfter: toFEN(pick.move.nxt),
      trauma: +pick.trauma.toFixed(4),
      eco: ecoHit ? { eco: ecoHit.eco, name: ecoHit.name } : null,
      mastersStatus: masters.status,
      positionMasterGames: posTotal,
      positionWDL: posWDL,
      moveMasterGames: moveGames,
      moveMasterRank: moveRank,
      averageRating: avgRating,
      isNovelty: isTN,
      noveltyFlag: isTN ? "MASTER THEORETICAL NOVELTY (TN)" : null,
      topCitedGame: topGame,
    });

    st = pick.move.nxt;

    // Stop 2 plies after TN to preserve API budget and match study design
    if (noveltyPlyInWindow !== null) {
      postNoveltyCount++;
      if (postNoveltyCount >= 3) break; // TN ply + 2 more plies
    }
  }

  return {
    id: scenario.id,
    label: scenario.label,
    mode,
    seedMoves: seedSans,
    startFen,
    startEco: startEco ? { eco: startEco.eco, name: startEco.name } : null,
    queriedPlies: queriedMovesCount,
    seenInMasterGames: seenMovesCount,
    seenFraction: queriedMovesCount > 0 ? +(seenMovesCount / queriedMovesCount).toFixed(4) : null,
    noveltyPlyInWindow,
    noveltyPlyFromStart,
    spontaneousEcoOpenings: namedOpenings,
    citedGames: citedSample,
    plies,
  };
}

function summarizeMode(runs) {
  const openingRuns = runs.filter((r) => r.seedMoves.length <= 1);
  const bookRuns = runs.filter((r) => r.seedMoves.length > 1);
  const allQueried = runs.reduce((s, r) => s + r.queriedPlies, 0);
  const allSeen = runs.reduce((s, r) => s + r.seenInMasterGames, 0);
  const openingQueried = openingRuns.reduce((s, r) => s + r.queriedPlies, 0);
  const openingSeen = openingRuns.reduce((s, r) => s + r.seenInMasterGames, 0);
  const tnPliesAll = runs.map((r) => r.noveltyPlyFromStart).filter((x) => x !== null);
  const tnPliesOpen = openingRuns.map((r) => r.noveltyPlyFromStart).filter((x) => x !== null);
  const tnPliesBook = bookRuns.map((r) => r.noveltyPlyInWindow).filter((x) => x !== null);
  const uniqueEcos = Array.from(new Set(runs.flatMap((r) => r.spontaneousEcoOpenings)));
  const citedCount = runs.reduce((s, r) => s + r.citedGames.length, 0);
  const mean = (arr) => (arr.length ? +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2) : null);

  return {
    scenarios: runs.length,
    totalQueriedPlies: allQueried,
    totalMovesInMasters: allSeen,
    fractionMovesInMasters: allQueried ? +(allSeen / allQueried).toFixed(4) : null,
    openingMovesFractionInMasters: openingQueried ? +(openingSeen / openingQueried).toFixed(4) : null,
    meanTotalPlyAtTN: mean(tnPliesAll),
    meanOpeningPlyAtTN: mean(tnPliesOpen),
    meanBookContinuationPliesBeforeTN: mean(tnPliesBook),
    uniqueEcoOpeningsEntered: uniqueEcos,
    citedGameEntries: citedCount,
  };
}

async function main() {
  const genome = decodeGenomeB64(CHAMPION_B64);
  const ecoIndex = EcoIndex.fromFile(DEFAULT_ECO_PATH);
  const http = new PrecedentHttpClient({ minSpacingMs: 420, cachePath: DEFAULT_CACHE_PATH });

  const results = { "1ply": [], "2ply": [] };
  for (const mode of ["1ply", "2ply"]) {
    console.log(`\n=== Running Champion ${mode} precedent study ===`);
    for (const sc of SCENARIOS) {
      const r = await runScenario(sc, mode, genome, ecoIndex, http);
      results[mode].push(r);
      const seq = r.plies.map((p) => (p.isNovelty ? `${p.san}[TN]` : p.san)).join(" ");
      console.log(
        `  ${sc.id.padEnd(16)} | seen ${r.seenInMasterGames}/${r.queriedPlies} | TN@${r.noveltyPlyFromStart ?? "none"} | ${seq}`
      );
      if (r.spontaneousEcoOpenings.length) {
        console.log(`     ECO: ${r.spontaneousEcoOpenings.join(" | ")}`);
      }
      http.saveCache();
    }
  }

  const summary = {
    "1ply": summarizeMode(results["1ply"]),
    "2ply": summarizeMode(results["2ply"]),
  };

  const payload = {
    generatedAt: new Date().toISOString(),
    championB64Length: CHAMPION_B64.length,
    ecoSource: { url: ecoIndex.meta.source_url, license: ecoIndex.meta.license, count: ecoIndex.size },
    mastersEndpoint: "https://explorer.lichess.ovh/masters",
    httpStats: http.stats,
    summary,
    scenarios: results,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2), "utf8");
  console.log(`\nWrote ${OUT_PATH}`);
  console.log("HTTP stats:", http.stats);
  console.log("Summary 1ply:", JSON.stringify(summary["1ply"], null, 2));
  console.log("Summary 2ply:", JSON.stringify(summary["2ply"], null, 2));
}

main().catch((err) => {
  console.error("Study failed:", err);
  process.exit(1);
});
