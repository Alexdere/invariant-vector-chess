/**
 * apis_and_ladder.mjs
 * Live Chess APIs, Local Bridge Stockfish 16 UCI client, Lichess Bot key checker
 * (strictly stored in localStorage["eidola/keys/1"] per Eidola Law 8 — never in graphHash),
 * and procedural WebAudio curl/trauma chord synthesizer.
 */

const CACHE = new Map();
const KEYS_STORAGE = "eidola/keys/1";

function defaultBridgeBase() {
  if (typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)) {
    return window.location.origin;
  }
  return "http://localhost:4180";
}

export function loadLichessToken() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS_STORAGE) || "{}");
    return String(raw.lichessBotToken || "");
  } catch { return ""; }
}

export function saveLichessToken(token) {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS_STORAGE) || "{}");
    if (token) raw.lichessBotToken = String(token).trim();
    else delete raw.lichessBotToken;
    localStorage.setItem(KEYS_STORAGE, JSON.stringify(raw));
  } catch { /* quota */ }
}

async function fetchJson(url, opts = {}, timeoutMs = 4500) {
  const key = (opts.method || "GET") + ":" + url + ":" + (opts.body || "");
  if (!opts.noCache && CACHE.has(key)) return CACHE.get(key);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const out = { ok: true, data };
    if (!opts.noCache) {
      if (CACHE.size > 160) CACHE.delete(CACHE.keys().next().value);
      CACHE.set(key, out);
    }
    return out;
  } catch (err) {
    return { ok: false, error: err?.name === "AbortError" ? "timeout" : String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

const OFFLINE_ECO = {
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR": { eco: "A00", name: "Start Position" },
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR": { eco: "B00", name: "King's Pawn Game (1.e4)" },
  "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR": { eco: "A40", name: "Queen's Pawn Game (1.d4)" },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR": { eco: "B20", name: "Sicilian Defense" },
  "rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR": { eco: "C00", name: "French Defense" },
  "rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR": { eco: "B10", name: "Caro-Kann Defense" },
  "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R": { eco: "C50", name: "Italian Game" },
  "r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R": { eco: "C60", name: "Ruy Lopez" },
  "r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R": { eco: "C80", name: "Ruy Lopez, Open" },
  "rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR": { eco: "D06", name: "Queen's Gambit" },
  "rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR": { eco: "E60", name: "King's Indian Defense" },
};

function ecoFallbackFor(fen) {
  const board = String(fen || "").trim().split(/\s+/)[0] || "";
  const hit = OFFLINE_ECO[board];
  if (!hit) return null;
  return {
    ok: true,
    offlineEco: true,
    data: {
      white: 0, draws: 0, black: 0,
      opening: hit,
      moves: [],
      note: "Offline ECO match (add optional Lichess token in ⚡ APIs for live Masters DB)",
    },
  };
}

function explorerAuthHeaders() {
  const tok = loadLichessToken();
  return tok ? { Authorization: `Bearer ${tok}` } : {};
}

export async function probeLocalBridge(baseUrl = defaultBridgeBase()) {
  let r = await fetchJson(`${baseUrl}/eidola/eval?unit=server_capabilities`, { noCache: true }, 1800);
  if (!r.ok) {
    r = await fetchJson(`${baseUrl}/eidola/eval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "server_capabilities", inputs: {} }),
      noCache: true,
    }, 1800);
  }
  if (!r.ok) return { online: false, baseUrl, error: r.error };
  return { online: true, baseUrl, ...r.data };
}

export async function queryLocalStockfish(fen, { multiPv = 4, depth = 12, baseUrl = defaultBridgeBase() } = {}) {
  const qs = `unit=stockfish_uci_eval&fen=${encodeURIComponent(fen)}&multiPv=${multiPv}&depth=${depth}`;
  let r = await fetchJson(`${baseUrl}/eidola/eval?${qs}`, {}, 5000);
  if (!r.ok) {
    r = await fetchJson(`${baseUrl}/eidola/eval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit: "stockfish_uci_eval", inputs: { fen, multiPv, depth } }),
    }, 5000);
  }
  if (!r.ok || r.data?.error || !r.data?.available) {
    return { ok: false, error: r.data?.error || r.error || "unavailable" };
  }
  return { ok: true, source: "local-stockfish-16", data: r.data };
}

