#!/usr/bin/env node
// lichess_bot_bridge.mjs
// Zero-dependency Node.js 22 Lichess Bot API NDJSON streaming bridge
// for the Invariant-Vector-NCA 1.0 UCI engine (native C++20 or pure JS).

import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseArgs(argv) {
  const opts = {
    baseUrl: process.env.LICHESS_BASE_URL || "https://lichess.org",
    engine: process.env.UCI_ENGINE_PATH || path.join(__dirname, "uci_invariant_engine.mjs"),
    jsOnly: false,
    mode: "2ply",
    speeds: ["bullet", "blitz", "rapid", "classical"],
    rated: "any", // "true" | "false" | "any"
    maxGames: 1,
    announce: true,
    selfTest: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base-url" && argv[i + 1]) opts.baseUrl = argv[++i].replace(/\/+$/, "");
    else if (a === "--engine" && argv[i + 1]) opts.engine = argv[++i];
    else if (a === "--js-only") opts.jsOnly = true;
    else if (a === "--mode" && argv[i + 1]) opts.mode = argv[++i];
    else if (a === "--speeds" && argv[i + 1]) opts.speeds = argv[++i].split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    else if (a === "--rated" && argv[i + 1]) opts.rated = argv[++i].toLowerCase();
    else if (a === "--max-games" && argv[i + 1]) opts.maxGames = Math.max(1, parseInt(argv[++i], 10) || 1);
    else if (a === "--announce" && argv[i + 1]) opts.announce = argv[++i].toLowerCase() !== "false";
    else if (a === "--self-test") opts.selfTest = true;
    else if (a === "--help" || a === "-h") {
      console.log(
        "Usage: LICHESS_BOT_TOKEN=... node lichess_bot_bridge.mjs [options]\n" +
        "  --base-url URL        Lichess API base URL (default: https://lichess.org)\n" +
        "  --engine PATH         Path to UCI binary or .mjs engine\n" +
        "  --js-only             Pass --js-only when using .mjs engine\n" +
        "  --mode MODE           1ply | 2ply | 3ply-selective (default: 2ply)\n" +
        "  --speeds LIST         Comma-separated speeds (default: bullet,blitz,rapid,classical)\n" +
        "  --rated true|false    Filter rated/casual challenges (default: any)\n" +
        "  --max-games N         Max concurrent games (default: 1)\n" +
        "  --announce true|false Post NCA telemetry in chat on turn 1 (default: true)\n" +
        "  --self-test           Run ephemeral local mock-Lichess NDJSON verification"
      );
      process.exit(0);
    }
  }
  return opts;
}

// ============================================================================
// Persistent UCI Engine Subprocess Client
// ============================================================================
class UciClient {
  constructor(enginePath, { mode = "2ply", jsOnly = false } = {}) {
    this.enginePath = enginePath;
    this.mode = mode;
    this.jsOnly = jsOnly;
    this.proc = null;
    this.waiters = [];
    this.lastTelemetry = "";
    this.closed = false;
  }

