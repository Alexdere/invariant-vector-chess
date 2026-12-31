#!/usr/bin/env node
/**
 * eidola_chess_server.mjs
 * Zero-dependency Node 22 companion server for the Native Eidola Chess Workstation:
 *   1. Serves the entire monorepo statically on http://localhost:4180/
 *      (/ and /app -> app/invariant_eidola_workstation.html)
 *   2. Persistent UCI Stockfish 16 worker (/usr/games/stockfish) for multi-PV eval
 *   3. Optional lazy-compiled native C++20 0-Tree UCI binary in /tmp/ (NEVER inside repo!)
 *   4. Eidola External Runtime API: GET /eidola/units, POST /eidola/eval
 *   5. Eidola MCP Streamable HTTP: POST /mcp (tools/list, tools/call, resources/list, resources/read)
 *
 * Usage:
 *   node app/eidola_chess_server.mjs             # start server on PORT (default 4180)
 *   node app/eidola_chess_server.mjs --self-test # verify on ephemeral port and exit 0
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(APP_DIR, "..");
const PORT = Number(process.env.PORT || 4180);
const SELF_TEST = process.argv.includes("--self-test");

// Load real engines for JS-side MCP / eval endpoints
const { initGenomes, evaluateVariant, encodeTokenMetrics, STARTPOS_FEN } = await import("./src/engines_all_variants.mjs");
const v1Json = JSON.parse(fs.readFileSync(path.join(ROOT, "versions/v1_invariant_vector_core/arena/champion_genome.json"), "utf8"));
const v2Json = JSON.parse(fs.readFileSync(path.join(ROOT, "branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json"), "utf8"));
const dfJson = JSON.parse(fs.readFileSync(path.join(ROOT, "branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json"), "utf8"));
initGenomes({ v1_b64: v1Json.genome_b64, v2_b64: v2Json.notree_v2_b64, df_kp: dfJson.exported_kpvk_wide_df_genome, intron_seeds: [] });

// ---------------------------------------------------------------------------
// 1. Detect System Stockfish 16 (outside repo!)
// ---------------------------------------------------------------------------
function findStockfish() {
  const cands = [process.env.STOCKFISH_BIN, "/usr/games/stockfish", "/usr/bin/stockfish", "/usr/local/bin/stockfish"].filter(Boolean);
  for (const c of cands) {
    try { if (fs.existsSync(c) && fs.statSync(c).isFile()) return c; } catch { /* ignore */ }
  }
  return null;
}

const SF_BIN = findStockfish();
let sfProc = null;
let sfBuf = "";
let sfQueue = Promise.resolve();

function ensureStockfish() {
  if (!SF_BIN) return null;
  if (sfProc && !sfProc.killed && sfProc.exitCode === null) return sfProc;
  sfProc = spawn(SF_BIN, [], { stdio: ["pipe", "pipe", "pipe"] });
  sfProc.stdout.setEncoding("utf8");
  sfProc.stdin.write("uci\nsetoption name Threads value 1\nsetoption name Hash value 32\nisready\n");
  sfProc.on("exit", () => { sfProc = null; });
  return sfProc;
}

