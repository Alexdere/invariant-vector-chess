# Invariant Vector Chess — Bounded Coherence Without Tree Search

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25868185.svg)](https://doi.org/10.5281/zenodo.25868185)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)

> **Big-picture synthesis & zero-deletion vault:** Start with **[`WHERE_WE_ARE.md`](./WHERE_WE_ARE.md)** (surface map, *"strange thing in a stranger hat"* deep anatomy, candid novelty audit, and Wins vs. Scoped Walls) and **[`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md)** (`PIN-01..08` next steps + `PARK-01..09` scoped walls with *"look here when stuck"* triggers).

> **New here? Read [`GUIDE_FOR_HUMANS.md`](./GUIDE_FOR_HUMANS.md)** — a warm, jargon-free essay anyone can read straight through (zero calculus or chess programming needed), with optional collapsible Math & Code Boxes tucked neatly aside.

> **Core Focus — Strict No-Tree Models (`0-Search / Pure Field Flow`):**
> The goal of this monorepo is **no-tree intelligence inside bounded spaces**: tiny equivariant cellular fields (`312–700` parameters) that stay calm, coherent, and viable right now **without unrolling multi-ply branching search trees**.
> Whenever a branch includes multi-ply search (`2-ply`, `3-ply`, `4-ply`), selective tactical extensions (`branch 04`), classical alpha-beta (`branch 07`), or rollout sampling (`branch 08`), it is explicitly marked **`[OUTSIDE CORE FOCUS — AUXILIARY YARDSTICK]`** so measuring sticks are never confused with the thesis.

---

## Complete Repository & Lineage Map

| Path | Git Ref | Tree Policy | Headline Verified Result |
|---|---|---|---|
| [`WHERE_WE_ARE.md`](./WHERE_WE_ARE.md) | `v3.1-where-we-are-and-parked-atlas` | **Atlas** | Surface + deep synthesis, nested strangeness critique, candid novelty audit, and complete verified Wins vs. Scoped Walls scoreboard |
| [`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md) · [`parked_and_pinned_ledger.json`](./parked_and_pinned_ledger.json) | `v3.1-where-we-are-and-parked-atlas` | **Vault** | `PIN-01..08` roadmap + `PARK-01..09` zero-deletion scoped walls with exact provenance & *"when stuck"* unpark triggers |
| [`app/invariant_eidola_workstation.html`](./app/invariant_eidola_workstation.html) | `v3.0-native-eidola-workstation` | **Flagship Native Eidola App** | Runs **all 8 variants** (`NoTree-v2`, `v1`, Hermione Introns, Dream-Forge K+P, Hodge `2→4`, Stockfish 16 NNUE) in **1–4 tiled / overlapping / superposed windows**, live `t=0..12` thinking scrubber, Lichess APIs & ladder, Hub menu, Notepad (`◇ still`), SVG/PNG export |
| [`GUIDE_FOR_HUMANS.md`](./GUIDE_FOR_HUMANS.md) | `main` | Guide | Plain-English essay covering the whole paradigm with separate collapsible Math Boxes |
| [`REGIME_AND_PROVENANCE_LEDGER.md`](./REGIME_AND_PROVENANCE_LEDGER.md) | `main` | **Ledger** | 6 explicit regime stamps, anti-smuggling audit across `v0`→`v1`→`branches/01..10`, and Compression-Frontier Principle |
| [`exploring_related_math/`](./exploring_related_math/README.md) | `branch/10-exploring-related-math` | Theory & Probes | 5 formal conjecture families, 3 pure-Python probes (`test_conjectures.py`), Tug-of-War $\infty$-Laplacian & open gaps |
| [`exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md`](./exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md) | `branch/11-eidola-and-hidden-algebra` | **`[EXPLORATORY ALGEBRA]`** | `(6+2)²=36+24+4` zero-prior flux, `L_k=(k+3)·2^k` horizon wall, `Z[i]` rotation-scaling spirals & anti-smuggling filter |
| [`exploring_related_math/generalizations/`](./exploring_related_math/generalizations/README.md) | `branch/10-exploring-related-math` | Theory & Audit | 5 minimal axioms, 6 new spaces, 8-paradigm matrix, 10-brick literature audit, 4-pillar emergence proof |
| [`versions/v0_original_google_doc/`](./versions/v0_original_google_doc/README.md) | `v0.0-original-doc` | Archive | Verbatim Google Doc exports + [WHY_WE_CHANGED_IT.md](./versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md) (inverted loss, 5 LaTeX JS bugs, dead CPU weights) |
| [`versions/v1_invariant_vector_core/`](./versions/v1_invariant_vector_core/README.md) | `v1.0-invariant-core` | CORE (1p) + AUX (2p) | 684p flat `g=0.825` → **`P<N<B<R<Q`**, `leak=0.2633`, `ρ=0.1627`, **`8,233 B`** `js13k` zip |
| [`branches/01_precedent_and_novelty_explorer/`](./branches/01_precedent_and_novelty_explorer/README.md) | `branch/01-precedent-explorer` | CORE (1p) + AUX (2p) | `3,865` CC0 ECO openings, Polyglot `.bin`, live Lichess Masters/Syzygy — **`42.2%`** 1p moves in real Master games |
| [`branches/02_uci_and_lichess_bot_bridge/`](./branches/02_uci_and_lichess_bot_bridge/README.md) | `branch/02-uci-lichess-bot` | CORE (1p) + AUX (2p/3p) | Native C++20 UCI (`2.05 ms` 1p, `6.20 ms` 2p) + Node UCI + Lichess Bot daemon (`--self-test` PASS) |
| [`branches/03_quotient_url_and_living_audio_lab/`](./branches/03_quotient_url_and_living_audio_lab/README.md) | `branch/03-quotient-url-audio` | CORE (1p) + AUX (2p) | Lossless `#q=` codec (`20.4 chars`, `3.63×` vs FEN) + WebAudio synth + **`11,543 B`** `js13k` Deluxe zip |
| [`branches/04_hodge_laplacian_and_pn_hybrid_lab/`](./branches/04_hodge_laplacian_and_pn_hybrid_lab/README.md) | `branch/04-hodge-tactical-hybrid` | **`[OUTSIDE CORE: 2→4 HYBRID]`** | Hodge curl-triggered selective `2→4` ply extension: **`20/24 (83.3%)`**, `-82.03%` nodes vs 3-ply brute |
| [`branches/05_cross_topology_hex_invariant_lab/`](./branches/05_cross_topology_hex_invariant_lab/README.md) | `branch/05-cross-topology-hex` | CORE (1p) + AUX (2p) | 509p $7\times 7$ Hex organism: **`leak=0.2735`**, `ρ=0.2698`, `79.5%` 1p / `86.0%` 2p vs Random |
| [`branches/06_temporal_continuity_and_wall_backpressure/`](./branches/06_temporal_continuity_and_wall_backpressure/README.md) | `branch/06-temporal-wall-backpressure` | **CORE: Strict No-Tree** | 700p **NoTree-v2** (memory, reflective walls, 4.9× dual-leak): **`98–2–0`** vs Random, Blunder Shadow `T-5` `d=+0.59` |
| [`branches/07_viability_kernel_and_dream_forge/`](./branches/07_viability_kernel_and_dream_forge/README.md) | `branch/07-viability-dream-forge` | **CORE: Strict No-Tree** *(+AB aux)* | Exact `K+P`/`K+R` Aubin $C_\infty$ + **Dream Forge** (`-17.6%..-44.6%` fake ledges, `0.0%` `K+R` cliffs); honest `MicroAB` Elo anchor (`221` vs `489–798`) |
| [`branches/08_downhill_water_wind_shear_control/`](./branches/08_downhill_water_wind_shear_control/README.md) | `branch/08-downhill-water-control` | **CORE: Strict No-Tree** *(+MPPI aux)* | **`downhill_water`** 500 Hz drone: **`62.5%` escaped (`70%` U-traps)** vs `34.5%` MPPI; STM32H743 `1/3` PASS (`344/660 µs`, `6.5/42 KB`) |
| [`branches/09_go_topological_eye_immortality/`](./branches/09_go_topological_eye_immortality/README.md) | `branch/09-go-eye-immortality` | **CORE: Strict No-Tree** | 509p $7\times 7$ Go: **`leak=0.2183`** (on-disk Gen-49 JSON; `0.2426` Gen-59 README), monotonic **`2-eye < 1-eye < 0-eye`** Gen 10–80, **`200–0`** vs Gen-0 |
| [`branches/10_eidola_bridge_and_bazaar_chips/`](./branches/10_eidola_bridge_and_bazaar_chips/README.md) | `branch/11-eidola-and-hidden-algebra` | **`[HOST / EIDOLA]`** + **`[CORE + MEMORY · 0-TREE]`** | `25/25` `CVE/1` exact, 2 Bazaar `.eidola-recipe.html` chips, `eidola-explain/1`, `/mcp` bridge, Hermione `0-Tree` introns (`18/18` near-neighbor vs `0/18` Zobrist; `18/18` honest phantom scars) |

---

## Universal Findings Across 4 Distinct Topologies
- **Contractive Leak Band (with Honest Caveat):** Chess (`0.2633`) · Hex (`0.2735`) · Go (`0.2183` on-disk `go_metrics.json`) — exact `0.000e+0` $\mathbb{Z}_2$ symmetry error in all three. *(Note: all three arenas initialize `leak` at `0.255`; see [`exploring_related_math/experiments/test_conjectures.py`](./exploring_related_math/experiments/test_conjectures.py) for the true interior Pareto bowl at `K=10..32` and stability boundary `λ_crit ≈ 0.283–0.285`.)*
- **No-Tree Structure Emerges Without Priors:** Piece hierarchy (`P < N < B < R < Q`) in Chess, **Two-Eye ($\beta_1 \ge 2$) immortality** in Go, **4.9× timescale wire/sink split** in NoTree-v2, and **U-trap canyon escape** in `downhill_water` (`62.5%` vs `0%` PID/MPPI on U-traps!).
- **Honest Limits Discovered:** Viability (`100%` safe inside $C_\infty$) does not automatically produce progress (`0%` `K+R` conversion without a Lyapunov funnel); rigid contraction (`rho_csd`) *speeds up* rather than slows down before chess collapses; and `v1` 684B 0-search sits at `+221` Bradley-Terry Elo vs `Random=0` (`MicroAB-D1` = `+489`, `D2` = `+685`, `D3` = `+798`).

## License, Citation & Provenance
- **Dual License:** Free and open-source under **GNU `AGPL-3.0-or-later`** ([`LICENSE`](./LICENSE)) — derivatives and network-accessible services must remain open and preserve [`NOTICE`](./NOTICE). For closed-source / proprietary commercial integration, see [`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md). Contributors grant dual-licensing rights per [`CONTRIBUTING.md`](./CONTRIBUTING.md).
- **Citation & DOI:** Click GitHub's *"Cite this repository"* button ([`CITATION.cff`](./CITATION.cff)). Concept DOI: [`10.5281/zenodo.25868185`](https://doi.org/10.5281/zenodo.25868185) ([`.zenodo.json`](./.zenodo.json)).
- **Cryptographic Provenance & Vault:** [`PROVENANCE_MANIFEST.json`](./PROVENANCE_MANIFEST.json) anchors every file under Eidola's canonical `CVE/1` SHA-256 root (`content_cve1_root`). Tag pushes (`v*`) automatically run [`.github/workflows/provenance-release.yml`](./.github/workflows/provenance-release.yml) to verify the manifest and attach `SHA256SUMS.txt`, RFC-3161 FreeTSA `.tsr`, and OpenTimestamps `.ots` proofs. Full governance, public/private split pattern (`release_and_split.mjs`), random notes/Notion intake (`note_intake.mjs`), and append-only Google Drive Master Vault (`drive_vault_sync.mjs` + [`DOCUMENTS_INVENTORY.md`](./docs/inventory/DOCUMENTS_INVENTORY.md)) live in **[`docs/PROVENANCE_ORGANIZATION_AND_LLM_PLAYBOOK.md`](./docs/PROVENANCE_ORGANIZATION_AND_LLM_PLAYBOOK.md)** and **[`llms.txt`](./llms.txt)**.
- **Generalized `notree-core` & `NoTree-Bench` (`v3.3.0`):** See [`notree_core/README.md`](./notree_core/README.md), [`notree_core/contracts.mjs`](./notree_core/contracts.mjs), [`adapters/`](./adapters/connectx_adapter.mjs), and [`notree_bench/run_notree_bench.mjs`](./notree_bench/run_notree_bench.mjs) (`24` canonical `CVE/1` receipts, `PIN-05` `K+R` `97.5%` mate, `PIN-06` `11.1%` phantom scars, `PARK-09` 60-run `λ_0` sweep, and a `61 B` strict `0-Tree` Kaggle ConnectX agent hitting `100%` JS / `99%` Python vs Random and `39.0%` vs Depth-4 Alpha-Beta).
- **Reuse on Other Repos:** Run [`tools/provenance_kit/stamp_repo.mjs`](./tools/provenance_kit/README.md) with `--init` or [`batch_github_provenance.mjs`](./tools/provenance_kit/batch_github_provenance.mjs) across GitHub (`12/12` active repos verified full-stack).

## Verify Everything
```bash
node verify_monorepo.mjs
```
