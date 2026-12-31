# Native Eidola · Invariant Vector Chess Workstation (`app/`)

> **Regime Stamp:** **`[HOST / BRIDGE · EIDOLA INTEROP]`** (hosting all 8 explicitly stamped chess variants — `CORE · 0-TREE`, `CORE+MEM · 0-TREE`, `HYBRID · NON-0T`, and `AUX · TREE` yardsticks clearly labeled in every pane titlebar).

The unified flagship application of [`Alexdere/invariant-vector-chess`](https://github.com/Alexdere/invariant-vector-chess), engineered directly on Eidola's `CVE/1` + `CORE/1` + `WORKSPACE/1` + **Eight Laws** contract (`Alexdere/eidola-unified_ag`).

---

## 1. Quick Start

### Option A — 100% Offline Standalone (`file://`)
Open [`invariant_eidola_workstation.html`](./invariant_eidola_workstation.html) directly in any modern browser. Zero build step, zero CDN, zero server required:
- Pure-JS FIPS 180-4 SHA-256 + `CVE/1` works identically on `file://` (no `crypto.subtle` dependency).
- All evolved genomes (`NoTree-v2` 700p, `v1` 684p, `Dream-Forge K+P Wide` 2,675p, 6 seeded Hermione trap scars) and offline `MicroClassicalAB D3` + built-in ECO fallback are embedded.

### Option B — Live Companion Server (Local Stockfish 16 UCI + `/mcp`)
```bash
node app/eidola_chess_server.mjs
# Open http://localhost:4180/app/invariant_eidola_workstation.html
```
- Serves the entire monorepo statically (`/` and `/app` → flagship workstation).
- Spawns a persistent **Stockfish 16 UCI** worker if `/usr/games/stockfish` (or `STOCKFISH_BIN`) is installed (strictly outside this git repo).
- Compiles `branches/02_uci_and_lichess_bot_bridge/uci_coherent_engine.cpp` lazily into `/tmp/uci_coherent_engine_app` on demand for `2 ms` native C++20 `0-Tree` evaluation.
- Exposes Eidola's External Runtime API (`GET /eidola/units`, `POST` & `GET /eidola/eval`) and MCP Streamable HTTP (`POST /mcp`: 5 tools, 2 resources).

---

## 2. Eidola Law 8 (Gauge Invariance) Contract

| Layer | Examples | Enters `CVE/1` `graphHash`? | Storage |
|---|---|---|---|
| **Content** | Master board `FEN`, move history, taught Hermione scars, open windows `W1..W4`, selected variant, independent pin `FEN` | **Yes** (`◆ edited`, Undo/Redo stack) | `workspace/1` graph |
| **Gauge (Presentation)** | `⊞ Tile` / `⧉ Overlap` / `⊕ Diff`, window `x, y, w, h, z`, overlay mode, `2×2` seam, board flip, tick scrubber `t`, active drawer, **`✎ Notes`** text | **No** (`◇ still`) | Browser state / `localStorage["eidola/chess/notepad/1"]` |
| **Secrets** | Optional Lichess Bot API token (`lip_…`) | **Never** | `localStorage["eidola/keys/1"]` |

---

## 3. `window.eidolaBridge` Automation API
External Eidola heads, extensions, or test scripts can inspect and drive the live workstation:
- `window.eidolaBridge.version` — `"3.0-native-eidola-workstation"`
- `window.eidolaBridge.graphHash()` — canonical `CVE/1` SHA-256 of the active `workspace/1` graph
- `window.eidolaBridge.sigmaHash()` — canonical `CVE/1` SHA-256 of current window observations
- `window.eidolaBridge.gaugeStatus()` — `"still"` or `"changed"`
- `window.eidolaBridge.inventory()` — list of open windows, variants, regime stamps, pin status, and best moves
- `window.eidolaBridge.exportWorkspace()` / `exportChip(winId)` — export `workspace/1` or `eidola-chip/1` JSON
- `window.eidolaBridge.run(cmd)` — `"fen <FEN>"`, `"move <uci>"`, `"hub"`, `"notepad"`, `"apis"`
- `window.eidolaBridge.subscribe(fn)` — subscribe to content/gauge revision events

---

## 4. Rebuild & Verify
```bash
node app/build_workstation.mjs   # rebuild HTML + dist/invariant_workstation.eidola-workspace.json
node app/test_main_app.mjs       # 25/25 CVE/1, Law 8, all 8 variants, SVG export, HTML vm, server --self-test
```

## 5. Known Limits & Honest Notes
- `explorer.lichess.ovh` may return HTTP `401` without a Lichess token in some environments; the workstation falls back cleanly to a compact built-in offline ECO table (or optional `lip_…` token stored strictly in `localStorage["eidola/keys/1"]`).
- `Dream-Forge K+P Wide` applies strictly to 3-piece `WK+WP+BK` positions; outside that domain the pane displays an explicit domain notice and falls back to the 684p field.
- Pawn promotions in click-to-move human play currently auto-promote to Queen (a `Q/R/B/N` picker is listed as a low-hanging-fruit next iteration).