function runStockfishEval(fen, multiPv = 4, depth = 12) {
  const task = () => new Promise((resolve) => {
    const proc = ensureStockfish();
    if (!proc) return resolve({ available: false, error: "Stockfish binary not installed" });
    const k = Math.max(1, Math.min(4, Number(multiPv) || 4));
    const d = Math.max(6, Math.min(16, Number(depth) || 12));
    const side = String(fen).trim().split(/\s+/)[1] === "b" ? -1 : 1;
    const pvs = new Map();
    let bestMove = null;
    let outDepth = d;
    let buf = "";
    const timer = setTimeout(() => {
      cleanup();
      resolve({ available: false, error: "Stockfish timeout" });
    }, 4500);
    const onData = (chunk) => {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.startsWith("info ") && line.includes(" pv ")) {
          const dm = line.match(/\bdepth (\d+)/);
          const mp = line.match(/\bmultipv (\d+)/);
          const cpM = line.match(/\bscore cp (-?\d+)/);
          const mtM = line.match(/\bscore mate (-?\d+)/);
          const pvM = line.match(/\bpv (.+)$/);
          const knM = line.match(/\bnodes (\d+)/);
          if (pvM) {
            const rank = mp ? Number(mp[1]) : 1;
            const moves = pvM[1].trim().split(/\s+/);
            const rawCp = cpM ? Number(cpM[1]) : (mtM ? (Number(mtM[1]) > 0 ? 30000 - Number(mtM[1]) : -30000 - Number(mtM[1])) : 0);
            const whiteCp = rawCp * side;
            const whiteMate = mtM ? Number(mtM[1]) * side : null;
            if (dm) outDepth = Math.max(outDepth, Number(dm[1]));
            pvs.set(rank, {
              rank,
              cp: whiteCp,
              mate: whiteMate,
              bestMove: moves[0] || null,
              moves: moves.slice(0, 8),
              nodes: knM ? Number(knM[1]) : 0,
            });
          }
        } else if (line.startsWith("bestmove ")) {
          bestMove = line.split(/\s+/)[1] || null;
          cleanup();
          const list = [...pvs.values()].sort((a, b) => a.rank - b.rank);
          const top = list[0] || { cp: 0, mate: null, bestMove };
          return resolve({
            available: true,
            engine: "Stockfish 16 NNUE (Local UCI)",
            depth: outDepth,
            bestMove: bestMove || top.bestMove,
            scoreCp: top.cp,
            scoreLabel: top.mate ? `M${top.mate}` : `${top.cp >= 0 ? "+" : ""}${(top.cp / 100).toFixed(2)}`,
            pvs: list,
          });
        }
      }
    };
    const cleanup = () => {
      clearTimeout(timer);
      proc.stdout.off("data", onData);
    };
    proc.stdout.on("data", onData);
    proc.stdin.write(`stop\nsetoption name MultiPV value ${k}\nposition fen ${fen}\ngo depth ${d}\n`);
  });
  const p = sfQueue.then(task, task);
  sfQueue = p.catch(() => {});
  return p;
}

// ---------------------------------------------------------------------------
// 2. Optional Native C++20 0-Tree Engine (compiled strictly into /tmp!)
// ---------------------------------------------------------------------------
const NATIVE_TMP = "/tmp/uci_coherent_engine_app";
const NATIVE_SRC = path.join(ROOT, "branches/02_uci_and_lichess_bot_bridge/uci_coherent_engine.cpp");
let nativeAvailable = null;

function ensureNativeCpp() {
  if (nativeAvailable !== null) return nativeAvailable;
  try {
    if (!fs.existsSync(NATIVE_TMP) && fs.existsSync(NATIVE_SRC)) {
      execFileSync("g++", ["-O3", "-std=c++20", NATIVE_SRC, "-o", NATIVE_TMP], { stdio: "ignore", timeout: 25000 });
    }
    nativeAvailable = fs.existsSync(NATIVE_TMP);
  } catch {
    nativeAvailable = false;
  }
  return nativeAvailable;
}

