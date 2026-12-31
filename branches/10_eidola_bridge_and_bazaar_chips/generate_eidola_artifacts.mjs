#!/usr/bin/env node
/**
 * generate_eidola_artifacts.mjs
 * Regime: [HOST / BRIDGE · EIDOLA INTEROP] (packaging) + [CORE · 0-TREE] (684p leaf)
 *
 * Generates 3 drop-in offline runnable Eidola artifacts into ./dist/:
 *   1. dist/invariant-vector-684p.eidola-recipe.html
 *   2. dist/quotient-orbit-codec.eidola-recipe.html
 *   3. dist/invariant_coherence_explainer.eidola-explain.json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeLeafUnitId, computeCoreLeafUnitId } from "./cve1_canon.mjs";
import { PURE_CHESS_684P_SRC, PURE_QUOTIENT_CODEC_SRC } from "./pure_chess_core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, "dist");
const BAZAAR_PAYLOAD_ID = "eidola-chip-payload";

function escHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function safeScriptJson(v) {
  return JSON.stringify(v, null, 2)
    .replace(/<\//g, "<\\/")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Mirrors Alexdere/eidola-unified_ag/head/src/bazaar-recipe.ts verbatim in
 * payload schema (`#eidola-chip-payload`, `application/vnd.eidola-chip+json`,
 * `@: "eidola-chip/1"`, `@: "workspace/1"`), offline runtime, and SVG scene/1 cap (160).
 */
function buildBazaarRecipeHtml(pkg, regimeStamp) {
  const cleanPkg = {
    "@": "eidola-chip/1",
    label: String(pkg.label || "Eidola Recipe"),
    ...(pkg.kind ? { kind: String(pkg.kind) } : {}),
    unitId: String(pkg.unitId || ""),
    seam: pkg.seam || {},
    badge: pkg.badge || { tone: "pure", label: "core · pure", detail: "Content-addressed Eidola unit." },
    workspace: pkg.workspace,
    ...(pkg.presetValues && Object.keys(pkg.presetValues).length ? { presetValues: pkg.presetValues } : {}),
  };
  const title = cleanPkg.label;
  const shortId = cleanPkg.unitId.startsWith("sha256:")
    ? cleanPkg.unitId.slice(7, 19)
    : cleanPkg.unitId.startsWith("unit:")
      ? cleanPkg.unitId.slice(5, 17)
      : cleanPkg.unitId.slice(0, 12);
  const payload = safeScriptJson(cleanPkg);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escHtml(title)} · Eidola Bazaar Recipe</title>
