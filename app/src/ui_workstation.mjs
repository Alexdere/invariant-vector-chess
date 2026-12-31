/**
 * ui_workstation.mjs
 * Native Eidola · Invariant Chess Workstation UI Controller
 *
 * Strictly enforces Eidola Law 8 (Gauge Invariance):
 *   - CONTENT (in graphHash): board FEN, move history, taught scars, window list/variants/pin
 *   - GAUGE   (◇ still):     layout mode (tile/free/superpose), window x/y/w/h/z, overlays,
 *                            board flip, tick animation index t, active drawer, notepad text
 *   - SECRETS (localStorage["eidola/keys/1"]): Lichess Bot API token (never in graphHash)
 */

import { createEidolaSession, computeSigmaHash } from "./eidola_kernel.mjs";
import {
  STARTPOS_FEN, VARIANTS, VARIANT_MAP, CURATED_POSITIONS,
  parseFEN, stateToFEN, genLegalMoves, applyMove, moveToUci, moveToSan,
  getGameStatus, encodeTokenMetrics, evaluateVariant,
} from "./engines_all_variants.mjs";
import {
  renderBoardSvg, buildExportSnapshotSvg, downloadBlobFile, exportBoardAsPng,
} from "./board_svg_renderer.mjs";
import {
  ECOSYSTEM_HUB, loadLichessToken, saveLichessToken,
  probeLocalBridge, queryLocalStockfish, queryLichessCloudEval,
  queryLichessMasters, queryLichessDB, querySyzygy7p, checkLichessBotAccount,
  countPiecesOnFen, playFieldChord,
} from "./apis_and_ladder.mjs";

const NOTES_KEY = "eidola/chess/notepad/1";
const TICK_NARRATION = [
  "t=0 · Piece charges & King polarity injected",
  "t=1 · First ortho/diag ray sweep & Moore hop",
  "t=2 · Cross-board slides reach outer wings",
  "t=3 · Pawn-wall reflections & shear curls form",
  "t=4 · Contractive damping erases dead-end echo",
  "t=5 · Global equilibrium basin locks in",
  "t=6 · Contractive fixed point (v* reached)",
];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function defaultIntronSeeds() {
  return (typeof window !== "undefined" && window.__IVC_GENOMES__?.intron_seeds)
    ? window.__IVC_GENOMES__.intron_seeds
    : [];
}

