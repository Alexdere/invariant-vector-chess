#!/usr/bin/env node
/**
 * precedent_cli.mjs
 * CLI for the 5-source Invariant Vector Chess Precedent & Novelty Explorer.
 *
 * Usage examples:
 *   node precedent_cli.mjs --moves "e4 e5 Nf3 d6" --pgn data/classic_masterpieces.pgn
 *   node precedent_cli.mjs --fen "8/8/8/8/8/4K3/4P3/4k3 w - - 0 1"
 *   node precedent_cli.mjs --trace-champion --mode 2ply --max-plies 10
 *   node precedent_cli.mjs --moves "e4 c5" --offline --pgn data/classic_masterpieces.pgn
 *   node precedent_cli.mjs --moves "e4 e5" --token "$LICHESS_API_TOKEN"
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHAMPION_B64,
  DEFAULT_CACHE_PATH,
  DEFAULT_ECO_PATH,
  EcoIndex,
  PgnIndex,
  PolyglotIndex,
  PrecedentHttpClient,
  decodeGenomeB64,
  getGameStatus,
  initState,
  parseFEN,
  parseMove,
  queryAllPrecedents,
  queryLichessMasters,
  selectChampionMove,
  toEPD,
  toFEN,
} from "./precedent_engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = {
    fen: null,
    moves: null,
    pgn: null,
    polyglot: null,
    traceChampion: false,
    mode: "2ply",
    maxPlies: 10,
    offline: false,
    token: process.env.LICHESS_API_TOKEN || "",
    player: null,
    cache: DEFAULT_CACHE_PATH,
    eco: DEFAULT_ECO_PATH,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--fen") args.fen = argv[++i];
    else if (a === "--moves") args.moves = argv[++i];
    else if (a === "--pgn") args.pgn = argv[++i];
    else if (a === "--polyglot") args.polyglot = argv[++i];
    else if (a === "--trace-champion") args.traceChampion = true;
    else if (a === "--mode") args.mode = argv[++i];
    else if (a === "--max-plies") args.maxPlies = parseInt(argv[++i], 10);
    else if (a === "--offline") args.offline = true;
    else if (a === "--token") args.token = argv[++i];
    else if (a === "--player") args.player = argv[++i];
    else if (a === "--cache") args.cache = argv[++i];
    else if (a === "--eco") args.eco = argv[++i];
    else if (a === "--json") args.json = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

function fmtWDL(w, d, b) {
  const t = w + d + b;
  if (!t) return "0 games";
  return `${t.toLocaleString()} (W ${(100 * w / t).toFixed(1)}% / D ${(100 * d / t).toFixed(1)}% / B ${(100 * b / t).toFixed(1)}%)`;
}

function printSingleReport(res) {
  console.log(`\nFEN: ${res.fen}`);
  console.log(`EPD: ${res.epd} (${res.pieces} pieces)`);

  const { eco, pgn, polyglot, masters, tablebase, human } = res.sources;

  console.log("\n[1] Offline CC0 ECO Opening Index:");
  if (eco.exact) console.log(`    Exact: ${eco.exact.eco} — ${eco.exact.name} (${eco.exact.pgn})`);
  else if (eco.lastKnown) console.log(`    Last known (ply ${eco.lastKnown.matchedPly}): ${eco.lastKnown.eco} — ${eco.lastKnown.name}`);
  else console.log("    No ECO match in index.");

  console.log("\n[2] Local PGN & Polyglot Book:");
  if (pgn.count > 0) {
    console.log(`    PGN matches: ${pgn.count}`);
    for (const g of pgn.matches.slice(0, 6)) {
      console.log(`      - ${g.white} vs ${g.black} (${g.year}) [${g.result}] ${g.event} -> next: ${g.nextMove || "END"}`);
    }
  } else {
    console.log("    PGN matches: 0 (use --pgn data/classic_masterpieces.pgn to search games)");
  }
  if (polyglot) {
    console.log(`    Polyglot key: ${polyglot.keyHex} | ${polyglot.entries.length} book move(s), total weight=${polyglot.totalWeight}`);
    for (const e of polyglot.entries.slice(0, 6)) {
      console.log(`      - ${e.uci} weight=${e.weight} (${e.pct}%) learn=${e.learn}`);
    }
  }

  console.log("\n[3] Lichess OTB Masters (explorer.lichess.ovh/masters):");
  if (masters.status === "ok") {
    console.log(`    Total: ${fmtWDL(masters.white, masters.draws, masters.black)}${masters.cached ? " [cached]" : ""}`);
    if (masters.opening) console.log(`    API ECO: ${masters.opening.eco} — ${masters.opening.name}`);
    if (res.targetUci) {
      if (masters.targetSeen) {
        console.log(`    Move ${res.targetUci}: rank #${masters.targetMove.rank}, ${masters.targetMove.total.toLocaleString()} games (avg ${masters.targetMove.averageRating || "?"})`);
      } else {
        console.log(`    Move ${res.targetUci}: *** ${masters.noveltyFlag} ***`);
      }
    }
    for (const m of masters.moves.slice(0, 6)) {
      console.log(`      #${m.rank} ${m.san.padEnd(6)} ${String(m.total).padStart(7)} games (${String(m.pctOfPos).padStart(5)}%) avg ${m.averageRating || "?"}`);
    }
    if (masters.citedGames.length) {
      console.log("    Cited GM games:");
      for (const g of masters.citedGames.slice(0, 4)) {
        console.log(`      - ${g.white} (${g.whiteRating || "?"}) vs ${g.black} (${g.blackRating || "?"}), ${g.year || "?"} [${g.winner}] ${g.url}`);
      }
    }
  } else {
    console.log(`    Status: ${masters.status}${masters.error ? " — " + masters.error : ""}`);
  }

  console.log("\n[4] 7-Piece Syzygy Tablebase (tablebase.lichess.ovh/standard):");
  if (tablebase.status === "ok") {
    console.log(`    Position: ${tablebase.category} (side to move) | DTZ=${tablebase.dtz} | DTM=${tablebase.dtm}${tablebase.cached ? " [cached]" : ""}`);
    if (tablebase.bestMove) console.log(`    Best move: ${tablebase.bestMove.san} (${tablebase.bestMove.uci}) -> opponent ${tablebase.bestMove.category}`);
  } else {
    console.log(`    Status: ${tablebase.status} (${tablebase.pieces} pieces)`);
  }

  console.log("\n[5] Lichess Billions Human/Player Explorer (optional Bearer token):");
  if (human.status === "ok") {
    console.log(`    Total: ${fmtWDL(human.white, human.draws, human.black)}${human.cached ? " [cached]" : ""}`);
  } else {
    console.log(`    Status: ${human.status}${human.message ? " — " + human.message : ""}`);
  }
  console.log("");
}

async function runTrace(args, ecoIndex, pgnIndex, polyglotIndex, http) {
  const genome = decodeGenomeB64(CHAMPION_B64);
  let st = args.fen ? parseFEN(args.fen) : initState();
  const epdHistory = [toEPD(st)];

  if (args.moves) {
    for (const tok of args.moves.trim().split(/\s+/).filter(Boolean)) {
      const mv = parseMove(st, tok);
      st = mv.nxt;
      epdHistory.push(toEPD(st));
    }
  }

  const startFen = toFEN(st);
  const plies = [];
  let noveltyPly = null;

  for (let i = 0; i < args.maxPlies; i++) {
    const status = getGameStatus(st);
    if (status.over) break;
    const fen = toFEN(st);
    const pick = selectChampionMove(st, genome, args.mode);
    const masters = args.offline
      ? { status: "skipped_offline" }
      : await queryLichessMasters(fen, http, { moves: 40, topGames: 3, targetUci: pick.uci });
    const ecoBefore = ecoIndex ? ecoIndex.lookup(toEPD(st)) : null;
    const nextEpd = toEPD(pick.move.nxt);
    epdHistory.push(nextEpd);
    const ecoAfter = ecoIndex ? ecoIndex.lookup(nextEpd) : null;
    const pgnHits = pgnIndex ? pgnIndex.lookup(toEPD(st)) : [];
    const polyHits = polyglotIndex ? polyglotIndex.lookup(st) : null;

    const isTN = masters.status === "ok" && masters.isMasterNovelty;
    if (isTN && noveltyPly === null) noveltyPly = i + 1;

    const rec = {
      ply: i + 1,
      side: st.turn === 1 ? "W" : "B",
      san: pick.san,
      uci: pick.uci,
      trauma: +pick.trauma.toFixed(4),
      ecoAfter: ecoAfter ? `${ecoAfter.eco} ${ecoAfter.name}` : (ecoBefore ? `from ${ecoBefore.eco}` : null),
      mastersTotal: masters.status === "ok" ? masters.totalGames : null,
      moveGames: masters.status === "ok" ? (masters.targetMove?.total || 0) : null,
      moveRank: masters.status === "ok" ? (masters.targetMove?.rank || null) : null,
      novelty: isTN,
      pgnMatches: pgnHits.length,
      polyglotMatches: polyHits ? polyHits.entries.length : null,
      topGame: masters.status === "ok" && masters.citedGames[0] ? masters.citedGames[0] : null,
    };
    plies.push(rec);
    st = pick.move.nxt;
    if (!args.json) {
      const mStr = masters.status === "ok"
        ? (isTN ? "NOVELTY (TN) [0 games]" : `${rec.moveGames}/${rec.mastersTotal} games (rank #${rec.moveRank})`)
        : masters.status;
      console.log(
        `Ply ${String(rec.ply).padStart(2)} ${rec.side}: ${rec.san.padEnd(7)} (${rec.uci}) | trauma=${rec.trauma.toFixed(3).padStart(7)} | Masters: ${mStr}${ecoAfter ? ` | ${ecoAfter.eco} ${ecoAfter.name}` : ""}`
      );
    }
  }
  http.saveCache();

  if (args.json) {
    console.log(JSON.stringify({ startFen, mode: args.mode, noveltyPly, plies, httpStats: http.stats }, null, 2));
  } else {
    console.log(`\nSummary (${args.mode}): noveltyPly=${noveltyPly ?? "none in window"} | networkCalls=${http.stats.networkCalls} cacheHits=${http.stats.cacheHits}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node precedent_cli.mjs [--fen <FEN>] [--moves \"e4 e5 ...\"] [--pgn <file>] [--polyglot <file>] [--trace-champion] [--mode 1ply|2ply] [--max-plies N] [--offline] [--token <TOK>] [--player <name>] [--json]");
    return;
  }

  const ecoIndex = fs.existsSync(args.eco) ? EcoIndex.fromFile(args.eco) : null;
  const pgnIndex = args.pgn ? PgnIndex.fromFile(args.pgn) : null;
  const polyglotIndex = args.polyglot ? PolyglotIndex.fromFile(args.polyglot) : null;
  const http = new PrecedentHttpClient({ minSpacingMs: 380, cachePath: args.cache });

  if (args.traceChampion) {
    await runTrace(args, ecoIndex, pgnIndex, polyglotIndex, http);
    return;
  }

  let st = args.fen ? parseFEN(args.fen) : initState();
  const epdHistory = [toEPD(st)];
  if (args.moves) {
    for (const tok of args.moves.trim().split(/\s+/).filter(Boolean)) {
      st = parseMove(st, tok).nxt;
      epdHistory.push(toEPD(st));
    }
  }

  const res = await queryAllPrecedents({
    fen: toFEN(st),
    epdHistory,
    ecoIndex,
    pgnIndex,
    polyglotIndex,
    http,
    offline: args.offline,
    token: args.token,
    player: args.player,
  });
  http.saveCache();

  if (args.json) console.log(JSON.stringify(res, null, 2));
  else printSingleReport(res);
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
