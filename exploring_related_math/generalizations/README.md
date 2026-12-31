# Generalizations, Literature Attribution & Emergence Analysis

> **Core Focus — Strict No-Tree (`0-Search`) Models:** Every document in this folder analyzes **tiny (`312–700`-parameter), equivariant, contractive cellular fields** acting in sealed bounded spaces **without branching search trees or trajectory rollouts**. Whenever multi-ply engines (`2-ply`, `branch 04` `2→4` ply, `branch 07` `MicroAB`, `branch 08` `Rollout-MPPI-16`) or external tree/rollout frameworks (`Stockfish`, `AlphaZero`, `MPPI`) appear, they are explicitly demarcated as **`[OUTSIDE CORE FOCUS — AUXILIARY YARDSTICK]`**.

This folder steps back from individual board games and drones to ask four hard, zero-hype scientific questions:
1. **Where else does this paradigm actually fit — and where does it *fail*?**
2. **How does it honestly compare to 8 established AI, control, and neuroscience paradigms?**
3. **Which mathematical bricks are borrowed verbatim from existing literature?**
4. **If every brick already exists, is there genuine emergence — or just a neat mashup?**

---

## Suggested Reading Order

| Doc | Question Answered | Plain-English Core Takeaway | Dual-Layer Depth |
| :--- | :--- | :--- | :--- |
| **[`01_generalizing_into_other_spaces.md`](./01_generalizing_into_other_spaces.md)** | *What spaces can Bounded Coherence enter?* | Defines the **5 Minimal Axioms** (sealed walls, irreversible ratchet, exact symmetry, causal stencil, contractive settling), summarizes our **4 tested instantiations** (Chess, Hex, Go, Drone), blueprints **6 concrete new target spaces**, and exposes **open-world LLM text** as the diagnostic anti-example. | Formal 6-tuple $\mathfrak{B} = (X, \mathcal{B}_{\text{walls}}, \pi: X \to \mathcal{Q}_{\text{ratchet}}, G_{\text{gauge}}, \mathcal{E}_{\text{stencil}}, \Phi_\theta)$, prototype specs, failure modes |
| **[`02_framework_vs_current_paradigms.md`](./02_framework_vs_current_paradigms.md)** | *How does it stack up against the field?* | Fair, apples-to-apples contrast against **8 established paradigms** (`Stockfish`/`NNUE`, `AlphaZero`/`MuZero`/`KataGo`, `270M Searchless Chess`, `CBF-CLF`/`HJB`, `APF`/Harmonic, `MPC`/`MPPI`, `NCA`/`MPNN`/`DEQ`, Active Inference/`FEP`). | Master 8-row comparison matrix + *Space vs Time vs Parameters* asymptotic scaling |
| **[`03_what_we_borrow_verbatim.md`](./03_what_we_borrow_verbatim.md)** | *What is actually borrowed?* | Radical attribution audit: **virtually zero individual mathematical bricks are invented from scratch.** Credits all 10 major building blocks (Banach 1922 → Dream-Forge Wake-Sleep / CBFs) plus secondary tools. | Brick-by-brick provenance table, exact formulas reused, repo mapping, 20+ literature references |
| **[`04_is_there_true_emergence_and_why.md`](./04_is_there_true_emergence_and_why.md)** | *Is it more than the sum of its parts?* | Tests **Strong Operational Emergence** via a **4-pillar ablation proof** built from real failures in this repo, catalogs **4 emergent couplings**, and draws **3 honest ceilings** where emergence stops cold. | Formal AND-gate emergence criterion, linearized resolvent series $(I - A_x)^{-1}$, Capture-Sharpness Ladder |

---

## Quick-Reference Synthesis Table