export function mountWorkstation(rootEl) {
  // ---- Content State (drives CVE/1 graphHash) ----
  const initialContent = {
    fen: STARTPOS_FEN,
    history: [], // [{ uci, san, fenAfter }]
    scars: defaultIntronSeeds(),
    windows: [
      { id: 1, variantId: "notree_v2", pinnedFen: null },
      { id: 2, variantId: "stockfish_16", pinnedFen: null },
    ],
  };
  const session = createEidolaSession(initialContent);

  // ---- Gauge / Presentation State (◇ still — never enters graphHash) ----
  const gauge = {
    layoutMode: "tile", // "tile" | "free" | "superpose"
    flipped: false,
    showSeam: true,
    railOpen: true,
    activeDrawer: null, // null | "hub" | "apis" | "notepad"
    tickT: 6,
    maxTicks: 6,
    autoAnimate: false,
    tickPlaying: false,
    tickTimer: null,
    selectedSq: -1,
    focusedWinId: 1,
    sculptMode: false,
    sculptPiece: 0, // 0=erase, 1..6 white, -1..-6 black
    audioOn: false,
    playMode: "human", // "human" | "vs_engine" | "arena"
    humanSide: 1,
    arenaRunning: false,
    arenaTimer: null,
    arenaWhite: "notree_v2",
    arenaBlack: "v1_684p",
    arenaDelayMs: 650,
    superA: 1,
    superB: 2,
    overlays: { 1: "vectors", 2: "trauma", 3: "curl", 4: "wall" },
    winGeom: {
      1: { x: 18, y: 18, w: 500, h: 495, z: 2 },
      2: { x: 534, y: 24, w: 500, h: 495, z: 3 },
      3: { x: 120, y: 92, w: 460, h: 470, z: 4 },
      4: { x: 420, y: 120, w: 460, h: 470, z: 5 },
    },
    zTop: 10,
    notepad: "",
  };
  try { gauge.notepad = localStorage.getItem(NOTES_KEY) || "# Eidola Invariant Chess — Field Notes\n\nUse **+ Stamp Current Board** to capture FEN, `#q=`, and live comparisons without moving `graphHash` (`◇ still`).\n"; } catch { /* ignore */ }

  // ---- Runtime Caches (outside content) ----
  let nextWinId = 3;
  let winResults = {};
  let gameTimeline = []; // [{ ply, trauma, cp }]
  let bridgeInfo = { online: false, stockfish: false, nativeCpp: false };
  let apiState = { sf: null, masters: null, db: null, syzygy: null, tokenStatus: null, lastFen: "" };
  let apiSeq = 0;

  // ---- Toast ----
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  // ---- Shell HTML ----
  rootEl.innerHTML = `
  <div id="app">
    <header id="status-bar">
      <div class="sb-left">
        <span class="brand"><span class="brand-mark">◇</span>Eidola · Chess</span>
        <span class="hash-chip" id="hash-chip" title="CVE/1 content graph hash — Law 8 Gauge Invariant">
          <span id="hash-val">graph: —</span>
          <span id="gauge-badge" class="still">◇ still</span>
        </span>
        <button class="nav-btn" id="btn-rail" title="Toggle Game & Position Rail">◧ Rail</button>
      </div>
      <div class="sb-mid">
        <div class="seg" id="layout-seg" title="Window layout (Law 8 gauge-only)">
          <button data-mode="tile" class="on">⊞ Tile</button>
          <button data-mode="free">⧉ Overlap</button>
          <button data-mode="superpose">⊕ Diff</button>
        </div>
        <button class="nav-btn" id="btn-add-win">+ Win <span id="win-count-lbl" class="mono">(2/4)</span></button>
        <button class="nav-btn" id="btn-undo" title="Undo content edit">↶</button>
        <button class="nav-btn" id="btn-redo" title="Redo content edit">↷</button>
      </div>
      <div class="sb-right">
        <button class="nav-btn" id="btn-export-svg" title="Export crisp vector SVG snapshot">📷 SVG</button>
        <button class="nav-btn" id="btn-export-png" title="Export high-res PNG snapshot">PNG</button>
        <span class="sep"></span>
        <button class="nav-btn" id="btn-drawer-apis">⚡ APIs</button>
        <button class="nav-btn" id="btn-drawer-notepad">✎ Notes</button>
        <button class="nav-btn pri" id="btn-drawer-hub">☰ Hub</button>
      </div>
    </header>

    <div id="control-strip">
      <div class="ctrl-group">
        <span class="lbl-tiny">No-Tree Thinking</span>
        <button class="btn-sm" id="btn-tick-play">▶ Animate</button>
        <div class="tick-box">
          <input type="range" id="tick-slider" min="0" max="6" step="1" value="6"/>
          <span class="tick-readout" id="tick-readout">t = 6/6</span>
        </div>
        <select class="mini-select" id="tick-max-sel" title="Relaxation horizon ticks K">
          <option value="6" selected>K=6 (std)</option>
          <option value="9">K=9</option>
          <option value="12">K=12</option>
        </select>
        <span id="tick-narration">${TICK_NARRATION[6]}</span>
      </div>
      <div class="ctrl-group">
        <label class="btn-sm" style="display:inline-flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" id="chk-auto-anim"/>Auto-relax</label>
        <button class="btn-sm" id="btn-flip">⇅ Flip</button>
        <button class="btn-sm on" id="btn-seam">2×2 Seam</button>
        <button class="btn-sm" id="btn-sculpt">✎ Sculpt</button>
        <button class="btn-sm" id="btn-audio">♪ Audio</button>
      </div>
    </div>

    <div id="sculpt-bar">
      <span style="color:var(--amber);font-weight:600">Lesion / Sculpt Mode:</span>
      <span class="lbl-tiny">Click any square to place/erase →</span>
      <button class="btn-sm on" data-sp="0">Erase</button>
      <button class="btn-sm" data-sp="1">WP</button><button class="btn-sm" data-sp="2">WN</button><button class="btn-sm" data-sp="3">WB</button>
      <button class="btn-sm" data-sp="4">WR</button><button class="btn-sm" data-sp="5">WQ</button><button class="btn-sm" data-sp="6">WK</button>
      <button class="btn-sm" data-sp="-1">BP</button><button class="btn-sm" data-sp="-2">BN</button><button class="btn-sm" data-sp="-3">BB</button>
      <button class="btn-sm" data-sp="-4">BR</button><button class="btn-sm" data-sp="-5">BQ</button><button class="btn-sm" data-sp="-6">BK</button>
      <button class="btn-sm" id="btn-sculpt-done" style="margin-left:auto">Done</button>
    </div>

    <div id="workspace-row">
      <aside id="left-rail">
        <div class="rail-sec">
          <div class="rail-h"><span>Play &amp; Arena</span><span id="status-short" style="color:var(--amber)">White</span></div>
          <div class="turn-line"><span id="turn-label"><span class="turn-dot w"></span>White to move</span><span class="mono" id="ply-label" style="color:var(--ink4)">Ply 0</span></div>
          <div class="seg" id="play-seg" style="width:100%;margin-bottom:6px">
            <button data-pm="human" class="on" style="flex:1">Free</button>
            <button data-pm="vs_engine" style="flex:1">vs Bot</button>
            <button data-pm="arena" style="flex:1">Arena</button>
          </div>
          <div id="arena-ctrls" style="display:none;flex-direction:column;gap:5px;margin-bottom:6px">
            <div style="display:flex;gap:4px;align-items:center;font-size:10px;font-family:var(--mono)">
              <span style="width:16px">W:</span><select class="mini-select" id="arena-w" style="flex:1"></select>
            </div>
            <div style="display:flex;gap:4px;align-items:center;font-size:10px;font-family:var(--mono)">
              <span style="width:16px">B:</span><select class="mini-select" id="arena-b" style="flex:1"></select>
            </div>
            <div class="btn-row">
              <button class="btn-sm ok" id="btn-arena-toggle">▶ Run Match</button>
              <button class="btn-sm" id="btn-arena-step">Step</button>
            </div>
          </div>
          <div class="btn-row">
            <button class="btn-sm" id="btn-new-game">New</button>
            <button class="btn-sm" id="btn-step-ai">Engine Move</button>
            <button class="btn-sm" id="btn-takeback">Takeback</button>
          </div>
        </div>

        <div class="rail-sec">
          <div class="rail-h"><span>Move List</span><button class="btn-sm" id="btn-copy-pgn" style="padding:1px 5px;font-size:9.5px">Copy PGN</button></div>
          <div class="moves-list" id="moves-list"><span class="mv-num">1.</span><span style="color:var(--ink4);grid-column:span 2">Start position</span></div>
        </div>

        <div class="rail-sec">
          <div class="rail-h"><span>Trauma vs Eval Timeline</span></div>
          <svg class="timeline-svg" id="timeline-svg" viewBox="0 0 220 74"></svg>
          <div style="display:flex;justify-content:space-between;font:9.5px var(--mono);color:var(--ink4);margin-top:3px">
            <span style="color:var(--amber)">— 0-Tree Trauma</span>
            <span style="color:var(--steel)">— Stockfish/AB cp</span>
          </div>
        </div>

        <div class="rail-sec">
          <div class="rail-h"><span>Curated Positions</span></div>
          <div class="pos-presets" id="pos-presets"></div>
        </div>

        <div class="rail-sec">
          <div class="rail-h"><span>FEN &amp; #q= Quotient Codec</span></div>
          <textarea class="fen-field" id="fen-input" spellcheck="false"></textarea>
          <div class="btn-row" style="margin-top:4px">
            <button class="btn-sm" id="btn-load-fen">Load FEN</button>
            <button class="btn-sm" id="btn-copy-fen">Copy FEN</button>
            <button class="btn-sm" id="btn-copy-ws">workspace/1</button>
          </div>
          <div class="q-tok" id="q-tok-line">#q=—</div>
        </div>

        <div class="rail-sec">
          <div class="rail-h"><span>Live Connection Status</span></div>
          <div class="api-mini" id="api-mini">
            <div><span class="api-dot wait" id="dot-bridge"></span><span id="txt-bridge">Probing bridge…</span></div>
            <div><span class="api-dot off" id="dot-sf"></span><span id="txt-sf">Stockfish: waiting</span></div>
            <div><span class="api-dot off" id="dot-exp"></span><span id="txt-exp">Lichess Masters: idle</span></div>
          </div>
        </div>
      </aside>

      <main id="stage" class="mode-tile n2"></main>
    </div>

    <div id="scrim"></div>

    <!-- Builds & Ecosystem Hub Drawer -->
    <section class="drawer wide" id="drawer-hub">
      <div class="drawer-hd">
        <h2>☰ Builds &amp; Ecosystem Hub (v0 → v3.0)</h2>
        <button class="icon-btn close" data-close-drawer>✕</button>
      </div>
      <div class="drawer-body" id="hub-body"></div>
    </section>

    <!-- Live APIs & Lichess Engine Ladder Drawer -->
    <section class="drawer" id="drawer-apis">
      <div class="drawer-hd">
        <h2>⚡ Chess APIs &amp; Lichess Ladder</h2>
        <button class="icon-btn close" data-close-drawer>✕</button>
      </div>
      <div class="drawer-body" id="apis-body"></div>
    </section>

    <!-- Law-8 Gauge-Safe Field Notepad Drawer -->
    <section class="drawer" id="drawer-notepad">
      <div class="drawer-hd">
        <h2>✎ Field Notepad (Gauge-Safe ◇ still)</h2>
        <button class="icon-btn close" data-close-drawer>✕</button>
      </div>
      <div class="drawer-body">
        <div class="btn-row">
          <button class="btn-sm ok" id="btn-stamp-note">+ Stamp Board &amp; Compare</button>
          <button class="btn-sm" id="btn-teach-scar">⚡ Teach Move Scar</button>
          <button class="btn-sm" id="btn-export-md">Export .md</button>
          <button class="btn-sm danger" id="btn-clear-note">Clear</button>
        </div>
        <textarea class="notepad-area" id="notepad-area" spellcheck="false"></textarea>
        <div class="meta-note">Stored locally in <code>localStorage["${NOTES_KEY}"]</code> outside the Eidola content graph — typing notes never changes <code>graphHash</code> (Law 8).</div>
      </div>
    </section>

    <div id="toast"></div>
  </div>`;

  // Populate Arena selectors & presets
  const aw = document.getElementById("arena-w");
  const ab = document.getElementById("arena-b");
  for (const v of VARIANTS) {
    aw.insertAdjacentHTML("beforeend", `<option value="${v.id}" ${v.id === gauge.arenaWhite ? "selected" : ""}>${esc(v.short)} [${v.regime}]</option>`);
    ab.insertAdjacentHTML("beforeend", `<option value="${v.id}" ${v.id === gauge.arenaBlack ? "selected" : ""}>${esc(v.short)} [${v.regime}]</option>`);
  }
  const presetsEl = document.getElementById("pos-presets");
  for (const p of CURATED_POSITIONS) {
    const b = document.createElement("button");
    b.className = "preset-btn";
    b.innerHTML = `<span>${esc(p.name)}</span><span class="tag">${esc(p.tag)}</span>`;
    b.addEventListener("click", () => loadPosition(p.fen, p.name));
    presetsEl.appendChild(b);
  }

  // ---- Build Hub Content ----
  function renderHub() {
    const body = document.getElementById("hub-body");
    body.innerHTML = `<div class="meta-note">Every build, chip, native UCI engine, and formal monograph lives strictly separated with its Regime Stamp. Opening links loads them cleanly alongside this flagship Eidola workstation.</div>` +
      ECOSYSTEM_HUB.map((g) => `
        <div>
          <div class="hub-cat-h">${esc(g.cat)}</div>
          <div class="hub-grid" style="margin-top:7px">
            ${g.items.map((it) => `
              <a class="hub-item" href="${esc(it.path)}" target="_blank" rel="noopener">
                <strong>${esc(it.title)}</strong>
                <p>${esc(it.desc)}</p>
                <div class="hub-meta"><span style="color:var(--amber)">${esc(it.regime)}</span><span>Open ↗</span></div>
              </a>`).join("")}
          </div>
        </div>`).join("");
  }
  renderHub();

  // ---- Hash & Status Update ----
  function updateHeader() {
    const h = session.graphHash().slice(0, 12);
    document.getElementById("hash-val").textContent = `graph: ${h}`;
    const gb = document.getElementById("gauge-badge");
    const st = session.gaugeStatus();
    gb.textContent = st === "still" ? "◇ still" : "◆ edited";
    gb.className = st === "still" ? "still" : "moved";
    document.getElementById("win-count-lbl").textContent = `(${session.getContent().windows.length}/4)`;
    document.getElementById("btn-undo").disabled = !session.canUndo();
    document.getElementById("btn-redo").disabled = !session.canRedo();
    document.getElementById("btn-add-win").disabled = session.getContent().windows.length >= 4;
  }

  // ---- Engine Evaluation ----
  function evalAllWindows() {
    const content = session.getContent();
    winResults = {};
    for (const w of content.windows) {
      const fen = w.pinnedFen || content.fen;
      const sfOv = (w.variantId === "stockfish_16" && !w.pinnedFen && apiState.lastFen === fen && apiState.sf?.ok)
        ? apiState.sf.data
        : null;
      try {
        winResults[w.id] = evaluateVariant(fen, w.variantId, {
          maxTicks: gauge.maxTicks,
          scars: content.scars,
          sfOverride: sfOv,
        });
      } catch (e) {
        winResults[w.id] = { variantId: w.variantId, meta: VARIANT_MAP[w.variantId], bestMove: null, score: 0, scoreLabel: "ERR", frames: [], candidates: [], note: String(e) };
      }
    }
  }

  function recordTimelinePoint() {
    const c = session.getContent();
    const ply = c.history.length;
    const w0 = c.windows.find((w) => w.variantId === "notree_v2" || w.variantId === "v1_684p") || c.windows[0];
    const ws = c.windows.find((w) => w.variantId === "stockfish_16");
    const tr = winResults[w0?.id]?.trauma ?? 0;
    const cp = ws ? (winResults[ws.id]?.score ?? 0) : null;
    const existing = gameTimeline.find((x) => x.ply === ply);
    if (existing) { existing.trauma = tr; if (cp !== null) existing.cp = cp; }
    else gameTimeline.push({ ply, trauma: tr, cp });
    gameTimeline.sort((a, b) => a.ply - b.ply);
    if (gameTimeline.length > 80) gameTimeline.shift();
  }

  // ---- External APIs Refresh (Non-Blocking) ----
  async function refreshApis(fen) {
    const seq = ++apiSeq;
    apiState.lastFen = fen;
    document.getElementById("txt-sf").textContent = "Stockfish: querying…";
    document.getElementById("dot-sf").className = "api-dot wait";

    // 1. Stockfish: Local Bridge UCI first -> Lichess Cloud fallback
    let sfRes = null;
    if (bridgeInfo.online && bridgeInfo.stockfish) {
      sfRes = await queryLocalStockfish(fen, { multiPv: 4, depth: 12 });
    }
    if (!sfRes?.ok) {
      sfRes = await queryLichessCloudEval(fen, 4);
    }
    if (seq !== apiSeq) return;
    apiState.sf = sfRes;
    if (sfRes?.ok) {
      document.getElementById("dot-sf").className = "api-dot live";
      document.getElementById("txt-sf").textContent = `${sfRes.source === "local-stockfish-16" ? "Local SF16" : "Cloud SF16"} d${sfRes.data.depth} (${sfRes.data.bestMove})`;
      evalAllWindows();
      recordTimelinePoint();
      renderStage();
      renderTimeline();
    } else {
      document.getElementById("dot-sf").className = "api-dot off";
      document.getElementById("txt-sf").textContent = "Stockfish: MicroAB D3 (offline)";
    }

    // 2. Lichess OTB Masters, 2200+ DB & 7p Syzygy
    const [masters, db, syz] = await Promise.all([
      queryLichessMasters(fen),
      queryLichessDB(fen),
      countPiecesOnFen(fen) <= 7 ? querySyzygy7p(fen) : Promise.resolve({ ok: false, error: ">7 pieces" }),
    ]);
    if (seq !== apiSeq) return;
    apiState.masters = masters;
    apiState.db = db;
    apiState.syzygy = syz;
    if (masters.ok) {
      if (masters.offlineEco) {
        document.getElementById("dot-exp").className = "api-dot wait";
        document.getElementById("txt-exp").textContent = `ECO: ${masters.data.opening.eco} (offline)`;
      } else {
        const tot = (masters.data.white || 0) + (masters.data.draws || 0) + (masters.data.black || 0);
        document.getElementById("dot-exp").className = tot > 0 ? "api-dot live" : "api-dot wait";
        document.getElementById("txt-exp").textContent = tot > 0 ? `Masters: ${tot.toLocaleString()} games` : "Masters: [TN] Novelty!";
      }
    } else {
      document.getElementById("dot-exp").className = "api-dot off";
      document.getElementById("txt-exp").textContent = "Masters: offline";
    }
    if (gauge.activeDrawer === "apis") renderApisDrawer();
  }

  // ---- Move Execution ----
  function makeMasterMove(mvOrUci, { fromApi = false } = {}) {
    const c = session.getContent();
    const st = parseFEN(c.fen);
    const legal = genLegalMoves(st);
    const mv = typeof mvOrUci === "string"
      ? legal.find((m) => moveToUci(m) === mvOrUci || moveToUci(m).startsWith(mvOrUci.slice(0, 4)))
      : mvOrUci;
    if (!mv) return false;
    const san = moveToSan(st, mv, legal);
    const ns = applyMove(st, mv);
    const newFen = stateToFEN(ns);
    gauge.selectedSq = -1;
    session.edit((ct) => {
      ct.fen = newFen;
      ct.history.push({ uci: moveToUci(mv), san, fenAfter: newFen });
    });
    evalAllWindows();
    recordTimelinePoint();
    if (gauge.audioOn) {
      const r0 = winResults[session.getContent().windows[0]?.id];
      playFieldChord({ trauma: r0?.trauma || 0, curl: r0?.curlRms || 0, rho: r0?.rho || 0.16 });
    }
    if (gauge.autoAnimate) startTickAnim();
    else { gauge.tickT = gauge.maxTicks; syncTickUI(); }
    renderAll();
    refreshApis(newFen);

    // vs Engine auto-reply
    if (!fromApi && gauge.playMode === "vs_engine" && ns.stm !== gauge.humanSide && genLegalMoves(ns).length > 0) {
      setTimeout(() => {
        if (gauge.playMode === "vs_engine") stepEngineMove();
      }, 260);
    }
    return true;
  }

  function stepEngineMove() {
    const c = session.getContent();
    const st = parseFEN(c.fen);
    if (!genLegalMoves(st).length) { stopArena(); toast(getGameStatus(st)); return; }
    let vid = c.windows[0]?.variantId || "notree_v2";
    if (gauge.playMode === "arena") vid = st.stm === 1 ? gauge.arenaWhite : gauge.arenaBlack;
    const sfOv = (vid === "stockfish_16" && apiState.lastFen === c.fen && apiState.sf?.ok) ? apiState.sf.data : null;
    const res = evaluateVariant(c.fen, vid, { maxTicks: gauge.maxTicks, scars: c.scars, sfOverride: sfOv });
    if (res.bestMove) makeMasterMove(res.bestMove, { fromApi: true });
    else stopArena();
  }

  function loadPosition(fen, label = "") {
    gauge.selectedSq = -1;
    gameTimeline = [];
    stopArena();
    session.edit((ct) => { ct.fen = fen.trim(); ct.history = []; });
    evalAllWindows();
    recordTimelinePoint();
    renderAll();
    refreshApis(fen.trim());
    if (label) toast(`Loaded: ${label}`);
  }

  function stopArena() {
    gauge.arenaRunning = false;
    clearTimeout(gauge.arenaTimer);
    const btn = document.getElementById("btn-arena-toggle");
    if (btn) { btn.textContent = "▶ Run Match"; btn.className = "btn-sm ok"; }
  }
  function tickArena() {
    if (!gauge.arenaRunning) return;
    const st = parseFEN(session.getContent().fen);
    if (!genLegalMoves(st).length || session.getContent().history.length >= 160) {
      stopArena();
      toast(`Match ended: ${getGameStatus(st)}`);
      return;
    }
    stepEngineMove();
    gauge.arenaTimer = setTimeout(tickArena, gauge.arenaDelayMs);
  }

  // ---- No-Tree Tick Animation ----
  function syncTickUI() {
    const sl = document.getElementById("tick-slider");
    sl.max = String(gauge.maxTicks);
    sl.value = String(gauge.tickT);
    document.getElementById("tick-readout").textContent = `t = ${gauge.tickT}/${gauge.maxTicks}`;
    const idx = Math.min(TICK_NARRATION.length - 1, gauge.tickT);
    const w0 = winResults[session.getContent().windows[0]?.id];
    const tm = w0?.topMovesAtTick?.[Math.min(gauge.tickT, (w0.topMovesAtTick?.length || 1) - 1)]?.[0];
    document.getElementById("tick-narration").textContent =
      tm ? `${TICK_NARRATION[idx]} · top: ${tm.san} (${tm.label})` : TICK_NARRATION[idx];
  }
  function stopTickAnim() {
    gauge.tickPlaying = false;
    clearInterval(gauge.tickTimer);
    document.getElementById("btn-tick-play").textContent = "▶ Animate";
  }
  function startTickAnim() {
    stopTickAnim();
    gauge.tickT = 0;
    gauge.tickPlaying = true;
    document.getElementById("btn-tick-play").textContent = "⏸ Pause";
    syncTickUI();
    renderStage();
    gauge.tickTimer = setInterval(() => {
      gauge.tickT++;
      if (gauge.tickT > gauge.maxTicks) {
        gauge.tickT = gauge.maxTicks;
        stopTickAnim();
      }
      syncTickUI();
      renderStage();
    }, 280);
  }

  // ---- Render Left Rail ----
  function renderRail() {
    const c = session.getContent();
    const st = parseFEN(c.fen);
    const status = getGameStatus(st);
    document.getElementById("turn-label").innerHTML = `<span class="turn-dot ${st.stm === 1 ? "w" : "b"}"></span>${esc(status)}`;
    document.getElementById("status-short").textContent = st.stm === 1 ? "White" : "Black";
    document.getElementById("ply-label").textContent = `Ply ${c.history.length}`;
    document.getElementById("fen-input").value = c.fen;
    const qm = encodeTokenMetrics(c.fen);
    document.getElementById("q-tok-line").textContent = `#q=${qm.token}  (${qm.bits}b, ${qm.ratio}× vs FEN-4)`;

    const ml = document.getElementById("moves-list");
    if (!c.history.length) {
      ml.innerHTML = `<span class="mv-num">1.</span><span style="color:var(--ink4);grid-column:span 2">Start position</span>`;
    } else {
      let html = "";
      for (let i = 0; i < c.history.length; i += 2) {
        const mn = (i / 2) + 1;
        const w = c.history[i], b = c.history[i + 1];
        html += `<span class="mv-num">${mn}.</span>`;
        html += `<span class="mv-san ${i === c.history.length - 1 ? "cur" : ""}" data-hi="${i}">${esc(w.san)}</span>`;
        html += b ? `<span class="mv-san ${i + 1 === c.history.length - 1 ? "cur" : ""}" data-hi="${i + 1}">${esc(b.san)}</span>` : `<span></span>`;
      }
      ml.innerHTML = html;
      ml.scrollTop = ml.scrollHeight;
    }
    renderTimeline();
  }

  function renderTimeline() {
    const svg = document.getElementById("timeline-svg");
    if (!svg || !gameTimeline.length) { if (svg) svg.innerHTML = ""; return; }
    const W = 220, H = 74, pad = 6;
    const n = gameTimeline.length;
    const xs = (i) => (n === 1 ? W / 2 : pad + (i / (n - 1)) * (W - pad * 2));
    const tVals = gameTimeline.map((d) => d.trauma);
    const tMin = Math.min(-0.5, ...tVals), tMax = Math.max(2.5, ...tVals);
    const ty = (v) => H - pad - ((v - tMin) / (tMax - tMin + 1e-6)) * (H - pad * 2);
    const tPath = gameTimeline.map((d, i) => `${i ? "L" : "M"}${xs(i).toFixed(1)},${ty(d.trauma).toFixed(1)}`).join(" ");
    let cpPath = "";
    const cps = gameTimeline.filter((d) => d.cp !== null);
    if (cps.length >= 1) {
      const cy = (cp) => { const cl = Math.max(-600, Math.min(600, cp)); return H / 2 - (cl / 600) * (H / 2 - pad); };
      cpPath = gameTimeline.map((d, i) => d.cp === null ? "" : `${i === 0 ? "M" : "L"}${xs(i).toFixed(1)},${cy(d.cp).toFixed(1)}`).filter(Boolean).join(" ");
    }
    svg.innerHTML = `<line x1="${pad}" y1="${H / 2}" x2="${W - pad}" y2="${H / 2}" stroke="rgba(160,150,140,0.22)" stroke-dasharray="3,2"/>
      ${cpPath ? `<path d="${cpPath}" fill="none" stroke="#60a5fa" stroke-width="1.6"/>` : ""}
      <path d="${tPath}" fill="none" stroke="#fbbf24" stroke-width="1.8"/>`;
  }

  // ---- Render Stage (Tile 1..4 / Free Overlap / Superpose) ----
  function renderStage() {
    const stage = document.getElementById("stage");
    const content = session.getContent();
    const n = content.windows.length;
    stage.className = `mode-${gauge.layoutMode}` + (gauge.layoutMode === "tile" ? ` n${n}` : "");

    if (gauge.layoutMode === "superpose") {
      const wA = content.windows.find((w) => w.id === gauge.superA) || content.windows[0];
      const wB = content.windows.find((w) => w.id === gauge.superB) || content.windows[1] || content.windows[0];
      const rA = winResults[wA.id] || {};
      const rB = winResults[wB.id] || {};
      const st = parseFEN(content.fen);
      const legalTargets = gauge.selectedSq >= 0 ? genLegalMoves(st).filter((m) => m.from === gauge.selectedSq).map((m) => m.to) : [];
      const frIdx = Math.min(gauge.tickT, (rA.frames?.length || 1) - 1);
      const frame = rA.frames?.[frIdx] || null;
      const agree = rA.bestMove && rB.bestMove && rA.bestMove === rB.bestMove;
      const svg = renderBoardSvg({
        board: st.b, flipped: gauge.flipped, size: 520, uid: "sup",
        selectedSq: gauge.selectedSq, legalTargets,
        lastMove: content.history[content.history.length - 1]?.uci || null,
        overlay: gauge.overlays[wA.id] || "vectors",
        showSeam: gauge.showSeam, fieldFrame: frame,
        primaryArrows: rA.bestMove ? [{ uci: rA.bestMove, color: "#f59e0b", width: 6.2, opacity: 0.92 }] : [],
        secondaryArrows: rB.bestMove ? [{ uci: rB.bestMove, color: "#60a5fa", width: 5.0, dashed: true, opacity: 0.92 }] : [],
      });
      stage.innerHTML = `<div class="super-shell">
        <div class="super-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="mono" style="font-size:11px;color:var(--amber)">⊕ SUPERPOSED FIELD &amp; TREE OVERLAP</span>
            <div style="display:flex;gap:4px">
              <select class="mini-select" id="sup-a">${content.windows.map((w) => `<option value="${w.id}" ${w.id === wA.id ? "selected" : ""}>W${w.id}: ${esc(VARIANT_MAP[w.variantId].short)}</option>`).join("")}</select>
              <select class="mini-select" id="sup-b">${content.windows.map((w) => `<option value="${w.id}" ${w.id === wB.id ? "selected" : ""}>W${w.id}: ${esc(VARIANT_MAP[w.variantId].short)}</option>`).join("")}</select>
            </div>
          </div>
          <div class="board-frame" style="max-width:520px;margin:0 auto">${svg}</div>
        </div>
        <div class="super-card">
          <div class="agree-banner ${agree ? "match" : "diverge"}">
            ${agree ? `✓ AGREEMENT: Both choose <strong>${esc(rA.candidates?.[0]?.san || rA.bestMove)}</strong>` : `⚡ DIVERGENCE: Amber (${esc(rA.candidates?.[0]?.san || rA.bestMove || "—")}) vs Blue (${esc(rB.candidates?.[0]?.san || rB.bestMove || "—")})`}
          </div>
          <div class="metric-grid">
            <div class="m-cell"><div class="k">${esc(VARIANT_MAP[wA.variantId].short)} (Amber)</div><div class="v amber">${esc(rA.scoreLabel || "—")}</div></div>
            <div class="m-cell"><div class="k">${esc(VARIANT_MAP[wB.variantId].short)} (Blue)</div><div class="v steel">${esc(rB.scoreLabel || "—")}</div></div>
            <div class="m-cell"><div class="k">Field Contraction <span style="text-transform:none">ρ</span></div><div class="v emerald">${(rA.rho || 0).toFixed(4)}</div></div>
            <div class="m-cell"><div class="k">Hodge Curl RMS</div><div class="v">${(rA.curlRms || 0).toFixed(4)}</div></div>
          </div>
          <div class="meta-note">Amber solid arrow = <strong>${esc(VARIANT_MAP[wA.variantId].name)}</strong> [${esc(VARIANT_MAP[wA.variantId].regime)}].<br>Blue dashed arrow = <strong>${esc(VARIANT_MAP[wB.variantId].name)}</strong> [${esc(VARIANT_MAP[wB.variantId].regime)}].</div>
          <div class="cand-box"><div class="cand-h"><span>Top Comparison</span><span>Score</span></div>
            ${(rA.candidates || []).slice(0, 4).map((c) => `<div class="cand-row" data-mv="${c.uci}"><span>Amber: ${esc(c.san)}</span><span>${esc(c.label)}</span></div>`).join("")}
            <div style="border-top:1px solid var(--edge);margin:4px 0"></div>
            ${(rB.candidates || []).slice(0, 4).map((c) => `<div class="cand-row" data-mv="${c.uci}"><span style="color:var(--steel)">Blue: ${esc(c.san)}</span><span>${esc(c.label)}</span></div>`).join("")}
          </div>
        </div>
      </div>`;
      stage.querySelector("#sup-a").onchange = (e) => { gauge.superA = +e.target.value; renderStage(); };
      stage.querySelector("#sup-b").onchange = (e) => { gauge.superB = +e.target.value; renderStage(); };
      wireBoardClicks(stage, null);
      return;
    }

    // Tile (1..4) or Free/Overlap
    const panesHtml = content.windows.map((w, idx) => {
      const res = winResults[w.id] || { meta: VARIANT_MAP[w.variantId], frames: [], candidates: [] };
      const meta = res.meta || VARIANT_MAP[w.variantId];
      const fen = w.pinnedFen || content.fen;
      const st = parseFEN(fen);
      const ov = gauge.overlays[w.id] || (w.variantId === "notree_v2" ? "vectors" : "trauma");
      const frIdx = Math.min(gauge.tickT, Math.max(0, (res.frames?.length || 1) - 1));
      const frame = res.frames?.[frIdx] || null;
      const topAtT = res.topMovesAtTick?.[Math.min(gauge.tickT, Math.max(0, (res.topMovesAtTick?.length || 1) - 1))] || res.candidates || [];
      const arrowCol = meta.cls === "aux" ? "#60a5fa" : (meta.cls === "core" ? "#f59e0b" : "#34d399");
      const primaryArrows = topAtT[0]?.uci ? [{ uci: topAtT[0].uci, color: arrowCol, width: 5.4, opacity: 0.92 }] : [];
      const secondaryArrows = topAtT[1]?.uci ? [{ uci: topAtT[1].uci, color: arrowCol, width: 3.2, dashed: true, opacity: 0.5 }] : [];
      const legalTargets = (!w.pinnedFen && gauge.selectedSq >= 0) ? genLegalMoves(st).filter((m) => m.from === gauge.selectedSq).map((m) => m.to) : [];
      const boardSvg = renderBoardSvg({
        board: st.b, flipped: gauge.flipped, size: 360, uid: `w${w.id}`,
        selectedSq: w.pinnedFen ? -1 : gauge.selectedSq, legalTargets,
        lastMove: w.pinnedFen ? null : (content.history[content.history.length - 1]?.uci || null),
        overlay: ov, showSeam: gauge.showSeam, fieldFrame: frame,
        primaryArrows, secondaryArrows,
      });
      const gm = gauge.winGeom[w.id] || { x: 24 + idx * 36, y: 24 + idx * 28, w: 460, h: 470, z: idx + 2 };
      const freeStyle = gauge.layoutMode === "free" ? `style="left:${gm.x}px;top:${gm.y}px;width:${gm.w}px;height:${gm.h}px;z-index:${gm.z}"` : "";
      const leakHtml = res.leakVec ? `<div class="cand-box"><div class="cand-h"><span>Dual-Regime Leak[0..7]</span><span>4.88× split</span></div><div class="leak-mini">${res.leakVec.map((lv, ci) => `<div title="ch${ci}: ${lv.toFixed(3)}" style="height:${Math.max(8, Math.round(lv * 180))}%;background:${ci === 2 ? "#34d399" : (ci === 3 ? "#fb7185" : "#fbbf24")}"></div>`).join("")}</div></div>` : "";
      return `<article class="win-pane ${gauge.focusedWinId === w.id ? "focused" : ""}" data-win-id="${w.id}" ${freeStyle}>
        <div class="win-hd" data-drag-win="${w.id}">
          <div class="win-title-grp">
            <span class="win-idx">W${w.id}</span>
            <select class="win-select" data-var-win="${w.id}">
              ${VARIANTS.map((v) => `<option value="${v.id}" ${v.id === w.variantId ? "selected" : ""}>${esc(v.name)}</option>`).join("")}
            </select>
            <span class="regime-tag ${meta.cls}">${esc(meta.regime)}</span>
          </div>
          <div class="win-acts">
            <button class="icon-btn ${w.pinnedFen ? "on" : ""}" data-pin-win="${w.id}" title="${w.pinnedFen ? "Unpin & re-sync to master board" : "Pin this board independently"}">📌</button>
            <button class="icon-btn" data-chip-win="${w.id}" title="Export Eidola eidola-chip/1 JSON">★</button>
            ${content.windows.length > 1 ? `<button class="icon-btn close" data-close-win="${w.id}" title="Close window">✕</button>` : ""}
          </div>
        </div>
        <div class="win-body">
          <div class="board-col">
            <div class="board-frame">${boardSvg}</div>
            <div class="overlay-strip">
              ${["vectors", "trauma", "curl", "wall", "none"].map((m) => `<button class="ov-btn ${ov === m ? "on" : ""}" data-ov-win="${w.id}" data-ov="${m}">${m}</button>`).join("")}
            </div>
          </div>
          <div class="info-col">
            <div class="metric-grid">
              <div class="m-cell"><div class="k">${meta.cls === "aux" ? "Eval" : "Trauma"}</div><div class="v ${meta.cls === "aux" ? "steel" : "amber"}">${esc(res.scoreLabel || "—")}</div></div>
              <div class="m-cell"><div class="k">Best @ t=${gauge.tickT}</div><div class="v emerald">${esc(topAtT[0]?.san || res.bestMove || "—")}</div></div>
              <div class="m-cell"><div class="k"><span style="text-transform:none">ρ</span> (Contraction)</div><div class="v">${(res.rho || 0).toFixed(4)}</div></div>
              <div class="m-cell"><div class="k">Curl · Latency</div><div class="v" style="font-size:11px">${(res.curlRms || 0).toFixed(2)} · ${res.ms || 0}ms</div></div>
            </div>
            <div class="cand-box">
              <div class="cand-h"><span>${w.variantId === "stockfish_16" ? "Multi-PV Lines" : "Top Moves"}</span><span>${esc(meta.short)}</span></div>
              ${(res.candidates || []).slice(0, 4).map((c, ci) => `
                <div class="cand-row ${ci === 0 ? "best " + meta.cls : ""}" data-mv="${w.pinnedFen ? "" : c.uci}">
                  <span>${ci + 1}. ${esc(c.san)}</span><span>${esc(c.label)}</span>
                </div>${ci === 0 && c.pv ? `<div class="cand-pv">PV: ${esc(c.pv)}</div>` : ""}`).join("") || `<div style="font:10.5px var(--mono);color:var(--ink4)">No legal moves</div>`}
            </div>
            ${leakHtml}
            <div class="meta-note">${esc(res.note || meta.desc)}</div>
          </div>
        </div>
        <div class="resize-grip" data-resize-win="${w.id}"></div>
      </article>`;
    }).join("");
    stage.innerHTML = panesHtml;

    // Bind window events
    stage.querySelectorAll("[data-win-id]").forEach((el) => {
      el.addEventListener("mousedown", () => {
        const id = +el.dataset.winId;
        gauge.focusedWinId = id;
        if (gauge.layoutMode === "free") {
          gauge.zTop++;
          gauge.winGeom[id].z = gauge.zTop;
          el.style.zIndex = String(gauge.zTop);
        }
      });
    });
    stage.querySelectorAll("[data-var-win]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const id = +sel.dataset.varWin;
        session.edit((ct) => {
          const w = ct.windows.find((x) => x.id === id);
          if (w) w.variantId = sel.value;
        });
        evalAllWindows();
        renderAll();
      });
    });
    stage.querySelectorAll("[data-pin-win]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = +btn.dataset.pinWin;
        session.edit((ct) => {
          const w = ct.windows.find((x) => x.id === id);
          if (w) w.pinnedFen = w.pinnedFen ? null : ct.fen;
        });
        evalAllWindows();
        renderAll();
        toast("Window pin updated (content graph edited).");
      });
    });
    stage.querySelectorAll("[data-chip-win]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chip = session.exportWindowChip(+btn.dataset.chipWin);
        if (!chip) return;
        downloadBlobFile(new Blob([JSON.stringify(chip, null, 2)], { type: "application/json" }), `eidola-chip-${chip.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`);
        toast("Exported Eidola eidola-chip/1 JSON.");
      });
    });
    stage.querySelectorAll("[data-close-win]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = +btn.dataset.closeWin;
        session.edit((ct) => { ct.windows = ct.windows.filter((x) => x.id !== id); });
        evalAllWindows();
        renderAll();
      });
    });
    stage.querySelectorAll("[data-ov-win]").forEach((btn) => {
      btn.addEventListener("click", () => {
        gauge.overlays[+btn.dataset.ovWin] = btn.dataset.ov;
        session.markGaugeOnly(); // Prove Law 8 ◇ still!
        renderStage(); updateHeader();
      });
    });
    wireBoardClicks(stage, null);
    if (gauge.layoutMode === "free") wireFreeDragResize(stage);
  }

  function wireBoardClicks(container) {
    container.querySelectorAll(".cand-row[data-mv]").forEach((row) => {
      row.addEventListener("click", () => { if (row.dataset.mv) makeMasterMove(row.dataset.mv); });
    });
    container.querySelectorAll(".sq-hit").forEach((rect) => {
      rect.addEventListener("click", () => {
        const sq = +rect.dataset.sq;
        const paneEl = rect.closest("[data-win-id]");
        if (paneEl) {
          const wid = +paneEl.dataset.winId;
          const w = session.getContent().windows.find((x) => x.id === wid);
          if (w?.pinnedFen) { toast("Unpin this window to edit the master board."); return; }
        }
        // Sculpt / Lesion Mode
        if (gauge.sculptMode) {
          session.edit((ct) => {
            const st = parseFEN(ct.fen);
            st.b[sq] = gauge.sculptPiece;
            ct.fen = stateToFEN(st);
          });
          evalAllWindows(); recordTimelinePoint(); renderAll(); refreshApis(session.getContent().fen);
          return;
        }
        const c = session.getContent();
        const st = parseFEN(c.fen);
        const legal = genLegalMoves(st);
        if (gauge.selectedSq >= 0) {
          const mv = legal.find((m) => m.from === gauge.selectedSq && m.to === sq && (!m.promo || m.promo === 5));
          if (mv) { makeMasterMove(mv); return; }
        }
        if (st.b[sq] !== 0 && Math.sign(st.b[sq]) === st.stm) {
          gauge.selectedSq = gauge.selectedSq === sq ? -1 : sq;
        } else {
          gauge.selectedSq = -1;
        }
        session.markGaugeOnly();
        renderStage(); updateHeader();
      });
    });
  }

  function wireFreeDragResize(stage) {
    stage.querySelectorAll("[data-drag-win]").forEach((hd) => {
      hd.addEventListener("mousedown", (e) => {
        if (e.target.closest("button, select")) return;
        const id = +hd.dataset.dragWin;
        const pane = stage.querySelector(`[data-win-id="${id}"]`);
        const g = gauge.winGeom[id];
        const sx = e.clientX, sy = e.clientY, ox = g.x, oy = g.y;
        const move = (ev) => {
          g.x = Math.max(0, ox + (ev.clientX - sx));
          g.y = Math.max(0, oy + (ev.clientY - sy));
          pane.style.left = g.x + "px"; pane.style.top = g.y + "px";
        };
        const up = () => {
          window.removeEventListener("mousemove", move);
          window.removeEventListener("mouseup", up);
          session.markGaugeOnly(); updateHeader(); // Law 8 ◇ still!
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
      });
    });
    stage.querySelectorAll("[data-resize-win]").forEach((gr) => {
      gr.addEventListener("mousedown", (e) => {
        e.stopPropagation();
        const id = +gr.dataset.resizeWin;
        const pane = stage.querySelector(`[data-win-id="${id}"]`);
        const g = gauge.winGeom[id];
        const sx = e.clientX, sy = e.clientY, ow = g.w, oh = g.h;
        const move = (ev) => {
          g.w = Math.max(290, ow + (ev.clientX - sx));
          g.h = Math.max(300, oh + (ev.clientY - sy));
          pane.style.width = g.w + "px"; pane.style.height = g.h + "px";
        };
        const up = () => {
          window.removeEventListener("mousemove", move);
          window.removeEventListener("mouseup", up);
          session.markGaugeOnly(); updateHeader();
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
      });
    });
  }

  // ---- APIs & Lichess Ladder Drawer ----
  function renderApisDrawer() {
    const body = document.getElementById("apis-body");
    const m = apiState.masters?.ok ? apiState.masters.data : null;
    const mTot = m ? (m.white || 0) + (m.draws || 0) + (m.black || 0) : 0;
    const db = apiState.db?.ok ? apiState.db.data : null;
    const syz = apiState.syzygy?.ok ? apiState.syzygy.data : null;
    const sf = apiState.sf?.ok ? apiState.sf.data : null;
    const tok = loadLichessToken();

    body.innerHTML = `
      <div class="api-card">
        <div class="api-card-h"><span>Local Bridge &amp; Stockfish 16</span><span style="color:${bridgeInfo.online ? "var(--emerald)" : "var(--ink4)"}">${bridgeInfo.online ? "ONLINE" : "OFFLINE"}</span></div>
        <div class="api-mini">
          <div>Server: <code>${esc(bridgeInfo.baseUrl || "http://localhost:4180")}</code></div>
          <div>Stockfish 16 UCI: <strong>${bridgeInfo.stockfish ? "Active (/usr/games/stockfish)" : "Not detected (Lichess Cloud / AB-D3)"}</strong></div>
          <div>Native C++20 0-Tree: <strong>${bridgeInfo.nativeCpp ? "Available (2 ms)" : "Pure-JS fallback"}</strong></div>
        </div>
        ${sf ? `<div class="code-box">${esc(sf.engine)} · depth ${sf.depth}\n${sf.pvs.slice(0, 3).map((p) => `#${p.rank} ${p.bestMove} (${p.mate ? "M" + p.mate : (p.cp >= 0 ? "+" : "") + (p.cp / 100).toFixed(2)})  ${p.moves.slice(0, 6).join(" ")}`).join("\n")}</div>` : ""}
      </div>

      <div class="api-card">
        <div class="api-card-h"><span>Lichess OTB Masters Explorer</span><span style="color:${mTot ? "var(--emerald)" : "var(--amber)"}">${apiState.masters?.offlineEco ? "OFFLINE ECO" : (m ? (mTot ? `${mTot.toLocaleString()} games` : "[TN] NOVELTY") : "—")}</span></div>
        ${m && mTot ? `
          <div class="wdl-bar">
            <div class="wdl-w" style="width:${(100 * m.white / mTot).toFixed(1)}%"></div>
            <div class="wdl-d" style="width:${(100 * m.draws / mTot).toFixed(1)}%"></div>
            <div class="wdl-b" style="width:${(100 * m.black / mTot).toFixed(1)}%"></div>
          </div>
          <div style="font:10px var(--mono);color:var(--ink3)">${m.opening ? `${esc(m.opening.eco)} · ${esc(m.opening.name)}` : ""}</div>
          <table class="api-table"><thead><tr><th>Move</th><th>Games</th><th>W/D/B %</th></tr></thead><tbody>
            ${(m.moves || []).slice(0, 6).map((mv) => {
              const t = mv.white + mv.draws + mv.black;
              return `<tr><td><a href="#" data-api-mv="${mv.uci}" style="color:var(--amber)">${esc(mv.san)}</a></td><td>${t.toLocaleString()}</td><td>${Math.round(100 * mv.white / t)}/${Math.round(100 * mv.draws / t)}/${Math.round(100 * mv.black / t)}</td></tr>`;
            }).join("")}
          </tbody></table>` : apiState.masters?.offlineEco ? `<div style="font:10.5px var(--mono);color:var(--ink2)"><strong>${esc(m.opening.eco)} · ${esc(m.opening.name)}</strong><br><span style="color:var(--ink4)">${esc(m.note)}</span></div>` : `<div style="font:10.5px var(--mono);color:var(--ink4)">${apiState.masters?.ok ? "Position not found in Master database — Theoretical Novelty [TN]!" : esc(apiState.masters?.error || "Click Refresh APIs")}</div>`}
      </div>

      <div class="api-card">
        <div class="api-card-h"><span>7-Piece Syzygy &amp; Lichess 2200+</span></div>
        ${syz ? `<div class="code-box">Syzygy WDL: ${esc(syz.category)} · DTZ: ${syz.dtz ?? "—"} · DTM: ${syz.dtm ?? "—"}</div>` : `<div style="font:10.5px var(--mono);color:var(--ink4)">${countPiecesOnFen(session.getContent().fen) > 7 ? "Board has >7 pieces (Syzygy inactive)." : esc(apiState.syzygy?.error || "No tablebase data.")}</div>`}
        ${db?.moves?.length ? `<div style="font:10px var(--mono);color:var(--ink3)">Top 2200+ Lichess: ${db.moves.slice(0, 4).map((x) => `${x.san} (${x.white + x.draws + x.black})`).join(" · ")}</div>` : ""}
      </div>

      <div class="api-card">
        <div class="api-card-h"><span>Compete on Lichess Engine Ladders</span><span class="regime-tag core">LAW 8 SAFE</span></div>
        <div style="font:10.5px var(--mono);color:var(--ink3);line-height:1.45">
          Honest Elo Expectations (<code>branch 07</code> Bradley-Terry, Random=0):<br>
          • <code>v1 684p 0-Tree</code>: <strong>+221 Elo</strong> (ultra-fast 2.05 ms C++20 Hyperbullet edge)<br>
          • <code>Hodge 2→4 Hybrid</code>: <strong>83.3%</strong> tactical suite (−82% nodes)<br>
          • <code>MicroAB D3 [AUX]</code>: <strong>+798 Elo</strong> yardstick
        </div>
        <div style="display:flex;gap:5px;align-items:center">
          <input type="password" class="mini-input" id="lichess-tok-in" value="${esc(tok)}" placeholder="lip_… Lichess Bot token (browser-only)" style="flex:1"/>
          <button class="btn-sm ok" id="btn-test-tok">Test</button>
        </div>
        ${apiState.tokenStatus ? `<div style="font:10px var(--mono);color:${apiState.tokenStatus.ok ? "var(--emerald)" : "var(--rose)"}">${esc(apiState.tokenStatus.msg)}</div>` : ""}
        <div class="code-box"># Launch live Lichess Bot (0-Tree 1-ply or 2-ply):
LICHESS_API_TOKEN=lip_xxx node branches/02_uci_and_lichess_bot_bridge/lichess_bot_bridge.mjs --mode=1ply

# Run local gauntlet vs Stockfish (CuteChess CLI):
cutechess-cli -engine cmd=/tmp/uci_coherent_engine -engine cmd=/usr/games/stockfish option.Skill\\ Level=0 -each tc=10+0.1 -rounds 20</div>
      </div>

      <div class="btn-row">
        <button class="btn-sm ok" id="btn-refresh-apis">↻ Refresh All APIs</button>
      </div>`;

    body.querySelectorAll("[data-api-mv]").forEach((a) => {
      a.addEventListener("click", (e) => { e.preventDefault(); makeMasterMove(a.dataset.apiMv); });
    });
    body.querySelector("#btn-refresh-apis").onclick = () => refreshApis(session.getContent().fen);
    body.querySelector("#btn-test-tok").onclick = async () => {
      const val = body.querySelector("#lichess-tok-in").value.trim();
      saveLichessToken(val);
      const r = await checkLichessBotAccount(val);
      apiState.tokenStatus = r.ok
        ? { ok: true, msg: `Connected: ${r.data.username} (${r.data.title || "standard"})` }
        : { ok: false, msg: `Check failed: ${r.error}` };
      renderApisDrawer();
    };
  }

  // ---- Snapshot SVG / PNG Helper ----
  function currentSnapshotSvg() {
    const c = session.getContent();
    const wid = gauge.focusedWinId || c.windows[0]?.id;
    const w = c.windows.find((x) => x.id === wid) || c.windows[0];
    const r = winResults[w.id] || {};
    const st = parseFEN(w.pinnedFen || c.fen);
    const frIdx = Math.min(gauge.tickT, Math.max(0, (r.frames?.length || 1) - 1));
    const qm = encodeTokenMetrics(w.pinnedFen || c.fen);
    const bSvg = renderBoardSvg({
      board: st.b, flipped: gauge.flipped, size: 640, uid: "exp",
      lastMove: c.history[c.history.length - 1]?.uci || null,
      overlay: gauge.overlays[w.id] || "vectors",
      showSeam: gauge.showSeam, fieldFrame: r.frames?.[frIdx] || null,
      primaryArrows: r.bestMove ? [{ uci: r.bestMove, color: r.meta?.cls === "aux" ? "#60a5fa" : "#f59e0b", width: 7, opacity: 0.92 }] : [],
      interactive: false,
    });
    return buildExportSnapshotSvg({
      boardSvg: bSvg,
      title: `${r.meta?.name || w.variantId} — Move ${c.history.length}`,
      regime: `[${r.meta?.regime || "CORE"}]`,
      fen: w.pinnedFen || c.fen,
      qToken: qm.token,
      graphHash: session.graphHash(),
      tickLabel: `t = ${gauge.tickT}/${gauge.maxTicks}  ·  ρ=${(r.rho || 0).toFixed(4)}`,
      summaryLine: `Best: ${r.candidates?.[0]?.san || r.bestMove || "—"} (${r.scoreLabel || "—"})   ·   Curl RMS: ${(r.curlRms || 0).toFixed(3)}   ·   ${r.note || ""}`.slice(0, 96),
      boardSize: 640,
    });
  }

  // ---- Drawers Toggle ----
  function setDrawer(name) {
    gauge.activeDrawer = gauge.activeDrawer === name ? null : name;
    document.querySelectorAll(".drawer").forEach((d) => d.classList.remove("open"));
    document.getElementById("scrim").classList.toggle("show", gauge.activeDrawer === "hub");
    ["hub", "apis", "notepad"].forEach((k) => {
      document.getElementById(`btn-drawer-${k}`)?.classList.toggle("active", gauge.activeDrawer === k);
    });
    if (gauge.activeDrawer) {
      document.getElementById(`drawer-${gauge.activeDrawer}`).classList.add("open");
      if (gauge.activeDrawer === "apis") renderApisDrawer();
    }
    session.markGaugeOnly(); updateHeader();
  }

  function renderAll() {
    updateHeader();
    syncTickUI();
    renderRail();
    renderStage();
  }

  // ---- Wire Global Controls ----
  document.getElementById("btn-rail").onclick = () => {
    gauge.railOpen = !gauge.railOpen;
    document.getElementById("left-rail").classList.toggle("hidden", !gauge.railOpen);
    session.markGaugeOnly(); updateHeader();
  };
  document.getElementById("layout-seg").querySelectorAll("button").forEach((b) => {
    b.onclick = () => {
      gauge.layoutMode = b.dataset.mode;
      document.getElementById("layout-seg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      session.markGaugeOnly(); renderStage(); updateHeader();
    };
  });
  document.getElementById("btn-add-win").onclick = () => {
    if (session.getContent().windows.length >= 4) return;
    const pool = ["hermione_introns", "hodge_hybrid_2_4", "v1_684p", "dream_forge_kp"];
    const used = new Set(session.getContent().windows.map((w) => w.variantId));
    const pick = pool.find((id) => !used.has(id)) || "v1_684p";
    const id = nextWinId++;
    session.edit((ct) => { ct.windows.push({ id, variantId: pick, pinnedFen: null }); });
    evalAllWindows(); renderAll(); toast(`Opened Window W${id} (${VARIANT_MAP[pick].short}).`);
  };
  document.getElementById("btn-undo").onclick = () => { if (session.undo()) { evalAllWindows(); renderAll(); toast("Undone."); } };
  document.getElementById("btn-redo").onclick = () => { if (session.redo()) { evalAllWindows(); renderAll(); toast("Redone."); } };
  document.getElementById("btn-flip").onclick = () => { gauge.flipped = !gauge.flipped; session.markGaugeOnly(); renderStage(); updateHeader(); };
  document.getElementById("btn-seam").onclick = (e) => { gauge.showSeam = !gauge.showSeam; e.currentTarget.classList.toggle("on", gauge.showSeam); session.markGaugeOnly(); renderStage(); updateHeader(); };
  document.getElementById("btn-sculpt").onclick = (e) => {
    gauge.sculptMode = !gauge.sculptMode;
    e.currentTarget.classList.toggle("on", gauge.sculptMode);
    document.getElementById("sculpt-bar").classList.toggle("on", gauge.sculptMode);
    session.markGaugeOnly(); updateHeader();
  };
  document.getElementById("btn-sculpt-done").onclick = () => {
    gauge.sculptMode = false;
    document.getElementById("btn-sculpt").classList.remove("on");
    document.getElementById("sculpt-bar").classList.remove("on");
  };
  document.querySelectorAll("[data-sp]").forEach((b) => {
    b.onclick = () => {
      gauge.sculptPiece = +b.dataset.sp;
      document.querySelectorAll("[data-sp]").forEach((x) => x.classList.toggle("on", x === b));
    };
  });
  document.getElementById("btn-audio").onclick = (e) => {
    gauge.audioOn = !gauge.audioOn;
    e.currentTarget.classList.toggle("on", gauge.audioOn);
    if (gauge.audioOn) playFieldChord({ trauma: 0.2, curl: 0.1 });
  };
  document.getElementById("tick-slider").oninput = (e) => { stopTickAnim(); gauge.tickT = +e.target.value; syncTickUI(); renderStage(); };
  document.getElementById("tick-max-sel").onchange = (e) => {
    gauge.maxTicks = +e.target.value;
    gauge.tickT = gauge.maxTicks;
    evalAllWindows(); syncTickUI(); renderStage();
  };
  document.getElementById("btn-tick-play").onclick = () => { if (gauge.tickPlaying) stopTickAnim(); else startTickAnim(); };
  document.getElementById("chk-auto-anim").onchange = (e) => { gauge.autoAnimate = e.target.checked; };

  // Play modes
  document.getElementById("play-seg").querySelectorAll("button").forEach((b) => {
    b.onclick = () => {
      gauge.playMode = b.dataset.pm;
      document.getElementById("play-seg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      document.getElementById("arena-ctrls").style.display = gauge.playMode === "arena" ? "flex" : "none";
      if (gauge.playMode !== "arena") stopArena();
      if (gauge.playMode === "vs_engine") gauge.humanSide = parseFEN(session.getContent().fen).stm;
      session.markGaugeOnly(); updateHeader();
    };
  });
  aw.onchange = () => { gauge.arenaWhite = aw.value; };
  ab.onchange = () => { gauge.arenaBlack = ab.value; };
  document.getElementById("btn-arena-toggle").onclick = (e) => {
    if (gauge.arenaRunning) stopArena();
    else { gauge.arenaRunning = true; e.currentTarget.textContent = "⏸ Pause Match"; e.currentTarget.className = "btn-sm danger"; tickArena(); }
  };
  document.getElementById("btn-arena-step").onclick = stepEngineMove;
  document.getElementById("btn-new-game").onclick = () => loadPosition(STARTPOS_FEN, "Start Position");
  document.getElementById("btn-step-ai").onclick = stepEngineMove;
  document.getElementById("btn-takeback").onclick = () => { if (session.undo()) { evalAllWindows(); renderAll(); } };
  document.getElementById("btn-load-fen").onclick = () => loadPosition(document.getElementById("fen-input").value, "Custom FEN");
  document.getElementById("btn-copy-fen").onclick = () => { navigator.clipboard?.writeText(session.getContent().fen); toast("Copied FEN."); };
  document.getElementById("btn-copy-ws").onclick = () => {
    const ws = session.exportWorkspace();
    downloadBlobFile(new Blob([JSON.stringify(ws, null, 2)], { type: "application/json" }), "invariant_workstation.eidola-workspace.json");
    toast("Exported Eidola workspace/1 JSON.");
  };
  document.getElementById("btn-copy-pgn").onclick = () => {
    const h = session.getContent().history;
    let pgn = "";
    for (let i = 0; i < h.length; i += 2) pgn += `${(i / 2) + 1}. ${h[i].san} ${h[i + 1] ? h[i + 1].san + " " : ""}`;
    navigator.clipboard?.writeText(pgn.trim());
    toast("Copied PGN.");
  };

  // Exports & Drawers
  document.getElementById("btn-export-svg").onclick = () => {
    const svg = currentSnapshotSvg();
    downloadBlobFile(new Blob([svg], { type: "image/svg+xml" }), `eidola-chess-${Date.now()}.svg`);
    toast("Exported crisp vector SVG snapshot.");
  };
  document.getElementById("btn-export-png").onclick = async () => {
    const svg = currentSnapshotSvg();
    await exportBoardAsPng(svg, `eidola-chess-${Date.now()}.png`);
    toast("Exported high-res PNG snapshot.");
  };
  document.getElementById("btn-drawer-hub").onclick = () => setDrawer("hub");
  document.getElementById("btn-drawer-apis").onclick = () => setDrawer("apis");
  document.getElementById("btn-drawer-notepad").onclick = () => setDrawer("notepad");
  document.getElementById("scrim").onclick = () => setDrawer(null);
  document.querySelectorAll("[data-close-drawer]").forEach((b) => { b.onclick = () => setDrawer(null); });

  // Notepad (Law-8 gauge-safe!)
  const np = document.getElementById("notepad-area");
  np.value = gauge.notepad;
  np.oninput = () => {
    gauge.notepad = np.value;
    try { localStorage.setItem(NOTES_KEY, gauge.notepad); } catch { /* ignore */ }
    session.markGaugeOnly(); updateHeader();
  };
  document.getElementById("btn-stamp-note").onclick = () => {
    const c = session.getContent();
    const qm = encodeTokenMetrics(c.fen);
    const lines = c.windows.map((w) => {
      const r = winResults[w.id] || {};
      return `- **W${w.id} ${r.meta?.short || w.variantId}** \`[${r.meta?.regime || ""}]\`: \`${r.candidates?.[0]?.san || r.bestMove || "—"}\` (${r.scoreLabel || "—"}, ρ=${(r.rho || 0).toFixed(4)})`;
    }).join("\n");
    const stamp = `\n---\n### Snapshot @ Ply ${c.history.length}\n- FEN: \`${c.fen}\`\n- Quotient: \`#q=${qm.token}\` (${qm.bits}b)\n- graphHash: \`${session.graphHash().slice(0, 16)}\`\n${lines}\n`;
    np.value += stamp;
    np.dispatchEvent(new Event("input"));
    toast("Stamped comparison into Notepad (graphHash ◇ still).");
  };
  document.getElementById("btn-teach-scar").onclick = () => {
    const c = session.getContent();
    const last = c.history[c.history.length - 1];
    if (!last) { toast("Play a move first to teach its motif scar."); return; }
    const prevFen = c.history.length >= 2 ? c.history[c.history.length - 2].fenAfter : STARTPOS_FEN;
    const st = parseFEN(prevFen);
    const mv = genLegalMoves(st).find((m) => moveToUci(m) === last.uci);
    if (!mv) return;
    session.edit((ct) => {
      ct.scars.push({ label: `User scar: ${last.san}`, fen: prevFen, mv });
    });
    evalAllWindows(); renderAll();
    toast(`Taught scar "${last.san}" to Hermione Introns.`);
  };
  document.getElementById("btn-export-md").onclick = () => {
    downloadBlobFile(new Blob([np.value], { type: "text/markdown" }), "eidola_chess_field_notes.md");
    toast("Exported .md field notes.");
  };
  document.getElementById("btn-clear-note").onclick = () => {
    np.value = "";
    np.dispatchEvent(new Event("input"));
  };

  // ---- Expose window.eidolaBridge (Eidola Head Automation Contract) ----
  window.eidolaBridge = {
    version: "3.0-native-eidola-workstation",
    graphHash: () => session.graphHash(),
    sigmaHash: () => computeSigmaHash(session.getContent(), winResults),
    gaugeStatus: () => session.gaugeStatus(),
    inventory: () => session.getContent().windows.map((w) => ({
      id: `win_${w.id}`,
      variantId: w.variantId,
      regime: VARIANT_MAP[w.variantId]?.regime,
      pinned: !!w.pinnedFen,
      bestMove: winResults[w.id]?.bestMove || null,
    })),
    exportWorkspace: () => session.exportWorkspace(),
    exportChip: (winId) => session.exportWindowChip(Number(winId) || 1),
    run: (cmd) => {
      const s = String(cmd || "").trim();
      if (s.startsWith("fen ")) { loadPosition(s.slice(4), "Bridge FEN"); return true; }
      if (s.startsWith("move ")) return makeMasterMove(s.slice(5).trim());
      if (s === "hub") { setDrawer("hub"); return true; }
      if (s === "notepad") { setDrawer("notepad"); return true; }
      if (s === "apis") { setDrawer("apis"); return true; }
      return false;
    },
    subscribe: (fn) => session.subscribe(fn),
  };

  // ---- Initial Boot ----
  evalAllWindows();
  recordTimelinePoint();
  renderAll();
  probeLocalBridge().then((info) => {
    bridgeInfo = info;
    const dot = document.getElementById("dot-bridge");
    const txt = document.getElementById("txt-bridge");
    if (info.online) {
      dot.className = "api-dot live";
      txt.textContent = `Bridge ON · SF16:${info.stockfish ? "✓" : "–"} · C++:${info.nativeCpp ? "✓" : "–"}`;
    } else {
      dot.className = "api-dot off";
      txt.textContent = "Standalone offline mode";
    }
    refreshApis(session.getContent().fen);
  });
}