  async start() {
    const isScript = /\.(mjs|js|cjs)$/i.test(this.enginePath);
    const cmd = isScript ? process.execPath : this.enginePath;
    const args = isScript
      ? [this.enginePath, ...(this.jsOnly ? ["--js-only"] : [])]
      : [];
    this.proc = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    const rl = readline.createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      if (trimmed.startsWith("info string ") && trimmed.includes("trauma=")) {
        this.lastTelemetry = trimmed.slice("info string ".length);
      }
      for (let i = 0; i < this.waiters.length; i++) {
        const w = this.waiters[i];
        if (w.match(trimmed)) {
          this.waiters.splice(i, 1);
          w.resolve(trimmed);
          break;
        }
      }
    });
    this.proc.on("exit", (code) => {
      this.closed = true;
      const err = new Error(`UCI engine exited with code ${code}`);
      while (this.waiters.length) {
        const w = this.waiters.shift();
        w.reject(err);
      }
    });

    this.send("uci");
    await this.waitFor((l) => l === "uciok", 5000);
    this.send(`setoption name Mode value ${this.mode}`);
    this.send("isready");
    await this.waitFor((l) => l === "readyok", 5000);
  }

  send(cmd) {
    if (!this.closed && this.proc && this.proc.stdin.writable) {
      this.proc.stdin.write(cmd + "\n");
    }
  }

  waitFor(match, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(entry);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error(`UCI timeout after ${timeoutMs}ms`));
      }, timeoutMs);
      const entry = {
        match,
        resolve: (val) => { clearTimeout(timer); resolve(val); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      };
      this.waiters.push(entry);
    });
  }

  async bestMove({ initialFen, moves, wtime, btime, winc, binc }) {
    this.lastTelemetry = "";
    const posCmd = !initialFen || initialFen === "startpos"
      ? (moves.length ? `position startpos moves ${moves.join(" ")}` : "position startpos")
      : (moves.length ? `position fen ${initialFen} moves ${moves.join(" ")}` : `position fen ${initialFen}`);
    this.send(posCmd);
    const goParts = ["go"];
    if (Number.isFinite(wtime) && wtime > 0) goParts.push("wtime", String(Math.floor(wtime)));
    if (Number.isFinite(btime) && btime > 0) goParts.push("btime", String(Math.floor(btime)));
    if (Number.isFinite(winc) && winc >= 0) goParts.push("winc", String(Math.floor(winc)));
    if (Number.isFinite(binc) && binc >= 0) goParts.push("binc", String(Math.floor(binc)));
    if (goParts.length === 1) goParts.push("movetime", "500");
    this.send(goParts.join(" "));
    const line = await this.waitFor((l) => l.startsWith("bestmove "), 30000);
    const mv = line.split(/\s+/)[1] || "0000";
    return { move: mv, telemetry: this.lastTelemetry };
  }

  quit() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.send("quit");
    } catch {
      // ignore
    }
    setTimeout(() => {
      if (this.proc && !this.proc.killed) {
        try { this.proc.kill("SIGTERM"); } catch { /* ignore */ }
      }
    }, 200).unref();
  }
}

// ============================================================================
// NDJSON Streaming Helper (chunk-boundary safe)
// ============================================================================
async function streamNdjson(url, { token, signal, onObject }) {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/x-ndjson",
    },
    signal,
  });
  if (!res.ok) {
    throw new Error(`NDJSON HTTP ${res.status} for ${url}`);
  }
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      await onObject(obj);
    }
  }
  const tail = (buf + decoder.decode()).trim();
  if (tail) {
    try {
      await onObject(JSON.parse(tail));
    } catch {
      // ignore trailing partial
    }
  }
}

async function apiPost(url, { token, body, contentType = "application/json" }) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = contentType;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`POST ${url} failed: HTTP ${res.status} ${txt}`);
  }
  return res;
}

