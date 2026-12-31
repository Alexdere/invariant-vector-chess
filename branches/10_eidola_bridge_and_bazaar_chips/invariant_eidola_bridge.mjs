#!/usr/bin/env node
/**
 * invariant_eidola_bridge.mjs
 * Regime: [HOST / BRIDGE · EIDOLA INTEROP]
 *
 * Zero-dependency Node.js 22 HTTP bridge server connecting invariant-vector-chess
 * to Alexdere/eidola-unified_ag via Eidola's exact bridge contract:
 *   - CORS (incl. Access-Control-Allow-Private-Network for file:// Eidola HTML)
 *   - GET  /eidola/units
 *   - POST /eidola/eval
 *   - POST /mcp  (JSON-RPC 2.0: tools/list, tools/call, resources/list, resources/read)
 *
 * Exposes 5 units / MCP tools:
 *   - chess_0tree_eval        [CORE · 0-TREE]
 *   - chess_quotient_encode   [HOST / BRIDGE · EIDOLA INTEROP]
 *   - chess_quotient_decode   [HOST / BRIDGE · EIDOLA INTEROP]
 *   - chess_intron_teach      [CORE + ASSOCIATIVE MEMORY · 0-TREE]
 *   - chess_intron_query      [CORE + ASSOCIATIVE MEMORY · 0-TREE]
 *
 * Exposes 3 MCP resources:
 *   - eidola://invariant-chess/regime-ledger
 *   - eidola://invariant-chess/eight-laws-map
 *   - eidola://invariant-chess/intron-stats
 *
 * Usage:
 *   node invariant_eidola_bridge.mjs              # listens on PORT (default 4101)
 *   node invariant_eidola_bridge.mjs --self-test  # binds port 0, verifies all routes, exits 0
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  encodeFENToQuotientURL,
  decodeQuotientURLToFEN,
  bitStatsForFEN,
} from "../03_quotient_url_and_living_audio_lab/quotient_url_codec.mjs";
import { eval684pZeroTree } from "./pure_chess_core.mjs";
import { HermioneStructuralIntronStore } from "./hermione_structural_introns.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

const EIGHT_LAWS_MAP = [
  { law: "1. Boundary", eidola: "Unit = boundary + interior; ports only", chess: "Local cell stencil ports (Moore + ray + curl only)" },
  { law: "2. Closure", eidola: "Graph + boundary is itself a unit/1", chess: "64-square board lattice packaged as 1 pure unit/1 leaf" },
  { law: "3. Identity", eidola: "CVE/1 SHA-256 content address", chess: "Lossless BigInt Z2 Quotient URL orbit token" },
  { law: "4. Authority", eidola: "No composite binds a power", chess: "Zero powers ([]) in pure js/sandbox-1 leaves; zero tree/IO" },
  { law: "5. Novelty", eidola: "Values come from inputs, constants, or ticks", chess: "Every trauma/rho/move comes strictly from (fen, ticks)" },
  { law: "6. Demand", eidola: "Runs when stale and alive", chess: "Bounded horizon K relaxes only immediate legal candidates" },
  { law: "7. Frame", eidola: "Conversions agree around every loop", chess: "Z2 canonical white-to-move orientation symmetry" },
  { law: "8. Gauge", eidola: "Presentation is not content (◇ still)", chess: "SVG board heat-tint / UI layout never changes trauma or rho" },
];

export function createBridgeServer() {
  const intronStore = new HermioneStructuralIntronStore();

  const UNITS = {
    chess_0tree_eval: {
      description: "[CORE · 0-TREE] Evaluate a FEN with the exact 684p Z2-invariant NCA (0 lookahead plies).",
      regime: "[CORE · 0-TREE]",
      inputSchema: {
        type: "object",
        properties: {
          fen: { type: "string", description: "Chess FEN string" },
          ticks: { type: "number", description: "NCA relaxation ticks (1..12, default 6)" },
        },
      },
      fn: (inp) => {
        const fen = String(inp?.fen || DEFAULT_FEN);
        const ticks = Math.max(1, Math.min(12, Math.round(Number(inp?.ticks ?? 6) || 6)));
        const res = eval684pZeroTree(fen, ticks);
        return { regime: "[CORE · 0-TREE]", ...res };
      },
    },
    chess_quotient_encode: {
      description: "[HOST / BRIDGE · EIDOLA INTEROP] Encode FEN into lossless BigInt Z2 Quotient URL token + bit stats.",
      regime: "[HOST / BRIDGE · EIDOLA INTEROP]",
      inputSchema: {
        type: "object",
        properties: {
          fen: { type: "string" },
          canonicalMirror: { type: "boolean" },
        },
      },
      fn: (inp) => {
        const fen = String(inp?.fen || DEFAULT_FEN);
        const canonicalMirror = Boolean(inp?.canonicalMirror);
        const stats = bitStatsForFEN(fen, { canonicalMirror });
        return { regime: "[HOST / BRIDGE · EIDOLA INTEROP]", ...stats };
      },
    },
    chess_quotient_decode: {
      description: "[HOST / BRIDGE · EIDOLA INTEROP] Decode Quotient URL token back to canonical 4-field FEN.",
      regime: "[HOST / BRIDGE · EIDOLA INTEROP]",
      inputSchema: {
        type: "object",
        required: ["token"],
        properties: {
          token: { type: "string" },
          canonicalMirror: { type: "boolean" },
        },
      },
      fn: (inp) => {
        const token = String(inp?.token || "");
        if (!token) throw new Error("Missing required input: token");
        const canonicalMirror = Boolean(inp?.canonicalMirror);
        const decodedFen = decodeQuotientURLToFEN(token, { canonicalMirror });
        const roundTripToken = encodeFENToQuotientURL(decodedFen, { canonicalMirror });
        return {
          regime: "[HOST / BRIDGE · EIDOLA INTEROP]",
          token,
          decodedFen,
          roundTripExact: roundTripToken === token,
        };
      },
    },
    chess_intron_teach: {
      description: "[CORE + ASSOCIATIVE MEMORY · 0-TREE] Teach Clerk + Cortex Structural Intron about a trap move.",
      regime: "[CORE + ASSOCIATIVE MEMORY · 0-TREE]",
      inputSchema: {
        type: "object",
        required: ["fen", "trapMove"],
        properties: {
          fen: { type: "string" },
          trapMove: { type: "string" },
          trapType: { type: "string" },
          label: { type: "string" },
        },
      },
      fn: (inp) => {
        const fen = String(inp?.fen || "");
        const trapMove = String(inp?.trapMove || "");
        const res = intronStore.teachTrap({
          fen,
          trapMove,
          trapType: String(inp?.trapType || "tactical_trap"),
          label: String(inp?.label || ""),
        });
        return {
          regime: "[CORE + ASSOCIATIVE MEMORY · 0-TREE]",
          ...res,
          summary: intronStore.summary(),
        };
      },
    },
    chess_intron_query: {
      description: "[CORE + ASSOCIATIVE MEMORY · 0-TREE] Query Clerk (exact Zobrist) + Cortex (Hermione intron) for a candidate move.",
      regime: "[CORE + ASSOCIATIVE MEMORY · 0-TREE]",
      inputSchema: {
        type: "object",
        required: ["fen", "move"],
        properties: {
          fen: { type: "string" },
          move: { type: "string" },
        },
      },
      fn: (inp) => {
        const fen = String(inp?.fen || "");
        const move = String(inp?.move || "");
        const res = intronStore.scoreCandidateMove(fen, move);
        return {
          regime: "[CORE + ASSOCIATIVE MEMORY · 0-TREE]",
          honestyNote: "Local motif similarity cannot guarantee global tactical validity (see non-local blocker phantom-scar rate).",
          ...res,
        };
      },
    },
  };

  function readResource(uri) {
    if (uri === "eidola://invariant-chess/regime-ledger") {
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify({
          regimes: {
            "CVE/1 · Bazaar recipes · eidola-explain/1 · /eidola/eval · /mcp": "[HOST / BRIDGE · EIDOLA INTEROP]",
            "684p pure js/sandbox-1 chess evaluator": "[CORE · 0-TREE]",
            "Hermione Clerk/Cortex Structural Introns": "[CORE + ASSOCIATIVE MEMORY · 0-TREE]",
          },
          notes: [
            "684p leaf executes 0 lookahead plies beyond relaxing each legal immediate move for K ticks.",
            "Clerk-taught trap recall is explicitly separated from zero-prior field intelligence.",
          ],
        }, null, 2),
      };
    }
    if (uri === "eidola://invariant-chess/eight-laws-map") {
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify({ regime: "[HOST / BRIDGE · EIDOLA INTEROP]", mapping: EIGHT_LAWS_MAP }, null, 2),
      };
    }
    if (uri === "eidola://invariant-chess/intron-stats") {
      let bench = null;
      const benchPath = path.join(__dirname, "intron_benchmark_results.json");
      if (fs.existsSync(benchPath)) {
        try { bench = JSON.parse(fs.readFileSync(benchPath, "utf8")); } catch { /* ignore */ }
      }
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify({
          regime: "[CORE + ASSOCIATIVE MEMORY · 0-TREE]",
          liveStore: intronStore.summary(),
          benchmark: bench ? {
            dataset: bench.dataset,
            memoryFootprint: bench.memoryFootprint,
            phase1BeforeTeaching: bench.phase1BeforeTeaching,
            phase2AfterTeaching: bench.phase2AfterTeaching,
          } : null,
        }, null, 2),
      };
    }
    return null;
  }

  const RESOURCES = [
    { uri: "eidola://invariant-chess/regime-ledger", name: "Regime Ledger", description: "Explicit separation of [HOST / BRIDGE], [CORE · 0-TREE], and [CORE + ASSOCIATIVE MEMORY · 0-TREE]." },
    { uri: "eidola://invariant-chess/eight-laws-map", name: "Eight Laws Isomorphism Map", description: "Mapping between Eidola's Eight Laws and Bounded Invariant Vector Coherence." },
    { uri: "eidola://invariant-chess/intron-stats", name: "Hermione Intron Stats", description: "Live intron store footprint and verified benchmark Test A/B/C summary." },
  ];

  const cors = (req) => ({
    "access-control-allow-origin": req.headers.origin || "*",
    "access-control-allow-headers": req.headers["access-control-request-headers"] || "content-type,authorization,accept",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-private-network": "true",
  });

  const sendJson = (req, res, code, body) => {
    res.writeHead(code, { "content-type": "application/json; charset=utf-8", ...cors(req) });
    res.end(JSON.stringify(body));
  };

  const readBody = (req) =>
    new Promise((resolve) => {
      let data = "";
      req.on("data", (chunk) => { data += chunk; });
      req.on("end", () => {
        try { resolve(JSON.parse(data || "{}")); } catch { resolve({}); }
      });
    });

  return http.createServer(async (req, res) => {
    const pathname = (req.url || "/").split("?")[0];
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors(req));
      res.end();
      return;
    }

    if (pathname === "/eidola/units" && req.method === "GET") {
      return sendJson(req, res, 200, {
        regime: "[HOST / BRIDGE · EIDOLA INTEROP]",
        units: Object.entries(UNITS).map(([name, u]) => ({
          name,
          description: u.description,
          regime: u.regime,
          inputSchema: u.inputSchema,
        })),
      });
    }

    if (pathname === "/eidola/eval" && req.method === "POST") {
      const { unit, inputs } = await readBody(req);
      const entry = UNITS[unit];
      if (!entry) return sendJson(req, res, 404, { error: `unknown unit: ${unit}` });
      try {
        return sendJson(req, res, 200, await entry.fn(inputs || {}));
      } catch (err) {
        return sendJson(req, res, 400, { error: err?.message || String(err) });
      }
    }

    if (pathname === "/mcp" && req.method === "POST") {
      const { id, method, params } = await readBody(req);
      if (method === "tools/list") {
        return sendJson(req, res, 200, {
          jsonrpc: "2.0",
          id,
          result: {
            tools: Object.entries(UNITS).map(([name, u]) => ({
              name,
              description: u.description,
              inputSchema: u.inputSchema,
            })),
          },
        });
      }
      if (method === "tools/call") {
        const entry = UNITS[params?.name];
        if (!entry) {
          return sendJson(req, res, 200, {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `unknown tool: ${params?.name}` },
          });
        }
        try {
          const val = await entry.fn(params?.arguments || {});
          return sendJson(req, res, 200, {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify(val) }] },
          });
        } catch (err) {
          return sendJson(req, res, 200, {
            jsonrpc: "2.0",
            id,
            error: { code: -32000, message: err?.message || String(err) },
          });
        }
      }
      if (method === "resources/list") {
        return sendJson(req, res, 200, {
          jsonrpc: "2.0",
          id,
          result: { resources: RESOURCES },
        });
      }
      if (method === "resources/read") {
        const content = readResource(String(params?.uri || ""));
        if (!content) {
          return sendJson(req, res, 200, {
            jsonrpc: "2.0",
            id,
            error: { code: -32002, message: `unknown resource: ${params?.uri}` },
          });
        }
        return sendJson(req, res, 200, {
          jsonrpc: "2.0",
          id,
          result: { contents: [content] },
        });
      }
      return sendJson(req, res, 200, {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `unsupported method: ${method}` },
      });
    }

    sendJson(req, res, 404, { error: "not found" });
  });
}

