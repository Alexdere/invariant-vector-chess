#!/usr/bin/env node
// test_uci.mjs
// Automated verification suite for uci_coherent_engine.cpp, uci_invariant_engine.mjs,
// and lichess_bot_bridge.mjs. Compiles native binary to /tmp and cleans it up in finally.

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CPP_SRC = path.join(__dirname, "uci_coherent_engine.cpp");
const JS_ENGINE = path.join(__dirname, "uci_invariant_engine.mjs");
const BRIDGE = path.join(__dirname, "lichess_bot_bridge.mjs");
const NATIVE_BIN = "/tmp/uci_coherent_engine_test";

function runUciSession(cmd, args, commands, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    const lines = [];
    let stderr = "";
    const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
    rl.on("line", (l) => lines.push(l));
    proc.stderr.on("data", (d) => (stderr += d.toString()));

    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error(`UCI session timed out after ${timeoutMs}ms\nOutput:\n${lines.join("\n")}`));
    }, timeoutMs);

    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`UCI session exited ${code}\nstderr:\n${stderr}\nstdout:\n${lines.join("\n")}`));
      } else {
        resolve({ lines, stderr });
      }
    });

    for (const c of commands) proc.stdin.write(c + "\n");
    proc.stdin.end();
  });
}

class InteractiveUci {
  constructor(cmd, args = []) {
    this.proc = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    this.lines = [];
    this.waiters = [];
    const rl = readline.createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
    rl.on("line", (l) => {
      this.lines.push(l);
      for (let i = 0; i < this.waiters.length; i++) {
        if (this.waiters[i].pred(l)) {
          const w = this.waiters.splice(i, 1)[0];
          w.resolve(this.lines.splice(0, this.lines.length));
          break;
        }
      }
    });
  }
  send(cmd) {
    this.proc.stdin.write(cmd + "\n");
  }
  waitUntil(pred, timeoutMs = 20000) {
    const hit = this.lines.findIndex(pred);
    if (hit >= 0) return Promise.resolve(this.lines.splice(0, this.lines.length));
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`waitUntil timeout; buffered:\n${this.lines.join("\n")}`)), timeoutMs);
      this.waiters.push({ pred, resolve: (ls) => { clearTimeout(t); resolve(ls); } });
    });
  }
  async close() {
    this.send("quit");
    await new Promise((r) => this.proc.once("close", r));
  }
}

function makeFlatGen0B64() {
  return Buffer.alloc(684, 0).toString("base64");
}

function parseEvalLine(line) {
  const trauma = parseFloat((line.match(/trauma=(-?[0-9.]+)/) || [])[1]);
  const cp = parseInt((line.match(/cp=(-?[0-9]+)/) || [])[1], 10);
  const rho = parseFloat((line.match(/rho=(-?[0-9.]+)/) || [])[1]);
  return { trauma, cp, rho };
}

function isUciMoveFormat(mv) {
  return /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(mv);
}

const metrics = {};