// ============================================================================
// Bridge Daemon
// ============================================================================
async function runBridge(opts, token, { stopSignal = null, onLog = console.log, stopAfterGames = 0 } = {}) {
  const activeGames = new Map();
  let finishedGames = 0;
  let botId = null;

  const ac = new AbortController();
  const onExternalAbort = () => ac.abort();
  if (stopSignal) stopSignal.addEventListener("abort", onExternalAbort, { once: true });

  // Fetch bot account id
  try {
    const res = await fetch(`${opts.baseUrl}/api/account`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: ac.signal,
    });
    if (res.ok) {
      const acc = await res.json();
      botId = acc.id || acc.username?.toLowerCase() || null;
      onLog(`[bridge] Authenticated as bot '${botId}' (${opts.baseUrl})`);
    }
  } catch (err) {
    if (ac.signal.aborted) return;
    onLog(`[bridge] Warning: /api/account lookup failed (${err.message}); will infer color from gameFull.`);
  }

  function shouldAcceptChallenge(ch) {
    if (activeGames.size >= opts.maxGames) return { ok: false, reason: "later" };
    const variant = ch.variant?.key || "standard";
    if (variant !== "standard") return { ok: false, reason: "variant" };
    const speed = (ch.speed || "").toLowerCase();
    if (speed && !opts.speeds.includes(speed)) return { ok: false, reason: "timeControl" };
    if (opts.rated === "true" && !ch.rated) return { ok: false, reason: "rated" };
    if (opts.rated === "false" && ch.rated) return { ok: false, reason: "casual" };
    return { ok: true };
  }

  async function playGame(gameId) {
    if (activeGames.has(gameId)) return;
    const gameAc = new AbortController();
    const uci = new UciClient(opts.engine, { mode: opts.mode, jsOnly: opts.jsOnly });
    activeGames.set(gameId, { gameAc, uci });

    let myColor = null;
    let initialFen = "startpos";
    let startIsWhite = true;
    let announced = false;
    let lastHandledMoveCount = -1;

    const onParentAbort = () => gameAc.abort();
    ac.signal.addEventListener("abort", onParentAbort, { once: true });

    try {
      await uci.start();
      onLog(`[game ${gameId}] UCI engine ready (mode=${opts.mode})`);

      const handleState = async (state) => {
        if (!state || state.status !== "started" || !myColor) return;
        const moves = state.moves ? state.moves.trim().split(/\s+/).filter(Boolean) : [];
        if (moves.length === lastHandledMoveCount) return;

        const whiteToMove = startIsWhite ? (moves.length % 2 === 0) : (moves.length % 2 === 1);
        const myTurn = (myColor === "white" && whiteToMove) || (myColor === "black" && !whiteToMove);
        if (!myTurn) return;

        lastHandledMoveCount = moves.length;
        const { move, telemetry } = await uci.bestMove({
          initialFen,
          moves,
          wtime: state.wtime,
          btime: state.btime,
          winc: state.winc,
          binc: state.binc,
        });

        if (!move || move === "0000") {
          onLog(`[game ${gameId}] No legal move returned (status=${state.status})`);
          return;
        }

        if (opts.announce && !announced) {
          announced = true;
          const msg = telemetry
            ? `Invariant-Vector-NCA 1.0 (684p Z2 automaton) | ${telemetry}`
            : `Invariant-Vector-NCA 1.0 (684p Z2 automaton) | mode=${opts.mode}`;
          apiPost(`${opts.baseUrl}/api/bot/game/${gameId}/chat`, {
            token,
            body: new URLSearchParams({ room: "player", text: msg }).toString(),
            contentType: "application/x-www-form-urlencoded",
          }).catch((e) => onLog(`[game ${gameId}] chat error: ${e.message}`));
        }

        await apiPost(`${opts.baseUrl}/api/bot/game/${gameId}/move/${move}`, { token });
        onLog(`[game ${gameId}] Played ${move}${telemetry ? ` (${telemetry})` : ""}`);
      };

      await streamNdjson(`${opts.baseUrl}/api/bot/game/stream/${gameId}`, {
        token,
        signal: gameAc.signal,
        onObject: async (evt) => {
          if (evt.type === "gameFull") {
            initialFen = evt.initialFen || "startpos";
            if (initialFen !== "startpos") {
              const fParts = initialFen.split(/\s+/);
              startIsWhite = fParts[1] !== "b";
            } else {
              startIsWhite = true;
            }
            const wId = (evt.white?.id || evt.white?.name || "").toLowerCase();
            const bId = (evt.black?.id || evt.black?.name || "").toLowerCase();
            if (botId && wId === botId) myColor = "white";
            else if (botId && bId === botId) myColor = "black";
            else myColor = wId ? "black" : "white";
            onLog(`[game ${gameId}] Started as ${myColor} (initialFen=${initialFen})`);
            await handleState(evt.state);
          } else if (evt.type === "gameState") {
            await handleState(evt);
          } else if (evt.type === "gameFinish" || evt.type === "aborted") {
            gameAc.abort();
          }
        },
      });
    } catch (err) {
      if (!gameAc.signal.aborted) {
        onLog(`[game ${gameId}] stream error: ${err.message}`);
      }
    } finally {
      ac.signal.removeEventListener("abort", onParentAbort);
      uci.quit();
      activeGames.delete(gameId);
      finishedGames++;
      onLog(`[game ${gameId}] Closed.`);
      if (stopAfterGames > 0 && finishedGames >= stopAfterGames) {
        ac.abort();
      }
    }
  }

  let backoffMs = 1000;
  while (!ac.signal.aborted) {
    try {
      await streamNdjson(`${opts.baseUrl}/api/stream/event`, {
        token,
        signal: ac.signal,
        onObject: async (evt) => {
          backoffMs = 1000;
          if (evt.type === "challenge" && evt.challenge) {
            const ch = evt.challenge;
            const dec = shouldAcceptChallenge(ch);
            if (dec.ok) {
              await apiPost(`${opts.baseUrl}/api/bot/challenge/${ch.id}/accept`, { token });
              onLog(`[bridge] Accepted challenge ${ch.id} (${ch.speed}, rated=${!!ch.rated})`);
            } else {
              await apiPost(`${opts.baseUrl}/api/bot/challenge/${ch.id}/decline`, {
                token,
                body: JSON.stringify({ reason: dec.reason }),
              });
              onLog(`[bridge] Declined challenge ${ch.id} (reason=${dec.reason})`);
            }
          } else if (evt.type === "gameStart" && evt.game?.id) {
            playGame(evt.game.id).catch((e) => onLog(`[game] error: ${e.message}`));
          } else if (evt.type === "gameFinish" && evt.game?.id) {
            const g = activeGames.get(evt.game.id);
            if (g) g.gameAc.abort();
          }
        },
      });
      if (ac.signal.aborted) break;
    } catch (err) {
      if (ac.signal.aborted) break;
      onLog(`[bridge] Event stream dropped (${err.message}); retrying in ${backoffMs}ms`);
      await new Promise((r) => setTimeout(r, backoffMs));
      backoffMs = Math.min(30000, backoffMs * 2);
    }
  }

  // Wait briefly for active games to shut down cleanly
  for (const g of activeGames.values()) {
    g.gameAc.abort();
    g.uci.quit();
  }
  if (stopSignal) stopSignal.removeEventListener("abort", onExternalAbort);
  return { finishedGames };
}

