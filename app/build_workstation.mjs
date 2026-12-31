#!/usr/bin/env node
/**
 * build_workstation.mjs
 * Zero-dependency bundler compiling app/src/* + real evolved genomes into:
 *   1. app/invariant_eidola_workstation.html   (standalone offline Native Eidola App)
 *   2. app/dist/invariant_workstation.eidola-workspace.json (valid @: "workspace/1")
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(APP_DIR, "..");

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

// Load exact verified genomes from monorepo JSON artifacts
const v1Json = JSON.parse(read("versions/v1_invariant_vector_core/arena/champion_genome.json"));
const v2Json = JSON.parse(read("branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json"));
const dfJson = JSON.parse(read("branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json"));
const { VERIFIED_TRAP_SUITE } = await import("../branches/10_eidola_bridge_and_bazaar_chips/hermione_structural_introns.mjs");
const parseSq = (s) => (s && s.length >= 2) ? ((8 - parseInt(s[1], 10)) * 8 + (s.charCodeAt(0) - 97)) : 0;
const intronSeeds = VERIFIED_TRAP_SUITE.slice(0, 6).map((c) => ({
  label: c.label || c.id,
  fen: c.base,
  mv: { from: parseSq(c.trapMove.slice(0, 2)), to: parseSq(c.trapMove.slice(2, 4)) },
}));

const genomes = {
  v1_b64: v1Json.genome_b64,
  v2_b64: v2Json.notree_v2_b64,
  df_kp: dfJson.exported_kpvk_wide_df_genome,
  intron_seeds: intronSeeds,
};

// Strip ESM import/export lines cleanly to bundle into a single zero-dep browser IIFE
function stripModuleSyntax(src) {
  return src
    .replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
    .replace(/^\s*export\s+(?=(?:const|let|var|function|async\s+function|class)\b)/gm, "");
}

const css = fs.readFileSync(path.join(APP_DIR, "src/styles.css"), "utf8");
const jsBundle = [
  "src/eidola_kernel.mjs",
  "src/engines_all_variants.mjs",
  "src/board_svg_renderer.mjs",
  "src/apis_and_ladder.mjs",
  "src/ui_workstation.mjs",
].map((rel) => {
  const src = fs.readFileSync(path.join(APP_DIR, rel), "utf8");
  return `// ===== ${rel} =====\n${stripModuleSyntax(src)}`;
}).join("\n\n");

const safeGenomesJson = JSON.stringify(genomes).replace(/<\//g, "<\\/");
const safeJsBundle = jsBundle.replace(/<\/script/gi, "<\\/script");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Eidola · Invariant Vector Chess Workstation</title>
<meta name="description" content="Native Eidola flagship workstation running 8 chess variants (NoTree-v2, v1 684p, Hermione Introns, Dream-Forge K+P, Hodge 2→4, Stockfish 16 NNUE) with 1–4 tiled or overlapping windows, live tick-by-tick field thinking, Lichess APIs, Hub menu, Notepad, and SVG/PNG export."/>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2324201e'/%3E%3Cpath d='M16 4 28 16 16 28 4 16Z' fill='none' stroke='%23fbbf24' stroke-width='2.6'/%3E%3Ccircle cx='16' cy='16' r='3' fill='%23fbbf24'/%3E%3C/svg%3E"/>
<style>
${css}
</style>
</head>
<body>
<div id="eidola-root"></div>
<script type="application/json" id="ivc-genomes-payload">${safeGenomesJson}</script>
<script>
window.__IVC_GENOMES__ = JSON.parse(document.getElementById("ivc-genomes-payload").textContent);
(() => {
${safeJsBundle}
mountWorkstation(document.getElementById("eidola-root"));
})();
</script>
</body>
</html>
`;

const outHtml = path.join(APP_DIR, "invariant_eidola_workstation.html");
fs.writeFileSync(outHtml, html, "utf8");

// Also emit valid Eidola workspace/1 JSON via the real kernel module
const { buildWorkstationWorkspace, computeGraphHash } = await import("./src/eidola_kernel.mjs");
const defaultContent = {
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  history: [],
  scars: intronSeeds,
  windows: [
    { id: 1, variantId: "notree_v2", pinnedFen: null },
    { id: 2, variantId: "stockfish_16", pinnedFen: null },
  ],
};
const ws = buildWorkstationWorkspace(defaultContent);
fs.mkdirSync(path.join(APP_DIR, "dist"), { recursive: true });
const outWs = path.join(APP_DIR, "dist/invariant_workstation.eidola-workspace.json");
fs.writeFileSync(outWs, JSON.stringify(ws, null, 2), "utf8");

console.log(`Built ${path.relative(ROOT, outHtml)} (${Buffer.byteLength(html)} bytes)`);
console.log(`Built ${path.relative(ROOT, outWs)} (graphHash=${computeGraphHash(defaultContent).slice(0, 16)}, ${intronSeeds.length} intron seeds)`);