try {
  // 1. Compile C++20 engine with strict warnings
  console.log("[1/7] Compiling uci_coherent_engine.cpp -> /tmp/uci_coherent_engine_test ...");
  const tCompile0 = performance.now();
  const { spawnSync } = await import("node:child_process");
  const comp = spawnSync(
    "g++",
    ["-std=c++20", "-O3", "-march=native", "-Wall", "-Wextra", CPP_SRC, "-o", NATIVE_BIN],
    { encoding: "utf8" }
  );
  assert.equal(comp.status, 0, `Compile failed:\n${comp.stderr}`);
  assert.equal((comp.stderr || "").trim(), "", `Unexpected compiler warnings:\n${comp.stderr}`);
  metrics.compile_ms = +(performance.now() - tCompile0).toFixed(1);
  console.log(`  PASS: 0 errors, 0 warnings (${metrics.compile_ms} ms)`);

  // 2. Handshake + Perft 1..4 on native C++20
  console.log("[2/7] Testing native UCI handshake & Perft 1..4 ...");
  const perftRes = await runUciSession(NATIVE_BIN, [], [
    "uci",
    "isready",
    "position startpos",
    "perft 1",
    "perft 2",
    "perft 3",
    "perft 4",
    "quit",
  ]);
  const outAll = perftRes.lines.join("\n");
  assert.ok(outAll.includes("id name Invariant-Vector-NCA 1.0"));
  assert.ok(outAll.includes("id author Alexdere"));
  assert.ok(outAll.includes("option name Mode type combo default 2ply var 1ply var 2ply var 3ply-selective"));
  assert.ok(outAll.includes("option name Ticks type spin default 6 min 1 max 12"));
  assert.ok(outAll.includes("option name GenomeB64 type string default "));
  assert.ok(outAll.includes("option name RepetitionPenalty type spin default 40 min 0 max 500"));
  assert.ok(outAll.includes("uciok"));
  assert.ok(outAll.includes("readyok"));

  const nodeMatches = [...outAll.matchAll(/^nodes (\d+) time (\d+) ms$/gm)];
  assert.equal(nodeMatches.length, 4, `Expected 4 perft summaries, got:\n${outAll}`);
  const gotPerft = nodeMatches.map((m) => Number(m[1]));
  assert.deepEqual(gotPerft, [20, 400, 8902, 197281], `Perft mismatch: ${gotPerft}`);
  metrics.perft = { d1: gotPerft[0], d2: gotPerft[1], d3: gotPerft[2], d4: gotPerft[3], d4_ms: Number(nodeMatches[3][2]) };
  console.log(`  PASS: perft=[${gotPerft.join(", ")}] (d4=${metrics.perft.d4_ms} ms)`);

  // 3. Opening search + info telemetry + Mate-in-1 + Mate-in-2
  console.log("[3/7] Testing native search, info telemetry, Mate-in-1 & Mate-in-2 ...");
  const uci = new InteractiveUci(NATIVE_BIN);
  try {
    uci.send("uci");
    await uci.waitUntil((l) => l === "uciok");
    uci.send("isready");
    await uci.waitUntil((l) => l === "readyok");

    uci.send("position startpos moves e2e4 e7e5 g1f3");
    uci.send("go movetime 500");
    const openLines = await uci.waitUntil((l) => l.startsWith("bestmove "));
    const openBm = openLines.find((l) => l.startsWith("bestmove ")).split(/\s+/)[1];
    const openStr = openLines.find((l) => l.startsWith("info string trauma="));
    assert.ok(isUciMoveFormat(openBm), `Invalid opening bestmove: ${openBm}`);
    assert.ok(openStr && openStr.includes("rho="), `Missing trauma/rho telemetry: ${openLines.join("\n")}`);
    metrics.opening_bestmove = openBm;
    metrics.opening_telemetry = openStr;
    console.log(`  Opening bestmove=${openBm} | ${openStr}`);

    // Display command check
    uci.send("d");
    const dispLines = await uci.waitUntil((l) => l.includes("[8x8 Coherence Residual Map]"));
    assert.ok(dispLines.some((l) => l.includes("[8x8 Trauma Map]")));
    // Drain trailing 8 rows
    uci.send("isready");
    await uci.waitUntil((l) => l === "readyok");

    // Mate-in-1
    uci.send("setoption name Mode value 2ply");
    uci.send("position fen 6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1");
    uci.send("go movetime 500");
    const m1Lines = await uci.waitUntil((l) => l.startsWith("bestmove "));
    const m1Bm = m1Lines.find((l) => l.startsWith("bestmove ")).split(/\s+/)[1];
    assert.equal(m1Bm, "d1d8", `Expected Mate-in-1 d1d8, got ${m1Bm}\n${m1Lines.join("\n")}`);
    assert.ok(m1Lines.some((l) => l.includes("score mate 1")), `Expected score mate 1:\n${m1Lines.join("\n")}`);
    console.log(`  Mate-in-1 PASS: ${m1Bm} (score mate 1)`);

    // Mate-in-2 (1. Qe8+ Qxe8 2. Rxe8#)
    uci.send("setoption name Mode value 3ply-selective");
    uci.send("position fen 2q3k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1");
    uci.send("go movetime 1000");
    const m2Lines = await uci.waitUntil((l) => l.startsWith("bestmove "));
    const m2Bm = m2Lines.find((l) => l.startsWith("bestmove ")).split(/\s+/)[1];
    assert.equal(m2Bm, "e2e8", `Expected Mate-in-2 e2e8, got ${m2Bm}\n${m2Lines.join("\n")}`);
    assert.ok(m2Lines.some((l) => l.includes("score mate 2")), `Expected score mate 2:\n${m2Lines.join("\n")}`);
    console.log(`  Mate-in-2 PASS: ${m2Bm} (score mate 2)`);

    // 4. Latency benchmark for 1ply, 2ply, 3ply-selective
    console.log("[4/7] Benchmarking native latency (1ply, 2ply, 3ply-selective) ...");
    const benchFens = [
      "startpos",
      "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
      "r2q1rk1/ppp2ppp/2npbn2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 6 8",
    ];
    metrics.latency_ms = {};
    for (const mode of ["1ply", "2ply", "3ply-selective"]) {
      uci.send(`setoption name Mode value ${mode}`);
      uci.send("isready");
      await uci.waitUntil((l) => l === "readyok");
      const times = [];
      for (const bf of benchFens) {
        uci.send(bf === "startpos" ? "position startpos" : `position fen ${bf}`);
        const t0 = performance.now();
        uci.send("go movetime 2000");
        await uci.waitUntil((l) => l.startsWith("bestmove "));
        times.push(performance.now() - t0);
      }
      const avg = +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2);
      const max = +Math.max(...times).toFixed(2);
      metrics.latency_ms[mode] = { avg_ms: avg, max_ms: max };
      console.log(`  ${mode}: avg=${avg} ms, max=${max} ms`);
    }
    assert.ok(metrics.latency_ms["2ply"].avg_ms < 20, `2ply avg latency ${metrics.latency_ms["2ply"].avg_ms} ms must be < 20 ms`);
    console.log("  PASS: native 2ply < 20 ms");

    // 5. GenomeB64 swap test (Champion vs flat Gen-0 zero genome)
    console.log("[5/7] Testing GenomeB64 swap (Champion vs flat zero Gen-0) ...");
    uci.send("position fen r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3");
    uci.send("eval");
    const champEvalLine = (await uci.waitUntil((l) => l.startsWith("eval "))).find((l) => l.startsWith("eval "));
    const champEval = parseEvalLine(champEvalLine);

    uci.send(`setoption name GenomeB64 value ${makeFlatGen0B64()}`);
    uci.send("eval");
    const flatEvalLine = (await uci.waitUntil((l) => l.startsWith("eval "))).find((l) => l.startsWith("eval "));
    const flatEval = parseEvalLine(flatEvalLine);

    assert.notEqual(champEval.trauma, flatEval.trauma, "Genome swap did not change trauma!");
    metrics.genome_swap = { champion: champEval, flat_zero: flatEval };
    console.log(`  PASS: Champion trauma=${champEval.trauma} (cp=${champEval.cp}) vs FlatZero trauma=${flatEval.trauma} (cp=${flatEval.cp})`);
  } finally {
    await uci.close();
  }

  // 6. Pure-JS UCI verification + C++ vs JS parity check
  console.log("[6/7] Testing pure-JS uci_invariant_engine.mjs --js-only & C++/JS parity ...");
  const jsRes = await runUciSession(process.execPath, [JS_ENGINE, "--js-only"], [
    "uci",
    "isready",
    "position fen r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    "eval",
    "position startpos",
    "go depth 1",
    "quit",
  ]);
  const jsOut = jsRes.lines.join("\n");
  assert.ok(jsOut.includes("id name Invariant-Vector-NCA 1.0"));
  assert.ok(jsOut.includes("uciok"));
  assert.ok(jsOut.includes("readyok"));
  const jsEvalLine = jsRes.lines.find((l) => l.startsWith("eval "));
  const jsEval = parseEvalLine(jsEvalLine);
  const parityDiff = Math.abs(jsEval.trauma - metrics.genome_swap.champion.trauma);
  assert.ok(parityDiff < 0.08, `C++ vs JS trauma diff too high: ${parityDiff}`);
  const jsBm = jsRes.lines.find((l) => l.startsWith("bestmove ")).split(/\s+/)[1];
  assert.ok(isUciMoveFormat(jsBm), `Invalid JS bestmove: ${jsBm}`);
  metrics.js_only = { bestmove: jsBm, eval_trauma: jsEval.trauma, cpp_vs_js_trauma_diff: +parityDiff.toFixed(6) };
  console.log(`  PASS: JS bestmove=${jsBm} | C++/JS trauma delta=${parityDiff.toFixed(6)}`);

  // 7. Lichess Bot Bridge --self-test against BOTH native C++20 and pure-JS backends
  console.log("[7/7] Testing lichess_bot_bridge.mjs --self-test (native & pure-JS) ...");
  const nativeBridgeOut = execFileSync(
    process.execPath,
    [BRIDGE, "--self-test", "--engine", NATIVE_BIN, "--mode", "2ply"],
    { encoding: "utf8" }
  );
  assert.ok(nativeBridgeOut.includes("[self-test] PASS"), nativeBridgeOut);
  console.log("  Native bridge:", nativeBridgeOut.trim().split("\n").slice(-2).join(" | "));

  const jsBridgeOut = execFileSync(
    process.execPath,
    [BRIDGE, "--self-test", "--engine", JS_ENGINE, "--js-only", "--mode", "1ply"],
    { encoding: "utf8" }
  );
  assert.ok(jsBridgeOut.includes("[self-test] PASS"), jsBridgeOut);
  console.log("  Pure-JS bridge:", jsBridgeOut.trim().split("\n").slice(-2).join(" | "));

  console.log("\n=== ALL TESTS PASSED ===");
  console.log(JSON.stringify(metrics, null, 2));
} finally {
  if (fs.existsSync(NATIVE_BIN)) {
    fs.unlinkSync(NATIVE_BIN);
    console.log(`[cleanup] Removed ${NATIVE_BIN}`);
  }
}
