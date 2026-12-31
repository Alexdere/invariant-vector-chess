# Branch 10 · Eidola Bridge, Bazaar Chips & Hermione Structural Introns

> **Regime Stamps**
> - **`[HOST / BRIDGE · EIDOLA INTEROP]`** — `cve1_canon.mjs`, Bazaar `.eidola-recipe.html` packaging, `quotient-orbit-codec.eidola-recipe.html`, `invariant_coherence_explainer.eidola-explain.json`, and `invariant_eidola_bridge.mjs` (`/eidola/*` + `/mcp`).
> - **`[CORE · 0-TREE]`** — `dist/invariant-vector-684p.eidola-recipe.html` (`js/sandbox-1` pure ES2022 leaf embedding the exact 912-char `CHAMPION_B64` 684p Z2 automaton; **0 lookahead tree plies** beyond scoring each legal immediate move's K-tick relaxed board).
> - **`[CORE + ASSOCIATIVE MEMORY · 0-TREE]`** — `hermione_structural_introns.mjs` + `intron_benchmark_results.json`. Clerk-taught trap recall is **NOT** zero-prior field intelligence; Test C explicitly reports false-alarm **phantom scars** on non-local blocker controls.

Isolated bidirectional interoperability branch connecting `invariant-vector-chess` with [`Alexdere/eidola-unified_ag`](https://github.com/Alexdere/eidola-unified_ag) (`v0.6-base_ag` / `v4_ag`).

---

## Eight Laws ↔ Bounded Invariant Vector Coherence

| Eidola Law | Eidola Definition (`README.md`) | Bounded Invariant Vector Chess Counterpart | Regime |
|---|---|---|---|
| **1. Boundary** | Unit = boundary + interior; ports only | Local cell stencil ports (`3×3` Moore + ortho/diag ray + curl only) | `[CORE · 0-TREE]` |
| **2. Closure** | Graph + boundary is itself a `unit/1` | 64-square board lattice packaged as one self-contained pure `unit/1` leaf | `[CORE · 0-TREE]` |
| **3. Identity** | `CVE/1` SHA-256 content address | Lossless `BigInt` Z2 Quotient URL orbit token (`FEN ↔ token`) | `[HOST / BRIDGE · EIDOLA INTEROP]` |
| **4. Authority** | No composite binds a power | `powers: []` inside pure `js/sandbox-1` leaves; zero tree search, I/O, RNG, or `eval` | `[CORE · 0-TREE]` |
| **5. Novelty** | Values come from inputs, constants, or ticks | Every `trauma`, `rho`, `bestMove`, and `fieldScene` derives strictly from `(fen, ticks)` | `[CORE · 0-TREE]` |
| **6. Demand** | Runs when stale and alive | Bounded horizon `K` relaxes only immediate legal candidates on demand | `[CORE · 0-TREE]` |
| **7. Frame** | Conversions agree around every loop | Canonical Z2 white-to-move orientation symmetry | `[CORE · 0-TREE]` |
| **8. Gauge** | Presentation is not content (`◇ still`) | SVG board heat-tint / UI layout / explainer notes never alter `trauma` or `rho` | `[HOST / BRIDGE · EIDOLA INTEROP]` |

---

## Deliverables & Verified Metrics

| File | Regime | Size / Metric |
|---|---|---|
| `cve1_canon.mjs` | `[HOST / BRIDGE · EIDOLA INTEROP]` | Zero-dep `CVE/1` encoder/hasher (`Buffer.compare` raw UTF-8 map sorting); **25/25** official `eidola_canon.json` golden vectors exact (`enc` hex + SHA-256). |
| `pure_chess_core.mjs` | `[CORE · 0-TREE]` | Shared pure-ES2022 `js/sandbox-1` sources (912-char `CHAMPION_B64` 684p NCA + legal move gen + `quotient_url_codec` wrapper) and legal chess helpers. |
| `dist/invariant-vector-684p.eidola-recipe.html` | `[CORE · 0-TREE]` | **42,852 B** offline self-booting Bazaar chip (`unitId` verified). Restricted `node:vm`: `50.33 ms` preset (`2.52 ms/cand`, cold `192.8 ms`, max/cand `5.02 ms`), `scene/1` **102 items** (`<= 155`). |
| `dist/quotient-orbit-codec.eidola-recipe.html` | `[HOST / BRIDGE · EIDOLA INTEROP]` | **48,431 B** offline self-booting Bazaar chip (`unitId` verified). Exact lossless `BigInt` round-trip (`126 bits`, `3.429×` vs FEN-4 on preset), `scene/1` **22 items** (`<= 155`). |
| `dist/invariant_coherence_explainer.eidola-explain.json` | `[HOST / BRIDGE · EIDOLA INTEROP]` | **9,549 B** `eidola-explain/1` blueprint (`6` boxes, `4` wires, inline Eight Laws SVG card, live Pareto + `(k+3)*2^k` seam solver, `scene/1` **31 items** `<= 155`). |
| `hermione_structural_introns.mjs` | `[CORE + ASSOCIATIVE MEMORY · 0-TREE]` | BLAKE2b-512 signed 128-d feature hashing (unit L2 norm), 256-byte (`2048`-bit, `k=6`) Bloom **additive bonus (`+0.6 * overlap`, never a gate)**, `dot < -0.25` antiparallel guard, **1,312 B / intron**. |
| `invariant_eidola_bridge.mjs` | `[HOST / BRIDGE · EIDOLA INTEROP]` | Zero-dep HTTP bridge: CORS + PNA, `GET /eidola/units`, `POST /eidola/eval`, `POST /mcp` (`5` tools, `3` resources). `--self-test` passes cleanly. |

> **Identity note (`computeLeafUnitId` vs `computeCoreLeafUnitId`):** `cve1_canon.mjs` exports both `computeLeafUnitId` (matching the compact bridge contract without `graph: null`, which matches each recipe payload's top-level `unitId`) and `computeCoreLeafUnitId` (matching `@eidola/core`'s `core/src/model.ts:canonicalUnit` with `graph: null`, stored under `seam.coreUnitIdWithGraphNull`). Eidola's `loadWorkspace()` recomputes the `graph: null` ID on import.

---

## Using in Eidola (`v0.6-base_ag` / `v4_ag`)

1. **Bazaar Recipe Chips (Zero Server, 100% Offline):**
   - Open `dist/invariant-vector-684p.eidola-recipe.html` or `dist/quotient-orbit-codec.eidola-recipe.html` directly in any browser, **or**
   - Drag and drop either `.eidola-recipe.html` file onto `eidola-base_ag.html` or `eidola-home-v4_ag.html` to import its exact `eidola-chip/1` / `workspace/1` closure.
2. **Visual Explainer Blueprint:**
   - Open **`✦ Visual Explainer`** inside Eidola and import `dist/invariant_coherence_explainer.eidola-explain.json` to spawn the interactive Leak-Horizon Pareto & `(k+3)*2^k` center-seam laboratory.
3. **Live Runtime / MCP Bridge:**
   ```bash
   node invariant_eidola_bridge.mjs   # default PORT=4101
   ```
   In Eidola **`⚡ Bridge`**, add either:
   - **Runtime:** `http://localhost:4101` (discovers 5 `/eidola/units`: `chess_0tree_eval`, `chess_quotient_encode`, `chess_quotient_decode`, `chess_intron_teach`, `chess_intron_query`)
   - **MCP Streamable HTTP:** `http://localhost:4101/mcp` (exposes the same 5 tools + 3 resources: `eidola://invariant-chess/regime-ledger`, `eidola://invariant-chess/eight-laws-map`, `eidola://invariant-chess/intron-stats`).

---

## Hermione Structural Introns Benchmark (`[CORE + ASSOCIATIVE MEMORY · 0-TREE]`)

Dataset: **18 tactical trap pairs** (`54` verified-legal FENs, `108` verified-legal candidate moves across back-rank mates, hanging queens/rooks, knight forks, skewers, `f7` and corner mates). Stored as **15 introns × 1,312 B = 19.22 KB** (3 symmetric/similar back-rank entries merged via lineage cosine `>= 0.90`). Recall cosine threshold calibrated to **`0.85`** on move-conditioned Z2 motif vectors.

| Phase / Test | Zobrist Clerk Hit | Zobrist Clerk Avoided | Hermione Intron Hit | Hermione Intron Avoided | Mean Trap Cos | Mean Safe Cos | Safe False-Flag |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Phase 1 (Untaught, Stateless 684p 0-Tree)** | — | 14/18 (77.8%) | — | 14/18 (77.8%) | — | — | — |
| **Test A · Exact Seen Positions** | 18/18 (100.0%) | 18/18 (100.0%) | 18/18 (100.0%) | 18/18 (100.0%) | **0.9960** | 0.7707 | 0.0% |
| **Test B · Irrelevant Flank Perturbations** | 0/18 (0.0%) | 14/18 (77.8%) | **18/18 (100.0%)** | **18/18 (100.0%)** | **0.9691** | 0.7432 | 0.0% |
| **Test C · Non-Local Blocker Controls** | 0/18 (0.0% FA) | — | **18/18 (100.0% phantom scar)** | — | **0.9587** | — | — |

### Honest Failure Analysis — Phantom Scars (Test C)
- On **Test B** (shifting 1–2 irrelevant distant flank pawns such as `a7→a6` or `h2→h3`), exact Zobrist hashing avalanches to **0.0% hit**, falling back to the untaught 684p baseline (77.8%). Hermione Structural Introns keep **0.9691** mean cosine on trap moves (vs. **0.7432** on safe moves, `+0.2259` separation margin) and transfer **100.0%** trap avoidance with **0** tree plies.
- On **Test C** (non-local blocker controls where a single added defender, ray blocker, or pawn cut actually *invalidates* the trap), local move-conditioned motif cosine only drops from **0.9691** to **0.9587**. Consequently, at `threshold = 0.85`, the Cortex fires **18/18 (100.0%) false-alarm phantom scars**.
- **Takeaway:** Associative structural memory is a powerful zero-tree *recall/hint* layer over flank noise, **not** a substitute for exact global tactical verification.

---

## Reproducing & Verifying

```bash
node generate_eidola_artifacts.mjs
node hermione_structural_introns.mjs
node invariant_eidola_bridge.mjs --self-test
node test_eidola_bridge.mjs
```