export async function queryLichessCloudEval(fen, multiPv = 4) {
  const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
  const r = await fetchJson(url, {}, 3800);
  if (!r.ok || !r.data?.pvs?.length) {
    return { ok: false, error: r.error || "no-cloud-eval" };
  }
  const pvs = r.data.pvs.map((pv, i) => ({
    rank: i + 1,
    cp: pv.cp ?? (pv.mate !== undefined ? (pv.mate > 0 ? 30000 - pv.mate : -30000 - pv.mate) : 0),
    mate: pv.mate ?? null,
    moves: String(pv.moves || "").split(/\s+/).filter(Boolean),
    bestMove: String(pv.moves || "").split(/\s+/)[0] || null,
  }));
  return {
    ok: true,
    source: "lichess-cloud-sf16",
    data: {
      engine: "Stockfish 16 NNUE (Lichess Cloud)",
      depth: r.data.depth || 0,
      knodes: r.data.knodes || 0,
      pvs,
      bestMove: pvs[0]?.bestMove || null,
      scoreCp: pvs[0]?.cp ?? 0,
    },
  };
}

export async function queryLichessMasters(fen) {
  const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=12&topGames=4`;
  const r = await fetchJson(url, { headers: explorerAuthHeaders() }, 4000);
  if (r.ok) return r;
  return ecoFallbackFor(fen) || { ok: false, error: r.error.includes("401") ? "Offline ECO match (add optional Lichess token in ⚡ APIs for live Masters DB)" : r.error };
}

export async function queryLichessDB(fen) {
  const url = `https://explorer.lichess.ovh/lichess?fen=${encodeURIComponent(fen)}&ratings=2200,2500&speeds=blitz,rapid,classical&moves=10&topGames=3`;
  const r = await fetchJson(url, { headers: explorerAuthHeaders() }, 4000);
  if (r.ok) return r;
  return { ok: false, error: r.error.includes("401") ? "Add optional Lichess token in ⚡ APIs for 2200+ DB" : r.error };
}

export async function querySyzygy7p(fen) {
  const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
  return fetchJson(url, {}, 4000);
}

export async function checkLichessBotAccount(token) {
  if (!token) return { ok: false, error: "No token configured" };
  return fetchJson("https://lichess.org/api/account", {
    headers: { Authorization: `Bearer ${token.trim()}` },
    noCache: true,
  }, 4500);
}

export function countPiecesOnFen(fen) {
  const board = String(fen || "").split(" ")[0] || "";
  let n = 0;
  for (const ch of board) if (/[pnbrqkPNBRQK]/.test(ch)) n++;
  return n;
}

/** Procedural WebAudio Living Chord (inspired by branch 03). */
let audioCtx = null;
export function playFieldChord({ trauma = 0, curl = 0, rho = 0.16 } = {}) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    const baseFreq = 196 + Math.max(-45, Math.min(110, -trauma * 28));
    const tension = Math.min(1, Math.abs(curl) * 1.4 + Math.max(0, rho - 0.15) * 2.2);
    // Calm fifth/maj7 vs tense tritone/min2
    const ratios = tension > 0.55 ? [1, 1.189, 1.414] : [1, 1.26, 1.498];
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.09, now + 0.03);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    master.connect(audioCtx.destination);
    ratios.forEach((r, idx) => {
      const osc = audioCtx.createOscillator();
      osc.type = idx === 2 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(baseFreq * r, now);
      osc.connect(master);
      osc.start(now);
      osc.stop(now + 0.45);
    });
  } catch { /* ignore audio errors */ }
}