async function runSelfTest() {
  const srv = createBridgeServer();
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const addr = srv.address();
  const base = `http://127.0.0.1:${addr.port}`;
  try {
    const assert = (cond, msg) => { if (!cond) throw new Error("Self-test failed: " + msg); };

    // 1. GET /eidola/units
    const unitsRes = await fetch(`${base}/eidola/units`);
    assert(unitsRes.ok && unitsRes.headers.get("access-control-allow-origin") === "*", "GET /eidola/units + CORS");
    const unitsData = await unitsRes.json();
    assert(Array.isArray(unitsData.units) && unitsData.units.length === 5, "Expected 5 /eidola/units");

    // 2. POST /eidola/eval chess_0tree_eval
    const evalRes = await fetch(`${base}/eidola/eval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "chess_0tree_eval", inputs: { fen: DEFAULT_FEN, ticks: 6 } }),
    });
    const evalData = await evalRes.json();
    assert(evalRes.ok && typeof evalData.bestMove === "string" && evalData.legalCount === 20, "chess_0tree_eval valid");

    // 3. Encode / decode round-trip via /eidola/eval
    const encData = await (await fetch(`${base}/eidola/eval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "chess_quotient_encode", inputs: { fen: DEFAULT_FEN } }),
    })).json();
    assert(typeof encData.token === "string" && encData.exactBits > 0, "chess_quotient_encode valid");

    const decData = await (await fetch(`${base}/eidola/eval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "chess_quotient_decode", inputs: { token: encData.token } }),
    })).json();
    assert(decData.roundTripExact === true, "chess_quotient_decode exact round-trip");

    // 4. Intron teach & query via /eidola/eval
    const trapFen = "6k1/pp3ppp/8/8/8/8/P4PPP/3R2K1 b - - 0 1";
    const teachData = await (await fetch(`${base}/eidola/eval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "chess_intron_teach", inputs: { fen: trapFen, trapMove: "b7b6", trapType: "back_rank_mate" } }),
    })).json();
    assert(teachData.id && teachData.byteFootprint === 1312, "chess_intron_teach valid");

    const queryData = await (await fetch(`${base}/eidola/eval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "chess_intron_query", inputs: { fen: "6k1/pp3ppp/8/8/8/P7/5PPP/3R2K1 b - - 0 1", move: "b7b6" } }),
    })).json();
    assert(queryData.clerkHit === false && queryData.cortexFlag === true, "chess_intron_query transfers across flank shift");

    // 5. MCP tools/list, tools/call, resources/list, resources/read
    const mcpRpc = async (method, params = {}, id = 1) =>
      (await fetch(`${base}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      })).json();

    const tList = await mcpRpc("tools/list", {}, 1);
    assert(tList.result?.tools?.length === 5, "MCP tools/list returned 5 tools");

    const tCall = await mcpRpc("tools/call", { name: "chess_0tree_eval", arguments: { fen: DEFAULT_FEN, ticks: 4 } }, 2);
    const parsedCall = JSON.parse(tCall.result?.content?.[0]?.text || "{}");
    assert(typeof parsedCall.bestMove === "string", "MCP tools/call valid");

    const rList = await mcpRpc("resources/list", {}, 3);
    assert(rList.result?.resources?.length === 3, "MCP resources/list returned 3 resources");

    const rRead = await mcpRpc("resources/read", { uri: "eidola://invariant-chess/eight-laws-map" }, 4);
    const parsedRes = JSON.parse(rRead.result?.contents?.[0]?.text || "{}");
    assert(parsedRes.mapping?.length === 8, "MCP resources/read eight-laws-map valid");

    console.log(
      `BRIDGE SELF-TEST OK: 5 /eidola/units | eval bestMove=${evalData.bestMove} (${evalData.legalCount} legal) | ` +
      `codec=${encData.tokenChars}ch/${encData.exactBits}b exact | intron transfer cos=${queryData.cosine} | ` +
      `MCP 5 tools & 3 resources verified`
    );
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--self-test")) {
    runSelfTest().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  } else {
    const port = Number(process.env.PORT || 4101);
    const srv = createBridgeServer();
    srv.listen(port, () => {
      console.log(`Invariant-Vector-Chess <-> Eidola Bridge listening on http://localhost:${port} (/eidola/* & /mcp)`);
    });
  }
}
