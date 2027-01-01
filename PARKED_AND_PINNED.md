# Parked Scoped Walls & Pinned Next Steps

> **Modeled on [`Alexdere/eidola-unified_ag/docs/PARKED.md`](https://github.com/Alexdere/eidola-unified_ag):**  
> **Parking is NOT deletion.** Every mechanism, code path, benchmark, and hypothesis listed below **stays alive and verified** in this repository. We never delete an idea because it hit a wall in one regime, and we never assume a wall holds outside the exact boundary conditions where we observed it.  
>
> Big-picture synthesis: **[`WHERE_WE_ARE.md`](./WHERE_WE_ARE.md)** · Regime rules: **[`REGIME_AND_PROVENANCE_LEDGER.md`](./REGIME_AND_PROVENANCE_LEDGER.md)** · Machine-readable twin: **[`parked_and_pinned_ledger.json`](./parked_and_pinned_ledger.json)**.

---

## 1. Pinned Next Steps (`PIN-01` – `PIN-08`)

Workstation low-hanging fruit (`PIN-01..04`) and highest-leverage core/memory/compression experiments (`PIN-05..08`).

| ID | Category | Regime Stamp | Title | Target Files | Done / Success Criterion |
|---|---|---|---|---|---|
| **`PIN-01`** | Workstation | `[HOST / BRIDGE · EIDOLA INTEROP]` | **Batch PGN / Lichess Game Importer & Auto-Blunder-Shadow (`T−5`) Scanner** | `app/src/` | Paste any PGN or Lichess game ID; scrub every ply; auto-flag moves where `ch3` threat / `tissue_tear` jumps `1–5` plies before collapse (`branch 06` `d=+0.49..+0.73`) or diverges sharply from Stockfish 16. |
| **`PIN-02`** | Workstation | `[HOST / BRIDGE · EIDOLA INTEROP]` | **Saved Multi-Window Eidola Workspace Presets (`.eidola-workspace.json`)** | `app/src/`, `app/dist/` | 1-click presets (*4-Way No-Tree vs SF16*, *Hermione Flank-Shift Bench*, *K+P Dream-Forge Lab*, *Hodge Curl Overlay*) + drag-and-drop `.eidola-workspace.json` restore preserving Law 8 (`graphHash ◇ still`). |
| **`PIN-03`** | Workstation | `[HOST / BRIDGE · EIDOLA INTEROP]` | **Full Offline `3,865`-ECO Bundle + Promotion Picker + Drag/Keyboard Controls** | `app/build_workstation.mjs`, `branches/01_precedent_and_novelty_explorer/data/eco_openings_cc0.json` | Upgrade 11-entry `OFFLINE_ECO` stub to all `3,865` CC0 ECO entries offline; add `Q/R/B/N` promotion picker, drag-and-drop pieces, and `←/→` (ply/tick), `Space` (play/pause), `F` (flip gauge). |
| **`PIN-04`** | Workstation / Yardstick | `[AUXILIARY YARDSTICK · CLASSICAL / ROLLOUT]` | **Local UCI / Bradley-Terry Elo Gauntlet Runner Panel** | `app/eidola_chess_server.mjs`, `branches/02_uci_and_lichess_bot_bridge/` | Add `run_uci_gauntlet` endpoint to run automated N-game matches between any two registered variants or capped Stockfish levels, exporting live Bradley-Terry Elo + PGN. |
| **`PIN-05`** | Core Research | `[CORE · 0-TREE]` | **Zero-Tree Decaying Hysteresis + Quotient-Rank Funnel on `K+R vs K`** *(v3.3 VERIFIED WIN)* | `notree_core/operators/v3_kr_hysteresis.mjs`, `branches/07_viability_kernel_and_dream_forge/`, `exploring_related_math/experiments/test_conjectures.py` | **PASSED (`v3.3`):** `V3-Hysteresis-0Tree` jumped `K+R vs K` conversion from **`5%` (`2/40`) → `97.5%` (`39/40`)** vs stubborn fleeing (**`40/40` `100%`** vs cage-maximizer) with `0` Rook losses, `0` stalemates, and **`0` tree plies** via `runZeroTreeDecision`. |
| **`PIN-06`** | Core + Memory | `[CORE + ASSOCIATIVE MEMORY · 0-TREE]` | **Ray-Attenuation / Hodge-Curl Gated Hermione Introns** *(v3.3 VERIFIED WIN)* | `notree_core/operators/m1_gated_introns.mjs`, `branches/10_eidola_bridge_and_bazaar_chips/hermione_structural_introns.mjs` | **PASSED (`v3.3`):** Static post-move causal attack-sheaf gate dropped Test C phantom scars **`18/18` (`100%`) → `2/18` (`11.1%`)** and safe false flags **`1/18 → 0/18`** while preserving **`18/18` (`100%`)** Test A and **`17/18` (`94.4%`)** Test B flank-shift transfer at **`0` tree plies**. |
| **`PIN-07`** | Core Research | `[CORE · 0-TREE]` | **Compute-Matched `140`-Gen `NoTree-v2` + `20×20` (`k=2`) Wire Percolation Test** | `branches/06_temporal_continuity_and_wall_backpressure/`, `exploring_related_math/experiments/test_hidden_algebra_lattice.py` | Run `NoTree-v2` for a compute-matched `140` gens with decoupled auxiliary penalties (**`PARK-05`**), AND test if `ch2=0.0859` low-leak fast wires bridge **`PARK-06`**'s `20×20` `int8` horizon wall at fixed `K=6`. |
| **`PIN-08`** | Compression | `[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]` | **`<= 13,312 B` Kolmogorov Compression-Frontier Tri-Layer** | `branches/04_hodge_laplacian_and_pn_hybrid_lab/`, `branches/10_eidola_bridge_and_bazaar_chips/` | Per `REGIME_AND_PROVENANCE_LEDGER.md` §1, measure Elo-per-KB of `684B Field + Curl 2→4 Spike + Compact Gated Introns` inside `13 KB` `js13k` budget, reporting exact marginal Elo of each layer separately. |

---

## 2. Parked Scoped Walls & Dormant Hypotheses (`PARK-01` – `PARK-09`)

*Zero deletion. Every negative, null, paradoxical, or caveat-bearing result stays live in the repo with its exact boundary scope and an explicit trigger for when to revisit it.*

<a id="park-01"></a>
### `PARK-01` — `wall_backpressure` as an Early-Blunder Precursor
- **Regime Stamp:** `[CORE · 0-TREE]`
- **Status:** `PARKED (SCOPED NULL — DO NOT DELETE)`
- **Live Provenance:** [`branches/06_temporal_continuity_and_wall_backpressure/blunder_shadow_study.json`](./branches/06_temporal_continuity_and_wall_backpressure/blunder_shadow_study.json) (`total_collapse_trajectories: 150`, `matched_calm_controls: 150`)
- **What Hit a Wall:** Cohen's `d = −0.10..−0.18` (`|z| ≤ 1.55`) across `T−5..T`, failing to separate tactical collapses from calm controls (while `trauma` hit `d=+0.49..+0.73` and `tissue_tear T−1` hit `d=+0.58`).
- **Exact Boundary Scope:** Observed on **open/semi-open `8×8` chess self-play** where local `ch3` threat overwhelms the signal before pressure waves reflect off the outer board rim.
- **Why It Happened:** Outer walls are far from central tactical clashes at `K=6` under `λ=0.2633` diffusion attenuation.
- **Unpark Trigger (Look Here When Stuck On…):** Closed pawn fortresses, corner-mate cages, `7×7` Go corner life-and-death (`branch 09`), or compartmentalized `20×20` rooms where boundary reflections are the primary geometric signal.

<a id="park-02"></a>
### `PARK-02` — Classical Continuous Critical Slowing Down (`ρ ↑ 1` Before Collapse)
- **Regime Stamp:** `[CORE · 0-TREE]` / `[EXPLORATORY ALGEBRA]`
- **Status:** `PARKED (SIGN-REVERSED BY DISCRETE SPECTRAL STIFFENING)`
- **Live Provenance:** [`branches/06_temporal_continuity_and_wall_backpressure/blunder_shadow_study.json`](./branches/06_temporal_continuity_and_wall_backpressure/blunder_shadow_study.json) · [`exploring_related_math/experiments/test_conjectures.py`](./exploring_related_math/experiments/test_conjectures.py) (Exp 3) · [`conjecture_test_results.json`](./exploring_related_math/experiments/conjecture_test_results.json)
- **What Hit a Wall:** Expected `ρ_csd ↑ 1` before collapse; empirically **reversed** to `d = −0.44..−0.63` (`z = −3.77..−5.49`) across all plies `T−5..T`.
- **Exact Boundary Scope:** **Discrete degree-pinching graphs** (`focal_legal_degree: 28 → 0`) where removing edges increases Dirichlet wall absorption (Faber-Krahn domain shrinking), driving `ρ_6` down `0.8931 → 0.2171 = (1−λ)^5` while trauma rises `0.014 → 3.518`.
- **Why It Happened:** Continuous fold-bifurcation CSD (`x_{t+1} = x_t + r + x_t^2`) pushes the Jacobian eigenvalue up toward `+1`; discrete cellular pinching severs coupling and accelerates pure leaky decay toward `(1−λ)`.
- **Unpark Trigger (Look Here When Stuck On…):** Smooth **continuous** control manifolds near saddle-node/pitchfork bifurcations (e.g., `branch 08` continuous hover-to-stall boundary). *Note:* Keep **inverted `ρ ↓` stiffening** active for discrete trap/zugzwang detection!

<a id="park-03"></a>
### `PARK-03` — Pure Aubin Viability Barrier ($C_\infty$) as a Standalone Win Driver
- **Regime Stamp:** `[CORE · 0-TREE]`
- **Status:** `PARKED (SAFETY ≠ PROGRESS — BRIDGED IN v3.3 BY PIN-05)`
- **Live Provenance:** [`branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json`](./branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json) · [`exploring_related_math/experiments/test_conjectures.py`](./exploring_related_math/experiments/test_conjectures.py) (Exp 2) · [`notree_core/operators/v3_kr_hysteresis.mjs`](./notree_core/operators/v3_kr_hysteresis.mjs) (`v3.3`)
- **What Hit a Wall:** On `K+R vs K`, Dream Forge achieved **`0.0%` fake ledges** and **`100.0%` 100-ply viability survival**, yet **`0.0%` checkmate conversion** across Tiny/Base/Wide (vs `100%` `MicroAB-D2/D3`).
- **Exact Boundary Scope:** **Memoryless deterministic `0-Tree` fields** on cyclic graphs containing large equi-viable plateaus where safety sets do not encode a downhill progress gradient.
- **Why It Happened:** Staying strictly inside $C_\infty$ prevents falling off cliffs, but gives zero tie-breaking force to shrink the opponent's cage when adjacent safe states have nearly flat energy.
- **v3.3 Update (`PIN-05` Real Chess Proof):** [`notree_core/operators/v3_kr_hysteresis.mjs`](./notree_core/operators/v3_kr_hysteresis.mjs) proves on `K+R vs K` that `V3-Hysteresis-0Tree` reaches **`39/40` (`97.5%`) mate** vs stubborn fleeing and **`40/40` (`100%`) mate** vs cage-maximizer with **`0` rook losses**, **`0` stalemates**, and **`treePlies = 0`** (vs memoryless baseline **`2/40` (`5%`) / `0/40` (`0%`)**).
- **Unpark Trigger (Look Here When Stuck On…):** Agents that survive indefinitely yet dither in loops — jump directly to **`PIN-05`** (`Exp 2`'s `0-Tree` decaying visit hysteresis + coarse rank took cyclic DAG convergence from **`0% → 100%`** with `0` tree plies, now proven on real `K+R vs K` chess).

<a id="park-04"></a>
### `PARK-04` — Un-Gated Local Motif Veto in Hermione Structural Introns
- **Regime Stamp:** `[CORE + ASSOCIATIVE MEMORY · 0-TREE]`
- **Status:** `PARKED (NEEDS NON-LOCAL RAY/CURL GATE — BRIDGED IN v3.3 BY PIN-06)`
- **Live Provenance:** [`branches/10_eidola_bridge_and_bazaar_chips/hermione_structural_introns.mjs`](./branches/10_eidola_bridge_and_bazaar_chips/hermione_structural_introns.mjs) · [`intron_benchmark_results.json`](./branches/10_eidola_bridge_and_bazaar_chips/intron_benchmark_results.json) · [`notree_core/operators/m1_gated_introns.mjs`](./notree_core/operators/m1_gated_introns.mjs) (`v3.3`)
- **What Hit a Wall:** After winning Test B (`18/18` flank-shifted transfer vs `0/18` Zobrist), **Test C (non-local blocker controls)** triggered **`18/18` (`100%`) false-alarm phantom scars** (mean trap cosine `0.9587`).
- **Exact Boundary Scope:** Pure **local-neighborhood motif hashing** with zero ray-occupancy or global line-of-sight bit, evaluated on games with **long-range sliding pieces (`B/R/Q`)**.
- **Why It Happened:** Placing a distant blocker neutralizes a pin/skewer globally without changing the local motif fingerprint around the attacked square.
- **v3.3 Update (`PIN-06` Proof):** [`notree_core/operators/m1_gated_introns.mjs`](./notree_core/operators/m1_gated_introns.mjs) adds ray-transmission gating over sliding-ray lines, preserving `Test A` (**`18/18`**) and `Test B` (**`17/18` / `94.4%`**) while cutting `Test C` phantom scars from **`18/18` (`100%`) down to `2/18` (`11.1%`)** and safe false flags from **`1/18` to `0/18`**.
- **Unpark Trigger (Look Here When Stuck On…):** Local associative memories hallucinating old dangers — pair with **`PIN-06`** (ray-transmission / Hodge-curl gating). Also remains immediately viable verbatim on **short-range local games** (`7×7` Go shapes, Hex bridges).

<a id="park-05"></a>
### `PARK-05` — `100`-Gen Multi-Penalty `NoTree-v2` Raw Match Deficit vs `140`-Gen `v1`
- **Regime Stamp:** `[CORE · 0-TREE]`
- **Status:** `PARKED (UNEQUAL BUDGET + COMPETING PENALTIES)`
- **Live Provenance:** [`branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json`](./branches/06_temporal_continuity_and_wall_backpressure/notree_v2_metrics.json) · [`branches/09_go_topological_eye_immortality/go_metrics.json`](./branches/09_go_topological_eye_immortality/go_metrics.json)
- **What Hit a Wall:** `NoTree-v2` (`100` gens, `700p`) crushed Random (`98–2–0`, **`4.88×` dual-leak split**) yet scored **`8–66–26` (`41%` score, `−63` Elo)** against `140`-gen `v1-1Ply` (similarly, `NoTree-v2` `NoMemory` ablation actually nudged `4–86–10` vs Full; and Go Gen-49 scored `55–145` vs `Local-Contact-0Tree`).
- **Exact Boundary Scope:** **Unequal evolution budget** (`100` vs `140` gens) optimizing homeostasis/memory/wall penalties *simultaneously* with raw match survival from Gen 0.
- **Why It Happened:** Competing auxiliary fitness penalties consume CMA-ES variance early before core tactical sensitivity saturates; also `g_charges` collapsed Queen relative to Knight (`Q=0.754 < N=1.177`).
- **Unpark Trigger (Look Here When Stuck On…):** Multi-objective cellular organisms losing to simpler single-objective siblings — run **`PIN-07`** (compute-matched `140` gens + two-stage curriculum: survival first, homeostasis/carry annealed later).

<a id="park-06"></a>
### `PARK-06` — Fixed `K=6` Pure Local `3×3` Diffusion on `L_k = (k+3)·2^k` Grids (`k ≥ 2`)
- **Regime Stamp:** `[EXPLORATORY ALGEBRA]` / `[CORE · 0-TREE]`
- **Status:** `PARKED (STRICTLY LOCAL STENCIL HORIZON WALL)`
- **Live Provenance:** [`exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md`](./exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md) · [`hidden_algebra_results.json`](./exploring_related_math/experiments/hidden_algebra_results.json) (H2)
- **What Hit a Wall:** Under fixed `K=6`, `λ=0.2633`, `int8` floor `ε_q = 0.01181`, and slider X-rays disabled: `8×8` reaches opposite camp at `0.01256` (`> ε_q`), `9×9` drops to `0.00106`, **`20×20` (`k=2`) drops to `4.834e-5` (recursive) / `0.0` (fixed 3-row)**, and **`48×48` (`k=3`) hits exact `0.0`**.
- **Exact Boundary Scope:** Strictly **nearest-neighbor `3×3` stencil** with fixed `K=6` ticks and uniform leak `λ ≈ 0.26`, **without** X-ray slider channels or heterogeneous fast-wire leak channels.
- **Why It Happened:** Light-cone radius is `2K = 12` hops while `48×48` seam-crossing exceeds `12` hops, and exponential attenuation drops far below `int8` step `1.5/127` well before that.
- **Unpark Trigger (Look Here When Stuck On…):** Scaling `0-Tree` fields onto `19×19` Go, `20×20+` strategy maps, or wide sensor grids — pair with **`PIN-07`** (`ch2=0.0859` low-leak fast wires), multi-scale rays, or `K ∝ diam(G)`.

<a id="park-07"></a>
### `PARK-07` — Additive Conjugate Rotation Averaging `½((1+i)ⁿ + (1−i)ⁿ)`
- **Regime Stamp:** `[EXPLORATORY ALGEBRA]`
- **Status:** `PARKED (USEFUL FOR NODAL MASKS, NOT AREA GROWTH)`
- **Live Provenance:** [`exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md`](./exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md) · [`hidden_algebra_results.json`](./exploring_related_math/experiments/hidden_algebra_results.json) (H3)
- **What Hit a Wall:** Additive superposition of opposite spirals `(1+i)^n` and `(1−i)^n` collapses `Re(z_n)` and bounding area to exact **`0.0` at `n = 2, 6, 10, ... ≡ 2 (mod 4)`** (whereas multiplicative alternating `±45°` grows area cleanly `1 → 2 → 4 → 8 ...`).
- **Exact Boundary Scope:** **Linear phase averaging** when monotone norm-preserving scale expansion is the goal.
- **Why It Happened:** Opposite phases cancel destructively at odd multiples of `90°` (`(1+i)^2 = +2i`, `(1−i)^2 = −2i`).
- **Unpark Trigger (Look Here When Stuck On…):** Designing **periodic standing-wave nodal masks**, parity filters, or concentric ring/shell selectors where exact destructive zeros at `n ≡ 2 (mod 4)` are a *feature* rather than a bug!

<a id="park-08"></a>
### `PARK-08` — Aggregate Whole-Board Trauma (`board_trauma`) as a Local King-Safety Readout
- **Regime Stamp:** `[EXPLORATORY ALGEBRA]` / `[CORE · 0-TREE]`
- **Status:** `PARKED (GLOBAL SUM MASKS LOCAL SHIFT)`
- **Live Provenance:** [`exploring_related_math/experiments/hidden_algebra_results.json`](./exploring_related_math/experiments/hidden_algebra_results.json) (H1 `castling_matched_pairs`)
- **What Hit a Wall:** Across 6 matched castling pairs (`4 O-O`, `2 O-O-O`), castling lowered King-square **`ch3` threat `6/6`** and **`king_perturb_l2` `5/6`**, yet lowered whole-board **`board_trauma` only `1/6`**, and `O-O-O` *raised* `f8` threat `2/2`.
- **Exact Boundary Scope:** Using a single **uniform 64-square sum** to score a localized topology move like castling.
- **Why It Happened:** Vacating `e1/e8` changes central flux and piece mobility across dozens of squares, drowning out the local safety drop at the King's new corner pocket.
- **Unpark Trigger (Look Here When Stuck On…):** Move-scoring blind spots where global mobility gains mask local King danger (or castling feels undervalued by a `0-Tree` engine) — decompose the readout into orthogonal channels (King-pocket `ch3` max-norm vs global `ch0..2` flux).

<a id="park-09"></a>
### `PARK-09` — `λ ≈ 0.25` as an Unqualified Universal Physics Constant
- **Regime Stamp:** `[EXPLORATORY ALGEBRA]` / `[CORE · 0-TREE]`
- **Status:** `PARKED -> SHARPENED BY v3.3 60-RUN SWEEP (HORIZON-DEPENDENT ATTRACTOR, NOT λ=0.25)`
- **Live Provenance:** [`REGIME_AND_PROVENANCE_LEDGER.md`](./REGIME_AND_PROVENANCE_LEDGER.md) · [`exploring_related_math/experiments/conjecture_test_results.json`](./exploring_related_math/experiments/conjecture_test_results.json) (Exp 1) · [`exploring_related_math/experiments/park09_lambda_sweep_results.json`](./exploring_related_math/experiments/park09_lambda_sweep_results.json) (`v3.3`)
- **What Hit a Wall:** Chess (`0.2633`), Hex (`0.2735`), and Go (`0.2183` Gen-49 / `0.2426` Gen-59) all appeared to cluster near `0.25`, **but all three arenas initialized at `λ_0 = 0.255`** (`0.08 + 0.35·σ(0)`).
- **Exact Boundary Scope:** Claiming empirical cross-game convergence proves **init-independent** universality before running randomized-`λ_0` controls. *(Meanwhile, Exp 1 independently proved a genuine interior `repo_leaky` Pareto bowl shifting `K=10→0.12`, `K=16→0.20`, `K=32→0.26`, bounded by `λ_crit ≈ 0.283–0.285`.)*
- **Why It Happened:** Short/moderate evolutionary horizons can stay anchored near the initial distribution when the fitness basin around `λ_0` is flat.
- **v3.3 Randomized-`λ_0` 60-Run Sweep:** [`exploring_related_math/experiments/test_park09_lambda_sweep.py`](./exploring_related_math/experiments/test_park09_lambda_sweep.py) ran **`60` runs** across `λ_0` sweeps (`K=6` and `K=12`): **init-independence IS real within a fixed horizon** (`K=6`: `acc = 100%`, `r(λ_0, λ_end) = +0.037`, `between_init_mean_std = 0.012559`), **AND the attractor depends on horizon `K`** rather than locking universally at `0.25` (`λ*(6) = 0.500888` vs `λ*(12) = 0.361457`, `ρ = 0.5012`). Cross-game sweeps matching `λ_0` variance in live Chess/Go/Hex CMA-ES remain open.
- **Unpark Trigger (Look Here When Stuck On…):** Proving true prior-free parameter attractors across topologies — run multi-seed CMA-ES initialized uniformly across `λ_0 ∈ [0.02, 0.48]` at `K ∈ {4, 6, 12, 24}` in live game engines and plot convergence endpoints against Exp 1's bowl and `v3.3`'s `λ*(K)` curve.

---

## 3. Quick Lookup: *"When Stuck On X → Open Y"*

| Future Symptom You Hit | Open Parked Wall | Bridge / Next Step |
|---|---|---|
| Agent stays alive forever but shuffles in safe loops | [`PARK-03`](#park-03) | **`PIN-05`** ([`v3_kr_hysteresis.mjs`](./notree_core/operators/v3_kr_hysteresis.mjs): `97.5%` / `100%` mate, `0` plies) |
| Associative memory flags safe positions after a blocker moves | [`PARK-04`](#park-04) | **`PIN-06`** ([`m1_gated_introns.mjs`](./notree_core/operators/m1_gated_introns.mjs): `100% -> 11.1%` phantom scars) |
| `0-Tree` field goes deaf across a large (`20×20+`) board | [`PARK-06`](#park-06) | **`PIN-07`** (`ch2` fast wires / `K ∝ diam`) |
| Multi-objective evolved field loses to simpler baseline | [`PARK-05`](#park-05) | **`PIN-07`** (matched `140` gens + curriculum) |
| Castling or local King moves look oddly scored | [`PARK-08`](#park-08) | Split `ch3` King-pocket max vs global sum |
| Early blunder warning behaves opposite to CSD textbook | [`PARK-02`](#park-02) | Keep `ρ ↓` discrete stiffening detector |
| Wall reflections seem dead/useless in open games | [`PARK-01`](#park-01) | Re-test in closed fortresses / Go corners |
| Standing-wave mask needs exact periodic zero rings | [`PARK-07`](#park-07) | Reuse `½((1+i)ⁿ + (1−i)ⁿ)` nodal zeros |
| Reviewer challenges `λ ≈ 0.25` cross-game convergence | [`PARK-09`](#park-09) | Check [`test_park09_lambda_sweep.py`](./exploring_related_math/experiments/test_park09_lambda_sweep.py) (`60` runs; `λ*(6)≈0.50 -> λ*(12)≈0.36`); extend to full Chess/Go |
| Need best Elo-per-KB inside `13 KB` budget | `REGIME_AND_PROVENANCE_LEDGER.md` §1 | **`PIN-08`** (explicitly labeled hybrid tri-layer) |