| Dimension | Verified Evidence (Exact Repo Numbers) | Honest Qualification / Limit |
| :--- | :--- | :--- |
| **Borrowed Bricks** | 10/10 core math pieces credited verbatim (Banach, Tarski/Aubin, Eckmann/Lim, Cohen–Welling, Gilmer/Mordvintsev, Bai/DEQ, Rechenberg/NES/ES, Lehmer/Knuth, Ames/CBF, Hinton/Tobin/Pinto) | Naming intuition (e.g., *Dream Forge*, *sheaf connection*) ≠ inventing new theorems |
| **Ablation Necessity** | Remove walls/sign → `v0` inverted loss; remove ratchet → `b07` `K+R` **`100.0%` safe / `0.0%` mate**; remove memory/stencil → `b08` `APF` **`5.7%` U-trap** (`MPPI [AUX]`: **`0.0%`**); remove contraction → oscillation/`int8` saturation | Inside `b06` Chess, `NoMemory` & `NoWallReflect` alone stayed close (`47.0%`, `51.0%` head-to-head) |
| **Emergent Ontologies** | Chess `P<N<B<R<Q` & `42.2%` Master moves (`684 B`); Go `2-eye < 1-eye < 0-eye` Gen 10–80 (`509 B`, `200–0` vs Gen-0); `NoTree-v2` **`4.88×`** wire/sink leak split; universal **`leak ∈ [0.2426, 0.2735]`** across Chess/Hex/Go | Need a `K = {2, 4, 6, 12}` sweep to disentangle topological damping from `6`-tick optimal diffusion |
| **Cavity Escape (Physical)** | `b08` `downhill_water` (`312` floats, `6.5 KB` RAM, **`343.8 µs`** on STM32H743): **`62.5%` escaped (`70.0%` U-traps, `75.7%` shear)**, `0%` brownout/VRS | Loses to `Rollout-MPPI-16 [AUX]` on open multi-gap Dense City slaloms (`38.3%` vs `76.7%`) |
| **Intrinsic Risk Signals** | `b06` `trauma` **`T-5` lead time** (`d = +0.591, z = +5.11`); surprising **reversed `rho_csd`** (`d = -0.44..-0.63`, rigid stiffening); `b04 [AUX]` curl-gated `2→4` ply saves **`82.03%`** nodes | `wall_backpressure` alone was null (`|z| ≤ 1.55`); global `curl_frac` had `r = -0.1819` vs 2-ply error |
| **Hard Ceilings** | Chess `v1` **`221.4`** BT Elo vs `MicroAB-D1/D2/D3 [AUX]` **`489.1 / 685.3 / 797.5`**; Go `0-Tree` **`24.5%`** vs `Local-Contact` (`Go-2Ply [AUX]` **`+346.1` Elo**); open-world LLM text lacks Axiom A1/A2 | Cannot match deep search trees, `270M` Searchless Chess, or exact `PSPACE` parity gadgets |

---

## Primary Repository Anchors Referenced
- [`GUIDE_FOR_HUMANS.md`](../../GUIDE_FOR_HUMANS.md) · [`README.md`](../../README.md)
- [`versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md`](../../versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md)
- [`versions/v1_invariant_vector_core/docs/THEORY_INVARIANT_VECTORS.md`](../../versions/v1_invariant_vector_core/docs/THEORY_INVARIANT_VECTORS.md)
- [`branches/01_precedent_and_novelty_explorer/README.md`](../../branches/01_precedent_and_novelty_explorer/README.md)
- [`branches/03_quotient_url_and_living_audio_lab/README.md`](../../branches/03_quotient_url_and_living_audio_lab/README.md)
- [`branches/04_hodge_laplacian_and_pn_hybrid_lab/README.md`](../../branches/04_hodge_laplacian_and_pn_hybrid_lab/README.md) *(auxiliary hybrid)*
- [`branches/05_cross_topology_hex_invariant_lab/README.md`](../../branches/05_cross_topology_hex_invariant_lab/README.md)
- [`branches/06_temporal_continuity_and_wall_backpressure/README.md`](../../branches/06_temporal_continuity_and_wall_backpressure/README.md)
- [`branches/07_viability_kernel_and_dream_forge/README.md`](../../branches/07_viability_kernel_and_dream_forge/README.md)
- [`branches/08_downhill_water_wind_shear_control/README.md`](../../branches/08_downhill_water_wind_shear_control/README.md)
- [`branches/09_go_topological_eye_immortality/README.md`](../../branches/09_go_topological_eye_immortality/README.md)