function runNativeCppEval(fen, mode = "1ply") {
  if (!ensureNativeCpp()) return { available: false, error: "g++/native binary unavailable" };
  return new Promise((resolve) => {
    const proc = spawn(NATIVE_TMP, [], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    const timer = setTimeout(() => { proc.kill(); resolve({ available: false, error: "native timeout" }); }, 3000);
    proc.stdout.on("data", (d) => {
      out += d.toString("utf8");
      if (out.includes("bestmove ")) {
        clearTimeout(timer);
        proc.kill();
        const bm = out.match(/bestmove (\S+)/)?.[1] || null;
        const info = out.match(/info string ([^\n]+)/)?.[1] || "";
        resolve({ available: true, engine: `Native C++20 684p (${mode})`, bestMove: bm, telemetry: info });
      }
    });
    const d = mode === "2ply" ? 2 : 1;
    proc.stdin.write(`uci\nposition fen ${fen}\ngo depth ${d}\n`);
  });
}

// ---------------------------------------------------------------------------
// 3. Eidola Bridge Units & MCP Definitions
// ---------------------------------------------------------------------------
const UNITS = {
  server_capabilities: {
    desc: "Reports local Stockfish 16 UCI and native C++20 0-Tree availability",
    schema: { type: "object", properties: {} },
    fn: async () => ({
      stockfish: !!SF_BIN,
      stockfishBin: SF_BIN,
      nativeCpp: fs.existsSync(NATIVE_TMP) || fs.existsSync(NATIVE_SRC),
      version: "3.0-native-eidola-workstation",
    }),
  },
  stockfish_uci_eval: {
    desc: "Evaluate a FEN using local Stockfish 16 NNUE with Multi-PV",
    schema: { type: "object", properties: { fen: { type: "string" }, multiPv: { type: "number" }, depth: { type: "number" } }, required: ["fen"] },
    fn: async ({ fen, multiPv = 4, depth = 12 }) => runStockfishEval(fen || STARTPOS_FEN, multiPv, depth),
  },
  notree_v2_eval: {
    desc: "Strict 0-Tree NoTree-Coherent-v2 (700p) cellular evaluation",
    schema: { type: "object", properties: { fen: { type: "string" }, maxTicks: { type: "number" } }, required: ["fen"] },
    fn: async ({ fen, maxTicks = 6 }) => {
      const r = evaluateVariant(fen || STARTPOS_FEN, "notree_v2", { maxTicks });
      return { bestMove: r.bestMove, score: r.score, trauma: r.trauma, rho: r.rho, curlRms: r.curlRms, leakVec: r.leakVec, regime: r.meta.regime, candidates: r.candidates };
    },
  },
  native_cpp_eval: {
    desc: "Native C++20 684p 0-Tree/2-ply UCI evaluation compiled into /tmp",
    schema: { type: "object", properties: { fen: { type: "string" }, mode: { type: "string" } }, required: ["fen"] },
    fn: async ({ fen, mode = "1ply" }) => runNativeCppEval(fen || STARTPOS_FEN, mode),
  },
  quotient_encode: {
    desc: "Compact lossless #q= quotient state token",
    schema: { type: "object", properties: { fen: { type: "string" } }, required: ["fen"] },
    fn: async ({ fen }) => encodeTokenMetrics(fen || STARTPOS_FEN),
  },
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".pgn": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function cors(req) {
  return {
    "access-control-allow-origin": req.headers.origin || "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization",
    "access-control-allow-private-network": "true",
  };
}

function sendJson(req, res, code, obj) {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", ...cors(req) });
  res.end(JSON.stringify(obj));
}

function readJson(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => { raw += c; if (raw.length > 2_000_000) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { resolve({}); } });
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") { res.writeHead(204, cors(req)); return res.end(); }
    const u = new URL(req.url || "/", `http://localhost:${PORT}`);
    const pathname = decodeURIComponent(u.pathname);

    if (pathname === "/eidola/units" && req.method === "GET") {
      return sendJson(req, res, 200, {
        units: Object.entries(UNITS).map(([name, info]) => ({ name, description: info.desc, inputSchema: info.schema })),
      });
    }
    if (pathname === "/eidola/eval" && (req.method === "POST" || req.method === "GET")) {
      let unit, inputs;
      if (req.method === "POST") {
        ({ unit, inputs } = await readJson(req));
      } else {
        unit = u.searchParams.get("unit") || "";
        inputs = {};
        for (const [k, v] of u.searchParams.entries()) {
          if (k === "unit") continue;
          inputs[k] = (k === "multiPv" || k === "depth" || k === "maxTicks") ? Number(v) : v;
        }
      }
      const entry = UNITS[unit];
      if (!entry) return sendJson(req, res, 404, { error: `unknown unit: ${unit}` });
      try { return sendJson(req, res, 200, await entry.fn(inputs || {})); }
      catch (err) { return sendJson(req, res, 500, { error: String(err?.message || err) }); }
    }
    if (pathname === "/mcp" && req.method === "POST") {
      const { id, method, params } = await readJson(req);
      if (method === "tools/list") {
        return sendJson(req, res, 200, { jsonrpc: "2.0", id, result: { tools: Object.entries(UNITS).map(([name, info]) => ({ name, description: info.desc, inputSchema: info.schema })) } });
      }
      if (method === "tools/call") {
        const entry = UNITS[params?.name];
        if (!entry) return sendJson(req, res, 200, { jsonrpc: "2.0", id, error: { code: -32601, message: "unknown tool" } });
        try {
          const out = await entry.fn(params?.arguments || {});
          return sendJson(req, res, 200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out) }] } });
        } catch (err) {
          return sendJson(req, res, 200, { jsonrpc: "2.0", id, error: { code: -32000, message: String(err?.message || err) } });
        }
      }
      if (method === "resources/list") {
        return sendJson(req, res, 200, {
          jsonrpc: "2.0", id, result: {
            resources: [
              { uri: "eidola://invariant-chess/capabilities", name: "Workstation Capabilities", mimeType: "application/json" },
              { uri: "eidola://invariant-chess/regime-ledger", name: "Regime & Anti-Smuggling Ledger", mimeType: "text/markdown" },
            ],
          },
        });
      }
      if (method === "resources/read") {
        const uri = params?.uri || "";
        if (uri === "eidola://invariant-chess/regime-ledger") {
          const md = fs.readFileSync(path.join(ROOT, "REGIME_AND_PROVENANCE_LEDGER.md"), "utf8");
          return sendJson(req, res, 200, { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "text/markdown", text: md }] } });
        }
        const caps = await UNITS.server_capabilities.fn();
        return sendJson(req, res, 200, { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(caps) }] } });
      }
      return sendJson(req, res, 200, { jsonrpc: "2.0", id, result: {} });
    }

    // Static file serving with strict root confinement
    let rel = pathname === "/" || pathname === "/app" || pathname === "/app/"
      ? "app/invariant_eidola_workstation.html"
      : pathname.replace(/^\/+/, "");
    const target = path.resolve(ROOT, rel);
    if (!target.startsWith(ROOT + path.sep) && target !== ROOT) {
      return sendJson(req, res, 403, { error: "forbidden" });
    }
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { "content-type": MIME[ext] || "application/octet-stream", ...cors(req) });
      return fs.createReadStream(target).pipe(res);
    }
    return sendJson(req, res, 404, { error: "not found" });
  });
}