// ============================================================================
// Built-in In-Process Mock Lichess NDJSON Self-Test
// ============================================================================
async function runSelfTest(opts) {
  const mockToken = "mock-local-selftest-token";
  const botUsername = "nca_test_bot";
  const gameId = "mockgame1";
  const whiteScript = ["e2e4", "g1f3", "f1c4"]; // White plays 3 moves, Black (our bot) replies 3 moves

  const recorded = {
    accepted: false,
    botMoves: [],
    chatMessages: [],
    finished: false,
  };

  let eventRes = null;
  let gameRes = null;
  let currentMoves = [];

  const sendNdjson = (res, obj) => {
    if (res && !res.writableEnded) {
      res.write(JSON.stringify(obj) + "\n");
    }
  };

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || "").split("?")[0];

    if (req.method === "GET" && urlPath === "/api/account") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: botUsername, username: botUsername }));
      return;
    }

    if (req.method === "GET" && urlPath === "/api/stream/event") {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      eventRes = res;
      sendNdjson(res, {
        type: "challenge",
        challenge: {
          id: "chal123",
          rated: false,
          speed: "blitz",
          variant: { key: "standard" },
        },
      });
      return;
    }

    if (req.method === "POST" && urlPath === "/api/bot/challenge/chal123/accept") {
      recorded.accepted = true;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      setTimeout(() => {
        sendNdjson(eventRes, { type: "gameStart", game: { id: gameId } });
      }, 20);
      return;
    }

    if (req.method === "GET" && urlPath === `/api/bot/game/stream/${gameId}`) {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      gameRes = res;
      currentMoves = [whiteScript[0]];
      sendNdjson(res, {
        type: "gameFull",
        id: gameId,
        initialFen: "startpos",
        white: { id: "mock_white", name: "MockWhite" },
        black: { id: botUsername, name: botUsername },
        state: {
          type: "gameState",
          moves: currentMoves.join(" "),
          wtime: 180000,
          btime: 180000,
          winc: 2000,
          binc: 2000,
          status: "started",
        },
      });
      return;
    }

    if (req.method === "POST" && urlPath === `/api/bot/game/${gameId}/chat`) {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        recorded.chatMessages.push(new URLSearchParams(body).get("text") || body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    const moveMatch = urlPath.match(new RegExp(`^/api/bot/game/${gameId}/move/([a-h][1-8][a-h][1-8][qrbn]?)$`));
    if (req.method === "POST" && moveMatch) {
      const botMove = moveMatch[1];
      recorded.botMoves.push(botMove);
      currentMoves.push(botMove);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));

      const nextWhiteIdx = recorded.botMoves.length;
      setTimeout(() => {
        if (nextWhiteIdx < whiteScript.length) {
          currentMoves.push(whiteScript[nextWhiteIdx]);
          sendNdjson(gameRes, {
            type: "gameState",
            moves: currentMoves.join(" "),
            wtime: 175000,
            btime: 175000,
            winc: 2000,
            binc: 2000,
            status: "started",
          });
        } else {
          recorded.finished = true;
          sendNdjson(gameRes, {
            type: "gameState",
            moves: currentMoves.join(" "),
            wtime: 170000,
            btime: 170000,
            winc: 2000,
            binc: 2000,
            status: "resign",
          });
          sendNdjson(eventRes, { type: "gameFinish", game: { id: gameId } });
          if (gameRes && !gameRes.writableEnded) gameRes.end();
        }
      }, 25);
      return;
    }

    res.writeHead(404);
    res.end("not found");
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const testOpts = {
    ...opts,
    baseUrl: `http://127.0.0.1:${port}`,
    rated: "any",
  };

  const guard = new AbortController();
  const timeout = setTimeout(() => guard.abort(), 20000);
  try {
    await runBridge(testOpts, mockToken, {
      stopSignal: guard.signal,
      stopAfterGames: 1,
    });
  } finally {
    clearTimeout(timeout);
    if (eventRes && !eventRes.writableEnded) eventRes.end();
    if (gameRes && !gameRes.writableEnded) gameRes.end();
    await new Promise((resolve) => server.close(resolve));
  }

  const ok =
    recorded.accepted &&
    recorded.botMoves.length === whiteScript.length &&
    recorded.finished &&
    (!opts.announce || recorded.chatMessages.length >= 1);

  if (!ok) {
    console.error("[self-test] FAILED:", JSON.stringify(recorded, null, 2));
    process.exit(1);
  }
  console.log(
    `[self-test] PASS engine=${path.basename(opts.engine)} jsOnly=${opts.jsOnly} mode=${opts.mode} ` +
    `accepted=${recorded.accepted} botMoves=[${recorded.botMoves.join(",")}] chatCount=${recorded.chatMessages.length}`
  );
  if (recorded.chatMessages[0]) console.log(`[self-test] Chat announce: ${recorded.chatMessages[0]}`);
}

// ============================================================================
// Entrypoint
// ============================================================================
const opts = parseArgs(process.argv.slice(2));
if (opts.selfTest) {
  runSelfTest(opts).catch((err) => {
    console.error("[self-test] ERROR:", err);
    process.exit(1);
  });
} else {
  const token = process.env.LICHESS_BOT_TOKEN;
  if (!token) {
    console.error("ERROR: LICHESS_BOT_TOKEN environment variable is required (never hardcode tokens).");
    process.exit(1);
  }
  const stopAc = new AbortController();
  process.on("SIGINT", () => {
    console.log("\n[bridge] SIGINT received, shutting down gracefully...");
    stopAc.abort();
  });
  process.on("SIGTERM", () => {
    console.log("\n[bridge] SIGTERM received, shutting down gracefully...");
    stopAc.abort();
  });
  runBridge(opts, token, { stopSignal: stopAc.signal }).catch((err) => {
    console.error("[bridge] Fatal:", err);
    process.exit(1);
  });
}