<style>
:root{--bg:#1c1917;--card:#26221f;--well:#161311;--ink:#f5f5f4;--ink2:#d6d3d1;--ink3:#a8a29e;--ink4:#78716c;--amber:#fbbf24;--ok:#6ee7b7;--no:#fda4af;--edge:rgba(168,162,158,.24);--mono:ui-monospace,'SF Mono','JetBrains Mono',Menlo,Consolas,monospace;--sans:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:radial-gradient(1200px 600px at 18% -10%,rgba(251,191,36,.09),transparent),var(--bg);color:var(--ink);font:14px/1.5 var(--sans);display:flex;align-items:center;justify-content:center;padding:24px}
.shell{width:min(760px,100%);background:var(--card);border:1px solid var(--edge);border-radius:16px;box-shadow:0 28px 80px rgba(0,0,0,.55);overflow:hidden}
.hd{padding:18px 22px 14px;border-bottom:1px solid var(--edge);background:rgba(20,17,15,.7);display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.eyebrow{font:600 10px var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--amber)}
h1{margin:4px 0 6px;font-size:21px;font-weight:600;letter-spacing:-.01em}
.badges{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font:10.5px var(--mono)}
.pill{padding:2px 8px;border-radius:999px;border:1px solid var(--edge);background:rgba(255,255,255,.04);color:var(--ink2)}
.pill.seam{color:var(--ok);border-color:rgba(110,231,183,.38);background:rgba(16,185,129,.1)}
.pill.regime{color:var(--amber);border-color:rgba(251,191,36,.38);background:rgba(251,191,36,.1)}
.body{padding:20px 22px;display:flex;flex-direction:column;gap:16px}
.sec-h{font:600 10px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--ink4);margin-bottom:8px}
.ins{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.field{display:flex;flex-direction:column;gap:4px}
.field label{font:600 11px var(--mono);color:var(--ink2);display:flex;justify-content:space-between}
.field label span{color:var(--ink4);font-weight:400}
.field input{width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--edge);background:var(--well);color:var(--ink);font:12.5px var(--mono);outline:none}
.field input:focus{border-color:var(--amber)}
.outs{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
.out-card{background:var(--well);border:1px solid rgba(251,191,36,.28);border-radius:11px;padding:12px 14px}
.out-card.wide{grid-column:1 / -1}
.out-lbl{font:600 10.5px var(--mono);color:var(--ink3);text-transform:uppercase;letter-spacing:.1em;margin-bottom:4px}
.out-num{font:600 24px/1.15 var(--mono);color:var(--amber);word-break:break-word}
.out-pre{margin:0;font:12px/1.5 var(--mono);color:var(--ink2);white-space:pre-wrap;word-break:break-word;max-height:240px;overflow:auto}
.val-scene svg{width:100%;height:auto;border-radius:8px;display:block}
.err{color:var(--no);font:12px var(--mono)}
.ft{padding:12px 22px;border-top:1px solid var(--edge);background:rgba(20,17,15,.55);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font:11px var(--mono);color:var(--ink4)}
button{font:600 11.5px var(--mono);padding:6px 12px;border-radius:8px;border:1px solid var(--edge);background:#302b27;color:var(--ink);cursor:pointer}
button:hover{border-color:var(--amber);color:var(--amber)}
button.pri{background:var(--amber);border-color:var(--amber);color:#181410}
button.pri:hover{background:#fcd34d;color:#181410}
</style>
</head>
<body>
<div class="shell">
  <header class="hd">
    <div>
      <div class="eyebrow">&#x2B21; Eidola Bazaar Recipe · Offline Self-Booting Chip</div>
      <h1 id="r-title">${escHtml(title)}</h1>
      <div class="badges">
        <span class="pill regime">${escHtml(regimeStamp)}</span>
        <span class="pill seam" id="r-seam">${escHtml(cleanPkg.badge.label)}</span>
        <span class="pill" title="${escHtml(cleanPkg.unitId)}">unit ${escHtml(shortId)}</span>
        <span class="pill" id="r-lang">loading…</span>
      </div>
    </div>
    <div>
      <button id="b-copy" class="pri">Copy eidola-chip/1 JSON</button>
    </div>
  </header>
  <main class="body">
    <div id="r-note" style="font-size:12px;color:var(--ink3)">${escHtml(cleanPkg.badge.detail)}</div>
    <section id="r-in-sec" style="display:none">
      <div class="sec-h">Inputs</div>
      <div class="ins" id="r-ins"></div>
    </section>
    <section>
      <div class="sec-h">Live Output</div>
      <div class="outs" id="r-outs"></div>
    </section>
  </main>
  <footer class="ft">
    <span>Runs offline anywhere · Drag this <code>.html</code> file onto any Eidola Base or Home canvas to import its exact closure.</span>
  </footer>
</div>
<script type="application/vnd.eidola-chip+json" id="${BAZAAR_PAYLOAD_ID}">${payload}</script>
<script>
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rawEl = document.getElementById(${JSON.stringify(BAZAAR_PAYLOAD_ID)});
  const rawJson = rawEl.textContent.trim();
  const pkg = JSON.parse(rawJson);
  const ws = pkg.workspace || {};
  const normPort = (p) => Array.isArray(p)
    ? { name: p[0], dir: p[1], shape: p[2] || "any", frame: p[3] || null }
    : (p && typeof p === "object" ? { name: p.name, dir: p.dir, shape: p.shape || "any", frame: p.frame || null } : p);
  const normUnit = (raw) => {
    if (!raw || typeof raw !== "object") return null;
    if (raw.leaf || raw.host) {
      const h = raw.leaf || raw.host;
      return {
        cls: h.cls || "pure",
        ports: (h.ports || []).map(normPort),
        powers: h.powers || [],
        body: h.body || { "@": "host/1", lang: h.lang, src: h.src },
      };
    }
    return raw;
  };
  const units = {};
  for (const [k, v] of Object.entries(ws.units || {})) units[k] = normUnit(v);
  const rootPane = (ws.root && ws.root.panes && (ws.root.panes.chip || Object.values(ws.root.panes)[0])) || null;
  const rootUnit = rootPane ? units[rootPane.unit] : null;
  document.getElementById("r-lang").textContent = (rootUnit && rootUnit.body && rootUnit.body.lang) || "js/sandbox-1";
  const compiled = rootUnit && rootUnit.body && (rootUnit.body.lang === "js" || rootUnit.body.lang === "js/sandbox-1")
    ? new Function(rootUnit.body.src)()
    : () => ({ _info: "Unsupported unit runtime" });

  function renderScene(v) {
    const w = Math.max(40, Math.min(800, Number(v.w) || 360));
    const h = Math.max(40, Math.min(600, Number(v.h) || 360));
    const bg = String(v.bg || "#171412");
    const list = Array.isArray(v.shapes) ? v.shapes : Array.isArray(v.items) ? v.items : [];
    const els = list.slice(0, 160).map((sh) => {
      const t = String(sh.t || sh.type || sh.k || sh.kind || "").toLowerCase();
      const sw = sh.strokeWidth ?? sh.sw;
      const attrs = (sh.fill !== undefined ? ' fill="' + esc(sh.fill) + '"' : "")
        + (sh.stroke !== undefined ? ' stroke="' + esc(sh.stroke) + '"' : "")
        + (sw !== undefined ? ' stroke-width="' + esc(sw) + '"' : "");
      if (t === "rect") return '<rect x="' + (sh.x||0) + '" y="' + (sh.y||0) + '" width="' + (sh.w||0) + '" height="' + (sh.h||0) + '" rx="' + (sh.rx||0) + '"' + attrs + '/>';
      if (t === "circle") return '<circle cx="' + (sh.cx||0) + '" cy="' + (sh.cy||0) + '" r="' + (sh.r||0) + '"' + attrs + '/>';
      if (t === "line") return '<line x1="' + (sh.x1||0) + '" y1="' + (sh.y1||0) + '" x2="' + (sh.x2||0) + '" y2="' + (sh.y2||0) + '"' + attrs + '/>';
      if (t === "path") return '<path d="' + esc(sh.d||"") + '"' + attrs + '/>';
      if (t === "text") return '<text x="' + (sh.x||0) + '" y="' + (sh.y||0) + '" font-size="' + (sh.size||12) + '" font-family="ui-monospace,monospace"' + (sh.fill ? ' fill="' + esc(sh.fill) + '"' : ' fill="#efedeb"') + '>' + esc(sh.text||"") + '</text>';
      return "";
    }).join("");
    return '<div class="val-scene"><svg viewBox="0 0 ' + w + ' ' + h + '" style="background:' + esc(bg) + '">' + els + '</svg></div>';
  }

  function renderVal(v) {
    if (v === undefined) return '<div class="out-pre" style="color:var(--ink4)">—</div>';
    if (v && typeof v === "object" && v["@"] === "scene/1") return renderScene(v);
    if (typeof v === "number") return '<div class="out-num">' + esc(Number.isInteger(v) ? v : +v.toFixed(6)) + '</div>';
    if (typeof v === "boolean") return '<div class="out-num" style="color:' + (v ? "var(--ok)" : "var(--no)") + '">' + (v ? "true" : "false") + '</div>';
    if (typeof v === "string") return '<pre class="out-pre">' + esc(v) + '</pre>';
    return '<pre class="out-pre">' + esc(JSON.stringify(v, null, 2)) + '</pre>';
  }

  function parseInput(raw) {
    const s = String(raw).trim();
    if (s === "") return undefined;
    if (s === "true") return true;
    if (s === "false") return false;
    if (s === "null") return null;
    if (/^[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?$/i.test(s)) return Number(s);
    return raw;
  }

  const ins = ((rootUnit && rootUnit.ports) || []).filter((p) => p.dir === "in");
  const outs = ((rootUnit && rootUnit.ports) || []).filter((p) => p.dir === "out");
  const preset = pkg.presetValues || {};
  const inValues = {};
  const inHost = document.getElementById("r-ins");
  const outHost = document.getElementById("r-outs");

  if (ins.length) {
    document.getElementById("r-in-sec").style.display = "";
    ins.forEach((p) => {
      const def = Object.prototype.hasOwnProperty.call(preset, p.name) ? preset[p.name] : "";
      inValues[p.name] = def;
      const div = document.createElement("div");
      div.className = "field";
      div.innerHTML = '<label>' + esc(p.name) + '<span>' + esc(p.shape || "any") + '</span></label><input data-in="' + esc(p.name) + '" value="' + esc(String(def)) + '"/>';
      inHost.appendChild(div);
      div.querySelector("input").addEventListener("input", (e) => {
        const parsed = parseInput(e.target.value);
        if (parsed === undefined) delete inValues[p.name];
        else inValues[p.name] = parsed;
        evalAndPaint();
      });
    });
  }

  function evalAndPaint() {
    try {
      const t0 = performance.now();
      const res = compiled(inValues, { config: rootPane ? rootPane.config : null }) || {};
      const ms = (performance.now() - t0).toFixed(2);
      const keys = outs.length ? outs.map((p) => p.name) : Object.keys(res);
      outHost.innerHTML = keys.map((k) => {
        const v = res[k];
        const wide = (v && typeof v === "object" && (v["@"] === "scene/1" || Array.isArray(v))) || (typeof v === "string" && v.length > 24);
        return '<div class="out-card' + (wide ? " wide" : "") + '"><div class="out-lbl">' + esc(k) + (k === keys[keys.length - 1] ? ' · ' + ms + ' ms' : '') + '</div>' + renderVal(v) + '</div>';
      }).join("");
    } catch (err) {
      outHost.innerHTML = '<div class="out-card wide"><div class="err">' + esc(err && err.message ? err.message : err) + '</div></div>';
    }
  }

  document.getElementById("b-copy").addEventListener("click", async (e) => {
    try {
      await navigator.clipboard.writeText(rawJson);
      e.target.textContent = "Copied eidola-chip/1!";
      setTimeout(() => { e.target.textContent = "Copy eidola-chip/1 JSON"; }, 1800);
    } catch {
      prompt("Copy eidola-chip/1 JSON:", rawJson);
    }
  });

  evalAndPaint();
})();
</script>
</body>
</html>
`;
}

function buildRecipe1() {
  const ports = [
    ["fen", "in", "str", null],
    ["ticks", "in", "num", null],
    ["bestMove", "out", "str", null],
    ["trauma", "out", "num", null],
    ["rho", "out", "num", null],
    ["legalCount", "out", "num", null],
    ["topCandidates", "out", "list", null],
    ["fieldScene", "out", "map", null],
  ];
  const src = PURE_CHESS_684P_SRC;
  const unitId = computeLeafUnitId({ cls: "pure", ports, powers: [], lang: "js/sandbox-1", src });
  const coreUnitId = computeCoreLeafUnitId({ cls: "pure", ports, powers: [], lang: "js/sandbox-1", src });

  const pkg = {
    "@": "eidola-chip/1",
    label: "Invariant Vector Chess · 684p 0-Tree",
    kind: "chip",
    unitId,
    seam: {
      cls: "pure",
      powers: [],
      doors: [],
      pure: true,
      leaves: 1,
      runtimes: ["js/sandbox-1"],
      keepsAlive: [],
      ports: ports.map(([name, dir, shape]) => ({ name, dir, shape })),
      coreUnitIdWithGraphNull: coreUnitId,
      regime: "[CORE · 0-TREE]",
    },
    badge: {
      tone: "pure",
      label: "core · pure · 0-tree",
      detail: "[CORE · 0-TREE] Embedded 684-parameter Z2-invariant NCA + full legal move generator (castling, EP, promotions, king safety). 0 lookahead plies beyond relaxing each legal immediate move for K ticks.",
    },
    workspace: {
      "@": "workspace/1",
      units: {
        [unitId]: {
          leaf: { cls: "pure", ports, powers: [], lang: "js/sandbox-1", src },
        },
      },
      root: {
        panes: {
          chip: { unit: unitId, config: null, mem: null, pinned: false },
        },
        wires: [],
      },
    },
    presetValues: {
      fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
      ticks: 6,
    },
  };
  return buildBazaarRecipeHtml(pkg, "[CORE · 0-TREE]");
}

function buildRecipe2() {
  const ports = [
    ["fenOrToken", "in", "str", null],
    ["canonicalMirror", "in", "bool", null],
    ["token", "out", "str", null],
    ["decodedFen", "out", "str", null],
    ["exactBits", "out", "num", null],
    ["compressionRatio", "out", "num", null],
    ["stratumScene", "out", "map", null],
  ];
  const src = PURE_QUOTIENT_CODEC_SRC;
  const unitId = computeLeafUnitId({ cls: "pure", ports, powers: [], lang: "js/sandbox-1", src });
  const coreUnitId = computeCoreLeafUnitId({ cls: "pure", ports, powers: [], lang: "js/sandbox-1", src });

  const pkg = {
    "@": "eidola-chip/1",
    label: "Quotient Orbit URL Codec · BigInt Z2",
    kind: "chip",
    unitId,
    seam: {
      cls: "pure",
      powers: [],
      doors: [],
      pure: true,
      leaves: 1,
      runtimes: ["js/sandbox-1"],
      keepsAlive: [],
      ports: ports.map(([name, dir, shape]) => ({ name, dir, shape })),
      coreUnitIdWithGraphNull: coreUnitId,
      regime: "[HOST / BRIDGE · EIDOLA INTEROP]",
    },
    badge: {
      tone: "pure",
      label: "core · pure · codec",
      detail: "[HOST / BRIDGE · EIDOLA INTEROP] Exact lossless BigInt binomial C(n,k) quotient-stratum codec (FEN <-> URL-safe Base64url token). Optional Z2 horizontal mirror folding when castling=0 & no EP candidate.",
    },
    workspace: {
      "@": "workspace/1",
      units: {
        [unitId]: {
          leaf: { cls: "pure", ports, powers: [], lang: "js/sandbox-1", src },
        },
      },
      root: {
        panes: {
          chip: { unit: unitId, config: null, mem: null, pinned: false },
        },
        wires: [],
      },
    },
    presetValues: {
      fenOrToken: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
      canonicalMirror: false,
    },
  };
  return buildBazaarRecipeHtml(pkg, "[HOST / BRIDGE · EIDOLA INTEROP]");
}

function buildExplainerBlueprint() {
  const eightLawsSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 430 238">
  <rect width="430" height="238" rx="10" fill="#181513" stroke="#44403c"/>
  <text x="14" y="22" fill="#fbbf24" font-family="monospace" font-size="11.5" font-weight="bold">EIGHT LAWS &lt;-&gt; BOUNDED INVARIANT COHERENCE</text>
  <text x="14" y="37" fill="#a8a29e" font-family="monospace" font-size="9">[HOST / BRIDGE · EIDOLA INTEROP]  |  [CORE · 0-TREE]</text>
  <line x1="14" y1="45" x2="416" y2="45" stroke="#44403c"/>
  <text x="14" y="64" fill="#6ee7b7" font-family="monospace" font-size="9.5">1 Boundary   &lt;-&gt; Local cell ports (Moore + ray stencil only)</text>
  <text x="14" y="84" fill="#6ee7b7" font-family="monospace" font-size="9.5">2 Closure    &lt;-&gt; 64-square board lattice as 1 pure unit/1</text>
  <text x="14" y="104" fill="#93c5fd" font-family="monospace" font-size="9.5">3 Identity   &lt;-&gt; CVE/1 SHA-256 == Quotient orbit token</text>
  <text x="14" y="124" fill="#93c5fd" font-family="monospace" font-size="9.5">4 Authority  &lt;-&gt; 0 powers (pure js/sandbox-1, zero tree/IO)</text>
  <text x="14" y="144" fill="#fbbf24" font-family="monospace" font-size="9.5">5 Novelty    &lt;-&gt; External FEN + tick K drive every value</text>
  <text x="14" y="164" fill="#fbbf24" font-family="monospace" font-size="9.5">6 Demand     &lt;-&gt; Bounded horizon K relaxes live candidates</text>
  <text x="14" y="184" fill="#f9a8d4" font-family="monospace" font-size="9.5">7 Frame      &lt;-&gt; Z2 canonical white-to-move orientation</text>
  <text x="14" y="204" fill="#f9a8d4" font-family="monospace" font-size="9.5">8 Gauge      &lt;-&gt; Display SVG / UI never alters trauma / rho</text>
  <text x="14" y="225" fill="#78716c" font-family="monospace" font-size="8.5">Honesty rule: Hermione Clerk/Cortex is [CORE + ASSOCIATIVE MEMORY]</text>
</svg>`;

  const solverSrc = `return (i) => {
  const leak = Math.max(0.08, Math.min(0.45, Number(i && i.leak !== undefined ? i.leak : 0.24)));
  const ticks = Math.max(1, Math.min(12, Math.round(Number(i && i.ticks !== undefined ? i.ticks : 6))));
  const k = Math.max(1, Math.min(4, Math.round(Number(i && i.centerK !== undefined ? i.centerK : 2))));
  const W = 450, H = 265;
  const gx = 42, gy = 48, gw = 215, gh = 148;
  const items = [
    { k: "text", x: 16, y: 20, text: "[HOST / BRIDGE] Leak-Horizon Pareto & (k+3)*2^k Center Seam", fill: "#fbbf24", size: 11 },
    { k: "text", x: 16, y: 34, text: "leak=" + leak.toFixed(2) + " · K=" + ticks + " · seam k=" + k + " -> " + ((k + 3) * (1 << k)) + " states", fill: "#a8a29e", size: 9.8 },
    // Pareto plot axes
    { k: "rect", x: gx, y: gy, w: gw, h: gh, fill: "#1d1917", stroke: "#44403c", sw: 1 },
    { k: "text", x: gx, y: gy - 6, text: "Contraction rho(K) = (1 - leak)^K", fill: "#d6d3d1", size: 9.5 },
    { k: "text", x: gx + 68, y: gy + gh + 16, text: "Horizon ticks (K)", fill: "#a8a29e", size: 9 },
  ];
  // Grid lines & ticks
  for (let g = 1; g <= 3; g++) {
    const yy = +(gy + (g / 4) * gh).toFixed(1);
    items.push({ k: "line", x1: gx, y1: yy, x2: gx + gw, y2: yy, stroke: "#2b2522", sw: 0.8 });
    items.push({ k: "text", x: 14, y: yy + 3, text: (1 - g * 0.25).toFixed(2), fill: "#78716c", size: 8.5 });
  }
  const pts = [];
  const paretoPts = [];
  for (let t = 1; t <= 12; t++) {
    const rho = Math.pow(1 - leak, t);
    const px = +(gx + ((t - 1) / 11) * gw).toFixed(1);
    const py = +(gy + (1 - rho) * gh).toFixed(1);
    pts.push([px, py]);
    // Effective signal retention vs contractive damping
    const eff = 1 - Math.exp(-t * leak * 1.45);
    const py2 = +(gy + (1 - eff) * gh).toFixed(1);
    paretoPts.push([px, py2]);
    if (t === ticks) {
      items.push({ k: "line", x1: px, y1: gy, x2: px, y2: gy + gh, stroke: "rgba(251,191,36,0.45)", sw: 1.2 });
      items.push({ k: "circle", cx: px, cy: py, r: 4.5, fill: "#fbbf24", stroke: "#171412", sw: 1 });
      items.push({ k: "circle", cx: px, cy: py2, r: 4, fill: "#34d399", stroke: "#171412", sw: 1 });
    }
  }
  items.push({ k: "path", d: pts.map((p, idx) => (idx ? "L" : "M") + p[0] + " " + p[1]).join(" "), stroke: "#fbbf24", sw: 2.2, fill: "none" });
  items.push({ k: "path", d: paretoPts.map((p, idx) => (idx ? "L" : "M") + p[0] + " " + p[1]).join(" "), stroke: "#34d399", sw: 1.8, fill: "none" });

  // Center-seam (k+3)*2^k bar panel
  const bx = 278, by = 48, bw = 156;
  items.push({ k: "text", x: bx, y: by - 6, text: "Seam Growth (k+3)*2^k", fill: "#d6d3d1", size: 9.5 });
  const maxVal = (4 + 3) * (1 << 4);
  for (let kk = 1; kk <= 4; kk++) {
    const val = (kk + 3) * (1 << kk);
    const yy = by + (kk - 1) * 32 + 6;
    const wBar = Math.max(8, Math.round((val / maxVal) * (bw - 46)));
    const active = kk === k;
    items.push({ k: "text", x: bx, y: yy + 13, text: "k=" + kk, fill: active ? "#fbbf24" : "#a8a29e", size: 9.5 });
    items.push({ k: "rect", x: bx + 26, y: yy, w: wBar, h: 18, rx: 3, fill: active ? "#fbbf24" : "#44403c", stroke: active ? "#fef3c7" : "none", sw: 1 });
    items.push({ k: "text", x: bx + 31 + wBar, y: yy + 13, text: String(val), fill: active ? "#fef3c7" : "#a8a29e", size: 9.5 });
  }
  const rhoK = +Math.pow(1 - leak, ticks).toFixed(4);
  const seamStates = (k + 3) * (1 << k);
  const reach = +(1 - Math.exp(-ticks * leak * 1.45)).toFixed(4);
  items.push({ k: "rect", x: 16, y: 224, w: 418, h: 28, rx: 5, fill: "#231f1d", stroke: "#44403c", sw: 0.8 });
  items.push({ k: "text", x: 26, y: 242, text: "rho(" + ticks + ")=" + rhoK.toFixed(4) + "  |  settle=" + (reach * 100).toFixed(1) + "%  |  center-seam=" + seamStates + "  |  0-Tree", fill: "#6ee7b7", size: 10 });
  return {
    rho: rhoK,
    settlePct: +(reach * 100).toFixed(1),
    seamStates,
    scene: { "@": "scene/1", w: W, h: H, bg: "#171412", items }
  };
};`;

  return {
    "@": "eidola-explain/1",
    id: "invariant-coherence-chess",
    title: "Bounded Invariant Coherence & Eidola's Eight Laws",
    glyph: "⬡",
    blurb: "Interactive bridge explainer mapping Eidola's Eight Laws to the 684p 0-Tree Invariant Vector Chess automaton, with live Leak-Horizon Pareto curve and (k+3)*2^k center-seam scaling.",
    instanceName: "Invariant Coherence Lab",
    notes: [
      {
        x: 24,
        y: 16,
        w: 355,
        title: "① Regime Honesty",
        text: "[HOST / BRIDGE · EIDOLA INTEROP] wraps the [CORE · 0-TREE] 684p evaluator (0 lookahead plies). Hermione associative memory is tagged separately as [CORE + ASSOCIATIVE MEMORY · 0-TREE].",
      },
      {
        x: 400,
        y: 16,
        w: 365,
        title: "② Leak-Horizon Pareto & Center Seam",
        text: "Drag leak, horizon ticks K, and seam order k below: higher leak contracts residual rho = (1-leak)^K faster but attenuates distant ray evidence; (k+3)*2^k bounds center-seam coupling without exponential tree blowup.",
      },
    ],
    boxes: [
      { key: "leak", kind: "slider", label: "contraction leak", min: 0.08, max: 0.43, step: 0.01, value: 0.24, x: 24, y: 124, w: 225, h: 102 },
      { key: "ticks", kind: "slider", label: "horizon ticks K", min: 1, max: 12, step: 1, value: 6, x: 24, y: 240, w: 225, h: 102 },
      { key: "centerK", kind: "slider", label: "center seam k", min: 1, max: 4, step: 1, value: 2, x: 24, y: 356, w: 225, h: 102 },
      {
        key: "laws",
        kind: "image",
        label: "Eight Laws <-> Invariant Coherence",
        width: 430,
        height: 238,
        svg: eightLawsSvg,
        x: 272,
        y: 300,
        w: 295,
        h: 175,
      },
      {
        key: "solver",
        kind: "pure",
        label: "pareto & seam solver",
        ins: [["leak", "num"], ["ticks", "num"], ["centerK", "num"]],
        outs: [["scene", "map"], ["rho", "num"], ["settlePct", "num"], ["seamStates", "num"]],
        src: solverSrc,
        x: 272,
        y: 124,
        w: 240,
        h: 162,
      },
      {
        key: "view",
        kind: "pure",
        label: "pareto & seam chart (scene/1)",
        ins: [["s", "map"]],
        outs: [["out", "map"]],
        src: "return (i) => (i.s ? { out: i.s } : {})",
        x: 536,
        y: 124,
        w: 468,
        h: 300,
      },
    ],
    wires: [
      [["leak", "out"], ["solver", "leak"]],
      [["ticks", "out"], ["solver", "ticks"]],
      [["centerK", "out"], ["solver", "centerK"]],
      [["solver", "scene"], ["view", "s"]],
    ],
  };
}

function main() {
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const recipe1Path = path.join(DIST_DIR, "invariant-vector-684p.eidola-recipe.html");
  const recipe1Html = buildRecipe1();
  fs.writeFileSync(recipe1Path, recipe1Html, "utf8");

  const recipe2Path = path.join(DIST_DIR, "quotient-orbit-codec.eidola-recipe.html");
  const recipe2Html = buildRecipe2();
  fs.writeFileSync(recipe2Path, recipe2Html, "utf8");

  const explainerPath = path.join(DIST_DIR, "invariant_coherence_explainer.eidola-explain.json");
  const explainerJson = JSON.stringify(buildExplainerBlueprint(), null, 2) + "\n";
  fs.writeFileSync(explainerPath, explainerJson, "utf8");

  console.log("Generated Eidola artifacts in dist/:");
  console.log(`  - invariant-vector-684p.eidola-recipe.html       (${Buffer.byteLength(recipe1Html, "utf8")} bytes)`);
  console.log(`  - quotient-orbit-codec.eidola-recipe.html        (${Buffer.byteLength(recipe2Html, "utf8")} bytes)`);
  console.log(`  - invariant_coherence_explainer.eidola-explain.json (${Buffer.byteLength(explainerJson, "utf8")} bytes)`);
}

main();