/** Curated Main Hub Catalog across the entire monorepo. */
export const ECOSYSTEM_HUB = [
  {
    cat: "Core Flagship & Guides",
    items: [
      { title: "Where We Are & Strange Hat Atlas", path: "../WHERE_WE_ARE.md", regime: "ATLAS", desc: "Surface + deep synthesis, nested strangeness critique, and full Wins vs Scoped Walls scoreboard." },
      { title: "Parked Walls & Pinned Next Steps", path: "../PARKED_AND_PINNED.md", regime: "VAULT", desc: "PIN-01..08 roadmap + PARK-01..09 zero-deletion provenance vault ('look here when stuck')." },
      { title: "Human-Readable Essay Guide", path: "../GUIDE_FOR_HUMANS.md", regime: "GUIDE", desc: "Zero-math-required walkthrough with optional collapsible Math Boxes." },
      { title: "Regime & Anti-Smuggling Ledger", path: "../REGIME_AND_PROVENANCE_LEDGER.md", regime: "LEDGER", desc: "6 explicit regime stamps auditing v0 → v1 → branches/01..10." },
      { title: "v1 Core Proof & js13k Web App", path: "../versions/v1_invariant_vector_core/dist/invariant_nca_chess.html", regime: "CORE · 0-TREE", desc: "684p flat-prior Z2 cellular automaton (8,233 B zip)." },
      { title: "v0 Original Google Doc Audit", path: "../versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md", regime: "ARCHIVE", desc: "Verbatim baseline + inverted-loss & dead-CPU forensic audit." },
    ],
  },
  {
    cat: "Interactive Chess & Tooling Branches",
    items: [
      { title: "01 · Precedent & Novelty Explorer", path: "../branches/01_precedent_and_novelty_explorer/precedent_explorer_app.html", regime: "CORE + DATA", desc: "3,865 CC0 ECO openings, Polyglot .bin, live Lichess Masters/Syzygy." },
      { title: "02 · UCI & Lichess Bot Bridge", path: "../branches/02_uci_and_lichess_bot_bridge/README.md", regime: "CORE + AUX", desc: "Native C++20 UCI (2.05 ms 1-ply) + Lichess Bot NDJSON daemon." },
      { title: "03 · Quotient #q= Codec & Audio", path: "../branches/03_quotient_url_and_living_audio_lab/living_sonification_lab.html", regime: "CORE + GAUGE", desc: "Lossless BigInt URL codec (20.4 chars) + WebAudio + 11.5 KB Deluxe zip." },
      { title: "04 · Hodge-Curl 2→4 Hybrid", path: "../branches/04_hodge_laplacian_and_pn_hybrid_lab/hodge_tactical_inspector.html", regime: "HYBRID 2→4", desc: "Selective 2→4 extension triggered by curl: 20/24 (83.3%), −82% nodes." },
      { title: "06 · NoTree-v2 Temporal & Walls", path: "../branches/06_temporal_continuity_and_wall_backpressure/temporal_continuity_lab.html", regime: "CORE · 0-TREE", desc: "700p cross-turn memory, 4.88× dual-leak split, Blunder Shadow T−5." },
      { title: "07 · Aubin C∞ & Dream Forge", path: "../branches/07_viability_kernel_and_dream_forge/dream_forge_inspector.html", regime: "CORE + AB AUX", desc: "Exact K+P/K+R tablebases, fake-ledge pruning, honest MicroAB Elo." },
    ],
  },
  {
    cat: "Cross-Topology Organisms & Eidola Recipes",
    items: [
      { title: "05 · 7×7 Hex Invariant Organism", path: "../branches/05_cross_topology_hex_invariant_lab/hex_invariant_lab.html", regime: "CORE · 0-TREE", desc: "509p Hex field: leak=0.2735, 79.5% 1p / 86.0% 2p vs Random." },
      { title: "08 · Downhill Water Drone Control", path: "../branches/08_downhill_water_wind_shear_control/urban_canyon_wind_tunnel.html", regime: "CORE · 0-TREE", desc: "500 Hz wind-shear drone: 62.5% escaped (70% U-traps) vs 34.5% MPPI." },
      { title: "09 · 7×7 Go Eye Immortality", path: "../branches/09_go_topological_eye_immortality/go_eye_invariant_lab.html", regime: "CORE · 0-TREE", desc: "509p Go: leak=0.2183 (Gen-49), monotonic 2-eye < 1-eye < 0-eye." },
      { title: "10 · 684p Eidola Bazaar Recipe", path: "../branches/10_eidola_bridge_and_bazaar_chips/dist/invariant-vector-684p.eidola-recipe.html", regime: "EIDOLA CHIP", desc: "Offline self-booting chip; drag onto Eidola Base/Home." },
      { title: "10 · Quotient Codec Bazaar Recipe", path: "../branches/10_eidola_bridge_and_bazaar_chips/dist/quotient-orbit-codec.eidola-recipe.html", regime: "EIDOLA CHIP", desc: "Lossless BigInt #q= codec wrapped as js/sandbox-1 Eidola chip." },
      { title: "10 · Visual Explainer Blueprint", path: "../branches/10_eidola_bridge_and_bazaar_chips/dist/invariant_coherence_explainer.eidola-explain.json", regime: "EIDOLA JSON", desc: "Load inside Eidola Home ✦ Visual Explainer." },
    ],
  },
  {
    cat: "Math Conjectures, Generalizations & Hidden Algebra",
    items: [
      { title: "01 · Intuition → Formal Conjectures", path: "../exploring_related_math/01_from_intuition_to_formal_conjectures.md", regime: "ALGEBRA", desc: "5 conjecture families, naive failures, Pareto bowl & stiffening probes." },
      { title: "02 · Current Math & Open Gaps", path: "../exploring_related_math/02_what_current_math_says_and_open_gaps.md", regime: "ALGEBRA", desc: "Tug-of-War ∞-Laplacian PDEs & 6 laptop-scale open research gaps." },
      { title: "03 · Hidden Algebra & Z[i] Spirals", path: "../exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md", regime: "ALGEBRA", desc: "(6+2)²=36+24+4, (k+3)·2ᵏ horizon wall & anti-smuggling filter." },
      { title: "Generalizations & Emergence Proof", path: "../exploring_related_math/generalizations/04_is_there_true_emergence_and_why.md", regime: "THEORY", desc: "10 borrowed bricks & the irreducible 4-pillar emergence coupling." },
    ],
  },
];
