# Exploring Related Math & Generalizations

A dual-layer research wing (**plain intuitive words first, formal math cleanly alongside**) that formalizes the loosely defined conjectures behind **Strict No-Tree Bounded Coherence**, tests them directly with pure-Python mathematical experiments, surveys what existing mathematics already proves (and where current theory stops silent), audits every brick borrowed verbatim from literature, and evaluates honestly whether locking those bricks together produces **genuine emergence**.

> **Core Focus:** **Strict No-Tree (`0-Search`) Models** — systems that replace multi-ply tree search with contractive state-to-state field relaxation inside sealed boundaries. Out-of-core tree/rollout baselines are always explicitly tagged `[OUTSIDE CORE FOCUS — AUXILIARY YARDSTICK]`.

---

## Reading Order

1. **[`01_from_intuition_to_formal_conjectures.md`](./01_from_intuition_to_formal_conjectures.md)** — Translates 5 core intuitions into naive formalizations (showing exact counterexamples where they fail!) and sharp formal variants (`1A/1B`, `2A`, `3A`, `4`, `5`), backed by real repo metrics.
2. **[`02_what_current_math_says_and_open_gaps.md`](./02_what_current_math_says_and_open_gaps.md)** — Separates settled theorems (Tarski/Aubin viability, `EXPTIME`/`PSPACE` complexity barriers, Kakutani random-walk duality, **Peres–Schramm–Sheffield–Wilson Tug-of-War $\infty$-Laplacian PDEs**, discrete Hodge theory, Banach/ISS/DEQ) from **6 concrete open mathematical gaps** with laptop-ready first experiments.
3. **[`experiments/test_conjectures.py`](./experiments/test_conjectures.py) → [`experiments/conjecture_test_results.json`](./experiments/conjecture_test_results.json)** — Pure Python 3.12 stdlib verification of 3 core mathematical claims:
   - **Experiment 1 (Leak-Horizon Pareto Bowl):** Compares `screened_harmonic`, `damped_jacobi`, and the actual **`repo_leaky`** rule (`v' = clip((1-λ)v + 0.30*(Pv+b))`). Shows the asymptotic stability boundary `λ_crit ≈ 0.283–0.285`, the true interior Pareto bowl emerging for `K=10..32` (`K=32 → λ*=0.26`), *and* transparently catches that all three arenas initialize `leak` at `0.255` (`go_metrics.json` on disk: `0.2183`, Chess: `0.2633`, Hex: `0.2735`)!
   - **Experiment 2 (Viability Barrier vs. Quotient-DAG Progress):** Reproduces `branch 07`'s `100%` safe / `0%` win paradox exactly (`pure_barrier_deterministic`: `100.0%` survival, `0.0%` win, `100.0%` cycle stall) and proves both exact DAG rank (`100.0%` win, `5.17` steps) and coarse rank + **0-tree decaying hysteresis** (`100.0%` win, `6.04` steps) cure it with zero tree search.
   - **Experiment 3 (Discrete Spectral Stiffening vs. Continuous CSD):** Contrasts continuous fold bifurcation (`eig: 0.1056 → 0.9717`, classic slowing down) against a 64-node degree-pinching bounded lattice (`ρ_6: 0.8931 → 0.2171 = (1-λ)^5`, trauma `0.0141 → 3.5182`) — explaining `branch 06`'s reversed `rho_csd` (`d = -0.44..-0.63`) analytically and numerically.
4. **[`03_hidden_algebra_lattice_scaling_and_rotation.md`](./03_hidden_algebra_lattice_scaling_and_rotation.md)** + **[`experiments/test_hidden_algebra_lattice.py`](./experiments/test_hidden_algebra_lattice.py)** → **[`experiments/hidden_algebra_results.json`](./experiments/hidden_algebra_results.json)** — Tests the `Hidden_Algebra_Depth.txt` conjectures with an explicit 4-tier anti-smuggling filter (`[EXPLORATORY ALGEBRA]`):
   - **H1 (`(6+2)² = 36+24+4` zero-prior flux & castling sanctuary, 32 legal FENs):** `center_2x2` peaks on empty squares (`‖v*‖=0.8417`, `perturb_l2=0.2727`, `+12.5%`); matched-pair castling (`n=6`) cuts `ch3` threat in `6/6` pairs and `king_perturb_l2` in `5/6`, while aggregate `board_trauma` drops in only `1/6` (`O-O-O` raises `f8` threat `2/2`).
   - **H2 (`L_k = (k+3)·2^k` ladder & fixed-tick horizon wall, `λ=0.263262`):** Unique `3a−1 = 2a+2` solution `a=3, L=8`, exact center fractions `1/9, 1/16, 1/25, 1/36, 1/49`, fixed `K=6` bridges `8×8` (`0.01256`) at the `int8` floor (`0.01181`) but hits `4.83e-5` on `20×20` and exact `0.0` on `48×48`.
   - **H3 (`Z[i]` rotation-scaling spirals):** `(1+i)^n` exact period-2 re-alignment; `2+i`, `3+2i`, `4+3i = i(2−i)²` never re-align in `10,000` steps; additive conjugate average hits `0.0` standing-wave nodes at `n=2,6`, whereas multiplicative alternating `±45°` (`(1+i)(1−i)=2`) keeps `det=4^k` with `0°` net torque at even steps.
5. **[`generalizations/`](./generalizations/README.md)** — Four dedicated monographs:
   - [`01_generalizing_into_other_spaces.md`](./generalizations/01_generalizing_into_other_spaces.md) — 5 minimal axioms + 4 tested domains + 6 new target spaces + why unsealed open-world LLMs violate all 5 axioms.
   - [`02_framework_vs_current_paradigms.md`](./generalizations/02_framework_vs_current_paradigms.md) — Apples-to-apples matrix vs 8 established AI & control paradigms.
   - [`03_what_we_borrow_verbatim.md`](./generalizations/03_what_we_borrow_verbatim.md) — Zero-spin 10-brick literature provenance table.
   - [`04_is_there_true_emergence_and_why.md`](./generalizations/04_is_there_true_emergence_and_why.md) — 4-pillar ablation proof, the 4 genuine emergent couplings, and honest complexity ceilings.

## Reproduce the Conjecture Probes
```bash
PYTHONDONTWRITEBYTECODE=1 python3 exploring_related_math/experiments/test_conjectures.py
PYTHONDONTWRITEBYTECODE=1 python3 exploring_related_math/experiments/test_hidden_algebra_lattice.py
```