function cleanup() {
  if (sfProc) { try { sfProc.kill("SIGTERM"); } catch { /* ignore */ } sfProc = null; }
}
process.on("SIGINT", () => { cleanup(); process.exit(0); });
process.on("SIGTERM", () => { cleanup(); process.exit(0); });

if (SELF_TEST) {
  const srv = createServer();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const htmlRes = await fetch(`${base}/`);
    if (htmlRes.status !== 200) throw new Error(`GET / returned ${htmlRes.status}`);
    const htmlText = await htmlRes.text();
    if (!htmlText.includes("Eidola")) throw new Error("Missing Eidola marker in HTML");

    const unitsRes = await (await fetch(`${base}/eidola/units`)).json();
    if (!unitsRes.units?.length || unitsRes.units.length < 5) throw new Error("Expected >=5 /eidola/units");

    const caps = await (await fetch(`${base}/eidola/eval`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "server_capabilities", inputs: {} }),
    })).json();

    const sf = await (await fetch(`${base}/eidola/eval`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "stockfish_uci_eval", inputs: { fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", multiPv: 3, depth: 8 } }),
    })).json();

    const sfGet = await (await fetch(`${base}/eidola/eval?unit=stockfish_uci_eval&fen=${encodeURIComponent("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")}&multiPv=3&depth=8`)).json();
    if (sf.available && !sfGet.available) throw new Error("GET /eidola/eval stockfish_uci_eval failed");

    const v2 = await (await fetch(`${base}/eidola/eval`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "notree_v2_eval", inputs: { fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" } }),
    })).json();
    if (!v2.bestMove) throw new Error("notree_v2_eval returned no bestMove");

    const mcpTools = await (await fetch(`${base}/mcp`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })).json();
    if (mcpTools.result?.tools?.length !== 5) throw new Error("Expected 5 MCP tools");

    console.log(`SERVER SELF-TEST OK: HTML=200 | units=${unitsRes.units.length} | sf16=${sf.available ? sf.bestMove + " (d" + sf.depth + ", " + sf.pvs.length + " PV)" : "absent"} | notree_v2=${v2.bestMove} (ρ=${v2.rho.toFixed(4)}) | mcp=5 tools | bin=${caps.stockfish ? "stockfish16" : "fallback"}`);
  } finally {
    cleanup();
    srv.close();
  }
} else {
  const srv = createServer();
  srv.listen(PORT, "0.0.0.0", () => {
    console.log(`Eidola · Invariant Chess Workstation server listening at http://localhost:${PORT}/`);
    console.log(`  Stockfish 16 UCI: ${SF_BIN || "not found (will fall back to Lichess Cloud / MicroAB D3)"}`);
    console.log(`  MCP Endpoint:     http://localhost:${PORT}/mcp`);
  });
}
