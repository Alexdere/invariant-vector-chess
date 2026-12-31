# Hidden-Algebra Lattice Scaling and Rotation-Scaling

> **Scope, Style & Regime Legend.** This document filters the raw algebraic hypotheses from `Hidden_Algebra_Depth.txt` through two strict lenses: exact proofs/counterexamples and deterministic pure-Python computational probes in [`experiments/test_hidden_algebra_lattice.py`](./experiments/test_hidden_algebra_lattice.py) (full output in [`experiments/hidden_algebra_results.json`](./experiments/hidden_algebra_results.json)).
>
> Every section uses **dual layers**: plain intuitive words first, crisp mathematics and verbatim data tables alongside. To prevent intuition-smuggling, every claim carries an explicit regime tag:
> - **Exact Proven Math** — holds unconditionally as an algebraic or number-theoretic identity.
> - **Empirically Confirmed Zero-Prior Physics** — measured directly on the deployed 684p `v1` Champion genome (zero `centerBias`, flat `g_0 = 0.825` initialization) or on deterministic elliptic/lattice simulations.
> - **Qualified / Falsified** — partially supported, confounded by boundaries/occupancy, or directly contradicted by our own measurements.
> - **`[EXPLORATORY ALGEBRA]`** — structurally real toy models that generate testable questions without claiming physical universality.
> - **`[ANALOGY / OPEN SPECULATION — NOT CLAIMED AS PROOF]`** — inspiring metaphors (e.g., Collatz, `abc`, quantum gravity) explicitly separated from proved results.

---

## Executive Snapshot of Probes H1–H3

| Probe | Question Tested | Headline Quantitative Result | Verdict Tag |
|---|---|---|---|
| **H1** | Does the zero-prior 684p `v1` Champion field spontaneously express `(6+2)² = 36 + 24 + 4`, and does castling put the King in a lower-trauma / higher-shielding basin? | On **empty squares** (`n = 71/593/586`), `center_2x2` peaks in `‖v*‖` (`0.8417` vs `0.8248` corners) and `perturb_l2` (`0.2727` vs `0.2424`, **`+12.5%`**); on a **pure vacuum board**, `center_2x2` forms a smooth dome (`0.8178` vs `0.8000` corners) with **`7.4×`** lower `curl_23` (`0.0043` vs `0.0316`). Overall zone differences are strongly confounded by `margin_rim` vs `interior_6x6` (`grad_mag = 0.3118` vs `0.1909`). In matched-pair castling (`n = 6`), enemy pressure `ch3` drops in **`6/6`** pairs (`-0.0197`) and `king_perturb_l2` drops in **`5/6`** (`-0.0069`), `O-O` lowers `f8` threat in **`4/4`** (`-0.0079`), `O-O-O` *raises* `f8` threat in **`2/2`** (`+0.0050`), yet total `board_trauma` drops in only **`1/6`** pairs (`+0.0244`). | **Qualified / Partial** (**Empirically Confirmed** geometry & `ch3` shielding; **Falsified** naive "total trauma rewards castling") |
| **H2** | Is `a = 3 → L = 8` unique, does `L_k = (k+3)·2^k` force a `1/(k+3)²` center fraction, and where does fixed-tick `K = 6` relaxation hit a causal horizon wall? | Unique integer solution to `3a − 1 = 2a + 2` on `a ∈ [1, 20]` is **`a = 3, L = 8`**. Ladder `3, 8, 20, 48, 112` has exact rational fractions **`1/9, 1/16, 1/25, 1/36, 1/49`**. At `λ = 0.263262` and fixed `K = 6`: fixed 3-row camps hit **exact `0.0` wall** for `L ≥ 16` (`16×16, 20×20, 48×48`); recursive `L_{k−1}` camps (`seam = 2^k`) cross `8×8` (`0.012560`) and barely graze `20×20` (`4.834×10⁻⁵`), then hit **exact `0.0` wall** on `48×48` (`seam = 8`). | **Exact Proven Math** (algebra/tiling) + **Empirically Confirmed** (horizon wall) |
| **H3** | What happens when you unify discrete rotation and scaling on Gaussian integers `Z[i]`, and how do counter-rotating pairs stabilize it? | `(1+i)^n` gives exact `det = 2^n` and period-2 axis re-alignment (`45°` quincunx, `50/50` symmetric/skew Frobenius energy). `(2+i)`, `(3+2i)`, `(4+3i)` **never** re-align (`min_dist_to_90° > 0` over 10,000 steps; `4+3i = i·(2−i)²` verified). Additive conjugate average `½((1+i)^n + (1−i)^n)` has zero torque **but collapses to `0` at `n = 2, 6`**, whereas multiplicative alternating `±45°` preserves `det = 4^k` with `0°` net angle. Rotating a `2×2` center around a single cell drifts by exact **`√0.5 · |(1+i)^n − 1|`** (`5.7009` at `n = 6`), vs **`0.0`** around its crosshair vertex `(0.5, 0.5)`. | **Exact Proven Math** (`[EXPLORATORY ALGEBRA]` for automaton channel design) |

> **Verification & Reproducibility Note.** All H1–H3 runs are pure Python 3.12 stdlib, deterministic, and leave zero `__pycache__` artifacts. Actual measured runtime in this environment: `57.89s` total (`H1 = 52.85s`, `H2 = 5.01s`, `H3 = 0.03s` — H1 evaluates exact 6-tick relaxations for all 64 perturbation columns on all 32 FENs). The Python port matches `champion_genome.json`'s `quantized_floats` (`leak = 0.263262`, `xray = 0.14936`, and `g_charges = {P:0.560843, N:0.638626, B:0.809058, R:0.904356, Q:1.095877, K:0.66093}`) to `max_err = 2.788×10⁻⁶`.

---

## 1. Why `a = 3` Forces `L = 8`: The Unique `3×3 → 8×8` Kernel & `(6+2)² = 36 + 24 + 4` Identity

### (a) Plain Intuition First
An even grid like `4×4` has no single middle square—only a crosshair seam between four squares. The smallest square patch that actually has an "inside" (one center cell completely surrounded by a symmetric 1-cell border) is **`3×3` (`a = 3`)**.

If you try to build a two-player arena out of two `3×3` camps along one axis (`2a = 6`) with a scale-invariant bridge between them (`2a/a = 2`), you land on `6 + 2 = 8`. Turn the lens around and slide a `3×3` Moore window across an `8`-wide board without padding: you get **6 valid interior centers** (`b` through `g`) and **2 clamped border columns** (`a` and `h`). Only at `a = 3` do those two different pictures lock onto the exact same board width `L = 8`.

### (b) Exact Algebraic Uniqueness & the `(6+2)²` Partition (**Exact Proven Math**)

1. **Uniqueness of `(a, L) = (3, 8)`.** A sliding kernel of width `a` with `2a` valid interior center positions has total width $L_{\text{slide}}(a) = 2a + (a - 1) = 3a - 1$. Setting this equal to the flank-plus-ratio formula $L_{\text{seam}}(a) = 2a + \frac{2a}{a} = 2a + 2$ yields
   $$3a - 1 = 2a + 2 \iff a = 3, \quad L = 8.$$
   Exhaustively checked over $a \in \{1, \dots, 20\}$ in `hidden_algebra_results.json`: **`a = 3, L = 8` is the unique solution** (e.g., `a = 2 → 5 vs 6`, `a = 4 → 11 vs 10`, `a = 5 → 14 vs 12`).

2. **Two-dimensional expansion `(6+2)² = 36 + 24 + 4`.** Expanding $(2a + \tfrac{2a}{a})^2$ at $a = 3$ partitions all 64 squares into three disjoint zones:
   $$(6 + 2)^2 = \underbrace{6^2}_{36} + \underbrace{2(6)(2)}_{24} + \underbrace{2^2}_{4} = 64.$$
   - **`corners_3x3` (36 sq):** four `3×3` corner matrices — `a1–c3`, `f1–h3`, `a6–c8`, `f6–h8`.
   - **`cruciform_3x2` (24 sq):** four `3×2` / `2×3` cross-arms — `d1–e3`, `d6–e8`, `a4–c5`, `f4–h5`.
   - **`center_2x2` (4 sq):** the central ratio core — `d4, e4, d5, e5`.

3. **Orthogonal dual reading (`interior_6x6` + `margin_rim`).** Removing the 1-square outer rim leaves `6×6 = 36` valid `3×3` Moore centers (`b2–g7`) plus `28` boundary-clamped rim squares (`36 + 28 = 64`). Notice `corners_3x3` and `cruciform_3x2` both **straddle** the outer rim, which creates a crucial empirical confound we must separate below.

### (c) Experiment H1 — Zero-Prior 684p `v1` Champion Field Across 32 Verified Legal FENs

We ported `eval_field_exact_trauma` from `coherent_arena.cpp` verbatim into Python and evaluated the deployed zero-prior `v1` Champion (`684` parameters, `int8` `quantized_floats`, **zero `centerBias`**, `leak = 0.263262`, `xray = 0.14936`) on **32 legality-verified chess positions** (8 symmetric openings, 8 contested central middlegames, 8 castled-king sanctuaries, 8 sparse endgames; `persp = 1`, `K = 6`). Note that `champion_genome.json`'s own `center_norm = 0.908588` / `corner_norm = 0.938157` are diagnostic-batch means across arena games, not `startpos` alone (`startpos` gives `0.808347` / `0.95986`, ratio `0.842152`, `trauma = 2.527662`, `coh_residual = 0.002931`).

> **Note on local curl metric.** Each square holds an 8-channel vector $v^* \in \mathbb{R}^8$ rather than a 2D velocity vector, so we report explicit proxy cross-derivatives: `curl_01 = |∂_c v*_1 − ∂_r v*_0|` (`charge` vs `king`), `curl_23 = |∂_c v*_3 − ∂_r v*_2|` (`own_mob` vs `enemy_pressure`), and `curl_antisym_mean` across adjacent pairs, alongside exact gradient norm `grad_mag` and Moore Laplacian roughness `lap_rough`.

#### Table 1A — Overall Corpus (2,048 square-observations), Empty Squares Only, and Pure Vacuum Baseline

| Zone (squares) | Scope | `‖v*‖` | `grad_mag` | `curl_01` | `curl_23` | `lap_rough` | `perturb_l2` | `occ_rate` |
|---|---|---|---|---|---|---|---|---|
| `center_2x2` (4) | All squares | `0.859081` | `0.198039` | `0.093314` | `0.058873` | `0.194537` | `0.205760` | `0.445312` |
| `cruciform_3x2` (24) | All squares | `0.860777` | `0.249351` | `0.113297` | `0.065009` | `0.192531` | `0.213651` | `0.227865` |
| `corners_3x3` (36) | All squares | `0.854134` | `0.245176` | `0.127089` | `0.054902` | `0.182966` | `0.172158` | `0.491319` |
| `interior_6x6` (36) | All squares | `0.843690` | `0.190911` | `0.089558` | `0.052096` | `0.162229` | `0.207372` | `0.352431` |
| `margin_rim` (28) | All squares | `0.873963` | **`0.311790`** | **`0.158696`** | **`0.067741`** | **`0.219480`** | `0.167248` | `0.437500` |
| `center_2x2` (`n=71`) | Empty only | **`0.841737`** | `0.197883` | `0.087660` | `0.044498` | — | **`0.272680`** | `0.000` |
| `cruciform_3x2` (`n=593`) | Empty only | `0.823650` | `0.169910` | `0.073349` | `0.053125` | — | `0.244617` | `0.000` |
| `corners_3x3` (`n=586`) | Empty only | `0.824799` | `0.201306` | `0.114510` | `0.050018` | — | `0.242439` | `0.000` |
| `interior_6x6` (`n=746`) | Empty only | `0.829964` | `0.174360` | `0.085073` | `0.049498` | — | `0.256518` | `0.000` |
| `margin_rim` (`n=504`) | Empty only | `0.818188` | `0.203767` | `0.105870` | `0.053665` | — | `0.228423` | `0.000` |
| `center_2x2` (4) | Pure vacuum | **`0.817761`** | **`0.015632`** | `0.005981` | **`0.004261`** | `0.013659` | — | `0.000` |
| `cruciform_3x2` (24) | Pure vacuum | `0.805324` | `0.037658` | `0.008073` | `0.021876` | `0.019015` | — | `0.000` |
| `corners_3x3` (36) | Pure vacuum | `0.800029` | `0.052310` | `0.007898` | `0.031591` | `0.033416` | — | `0.000` |
| `interior_6x6` (36) | Pure vacuum | `0.810571` | `0.028672` | `0.007412` | `0.015312` | `0.016048` | — | `0.000` |
| `margin_rim` (28) | Pure vacuum | `0.793546` | `0.064903` | `0.008400` | `0.040291` | `0.040580` | — | `0.000` |

**What H1 honestly shows (nuance intact!):**
- **Real emergent geometric stratification (**Empirically Confirmed**):** Even on a **pure vacuum `8×8` board** (`8/8/8/8/8/8/8/8`), finite-boundary zero-padding and truncated Moore/ray stencils spontaneously form a smooth radial dome peaking at `center_2x2` (`‖v*‖ = 0.8178` vs `0.8000` corners) with **`7.4×` lower `curl_23`** (`0.0043` vs `0.0316`) and **`3.3×` lower `grad_mag`** (`0.0156` vs `0.0523`). On real empty squares inside the 32 games, `center_2x2` peaks in **both** `‖v*‖` (`0.8417`) and **perturbation sensitivity `perturb_l2` (`0.2727`, `+12.5%` above corners `0.2424`)**. And across all squares, enemy-pressure channel energy (`ch3` mean square) peaks monotonically at the center: **`center_2x2 = 0.196631 > cruciform_3x2 = 0.179761 > corners_3x3 = 0.169808`**.
- **Confound disclosed (**Qualified**):** In the *all-squares* average, `margin_rim` dominates `grad_mag` (`0.3118` vs `0.1909`, **`+63%`**) and `curl_01` (`0.1587` vs `0.0896`, **`+77%`**) simply because Kings (`ch1 = ±1.0` clamp; `ch1` energy `0.1824` rim vs `0.1306` interior), Rooks, and back-rank pieces sit on ranks 1 and 8. In `castled` games, `corners_3x3` spikes in `‖v*‖` (`0.8829`) and `grad_mag` (`0.3418`); in sparse `endgame` positions, `center_2x2` spikes sharply (`‖v*‖ = 0.8910`, `grad_mag = 0.2693`) because endgame Kings/Pawns gravitate centrally (`occ_rate = 0.312` vs `0.059` corners).
- **No magic `36/24/4` phase boundary jump:** The equilibrium field varies *smoothly* with distance from the board boundary and piece density—there is no sharp discontinuity jumping precisely at the `3×3` / `3×2` / `2×2` algebraic borders.

#### Table 1B — Matched-Pair Causal Castling Sanctuary Test (`O-O` and `O-O-O`)

To test whether moving the King from the central `d1–e3` arm (`e1`) into a `3×3` corner sanctuary (`g1` or `c1`) creates a safer basin *without* changing pawns or minor pieces, we built 6 exact matched pairs (identical board except King + Rook reverted to `e1/h1` or `e1/a1`). All deltas below are **`castled − uncastled`** (negative = lower when castled).

| Pair | Kind | Move | `Δ board_trauma` | `Δ net_threat_f8` | `Δ ch2_own_mob` | `Δ ch3_enemy_press` | `Δ king_perturb_l2` |
|---|---|---|---|---|---|---|---|
| `pair_oo_italian` | `O-O` | `e1 → g1` | `+0.040227` | `-0.000547` | `-0.026874` | `-0.022046` | `-0.016042` |
| `pair_oo_fianchetto` | `O-O` | `e1 → g1` | `+0.030859` | `-0.005438` | `-0.008657` | `-0.012364` | `-0.004471` |
| `pair_oo_shield` | `O-O` | `e1 → g1` | `+0.046108` | `-0.012654` | `-0.008690` | `-0.019606` | `-0.011450` |
| `pair_oo_open` | `O-O` | `e1 → g1` | `+0.020121` | `-0.012837` | `-0.020503` | `-0.029239` | `-0.014681` |
| `pair_ooo_balanced` | `O-O-O` | `e1 → c1` | **`-0.006543`** | `+0.005271` | `-0.031142` | `-0.019643` | `+0.007233` |
| `pair_ooo_queen_d2` | `O-O-O` | `e1 → c1` | `+0.015670` | `+0.004649` | `-0.025269` | `-0.015566` | `-0.002088` |
| **`O-O` mean (`n=4`)** | `O-O` | `e1 → g1` | **`+0.034329`** | **`-0.007869`** | `-0.016181` | **`-0.020814`** | **`-0.011661`** |
| **`O-O-O` mean (`n=2`)** | `O-O-O` | `e1 → c1` | **`+0.004563`** | **`+0.004960`** | `-0.028206` | **`-0.017605`** | **`+0.002573`** |
| **All pairs (`n=6`)** | — | — | **`+0.024407`** (**`1/6`** `<0`) | **`-0.003593`** (**`4/6`** `<0`) | **`-0.020189`** | **`-0.019744`** (**`6/6`** `<0`) | **`-0.006916`** (**`5/6`** `<0`) |

- **Honest verdict on castling (**Qualified / Partial**):** The `3×3` corner sanctuary *genuinely shields the King* from raw enemy pressure (`ch3` drops in **`6/6`** pairs, mean `-0.019744`) and dampens King-square perturbation sensitivity (`5/6` pairs, mean `-0.006916`). For **Kingside `O-O`**, the exact `f8` King-threat readout drops in **`4/4`** pairs (`-0.007869`) and sensitivity drops sharply (`-0.011661`). Yet for **Queenside `O-O-O`**, `f8` net threat *rises* slightly in **`2/2`** pairs (`+0.004960`), and aggregate 64-square **`board_trauma` is higher after castling in `5/6` pairs (`+0.024407`)**! Why? Because `v1` has no explicit castling reward, and tucking the King into a corner trims its own mobility `ch2` (`-0.020189`) slightly faster than it trims `ch3` (`-0.019744`).

---

## 2. The Symmetric Center-Doubling Ladder $L_k = (k+3)\cdot 2^k$, Dual Tiling & the Fixed-Tick Horizon Wall

### (a) Plain Intuition First
Once you accept that a single `3×3` grid is the smallest center-bearing seed ($c_0 = 1$, $L_0 = 3$), how do you grow the **center itself** symmetrically across scales? Because parity forces $L = c + 2b$, you cannot center a `2×2` block inside an odd grid. If at each step you **double the center** ($c_k = 2^k$) and wrap it with **four copies of the previous grid** as the new corners, you get a single, remarkably rigid ladder: `3×3 → 8×8 → 20×20 → 48×48 → 112×112`.

Even better: you can slice every single board on that ladder in two completely different ways and get the exact same square count—four corner boards framing a growing `2^k` cross, **or** a crisp checkerboard of $2^k \times 2^k$ identical tiles of size `(k+3)×(k+3)`.

### (b) Exact Recurrence, Dual Decomposition & Alternative Rules (**Exact Proven Math**)

$$L_k = 2L_{k-1} + 2^k = (k+3)\cdot 2^k, \qquad c_k = 2^k, \qquad L_0 = 3.$$
Induction check: $2((k+2)2^{k-1}) + 2^k = (k+2)2^k + 2^k = (k+3)2^k$. Its exact center-to-board area fraction cancels the exponential factor $2^k$ completely:
$$\frac{c_k^2}{L_k^2} = \frac{(2^k)^2}{\bigl((k+3)\cdot 2^k\bigr)^2} = \frac{1}{(k+3)^2}.$$

| `k` | `L_k` | Center `c_k × c_k` | Total Area | Exact Fraction `c_k² / L_k²` | Bottom-Up Recursive Frame | Top-Down Identical Tiling | Alt Rule B (`5·2^k − 2`) | Alt Rule C (`2^k + 6`) |
|---|---|---|---|---|---|---|---|---|
| `0` | `3` | `1×1 = 1` | `9` | **`1/9`** (`0.111111`) | seed `3×3` | `1×1 tiles of 3×3` | `3` | `3` |
| `1` | **`8`** | `2×2 = 4` | `64` | **`1/16`** (`0.062500`) | `4·(3×3) + 2`-cross | `2×2 tiles of 4×4` | `8` | `8` |
| `2` | **`20`** | `4×4 = 16` | `400` | **`1/25`** (`0.040000`) | `4·(8×8) + 4`-cross | `4×4 tiles of 5×5` | `18` | `10` |
| `3` | **`48`** | `8×8 = 64` | `2,304` | **`1/36`** (`0.027778`) | `4·(20×20) + 8`-cross | `8×8 tiles of 6×6` | `38` | `14` |
| `4` | **`112`** | `16×16 = 256` | `12,544` | **`1/49`** (`0.020408`) | `4·(48×48) + 16`-cross | `16×16 tiles of 7×7` | `78` | `22` |

Every row verifies $4L_{k-1}^2 + 4L_{k-1}2^k + (2^k)^2 = (2^k)^2(k+3)^2 = L_k^2$ exactly via `fractions.Fraction`. Notice at **`k = 3` (`48×48`)**, an entire `8×8` chessboard fits inside the central seam!

### (c) Experiment H2 — Leaky `3×3` Moore Relaxation (`λ = 0.263262`) & the Fixed-Tick Horizon Wall

We ran discrete leaky `3×3` Moore relaxation $u_{t+1}(s) = (1-\lambda)u_t(s) + \lambda\,\overline{u}_t(\mathcal{N}_{\text{Moore}}(s))$ at Chess `v1`'s exact leak rate **`λ = 0.263262`** under three boundary conventions, comparing fixed **`K = 6`** ticks against scaled **`K = 2L_k`** ticks:
- **Arrival amplitude (`edge_free`)**: one side clamped `+1`, opposite side free (Neumann) — measures pure cross-seam arrival with zero contamination from the opposite clamp.
- **Mid-seam shear gradient**: opposing bipolar sources (`+1` vs `-1`).
- **Horizon wall hit**: `edge_free == 0.0` identically (causally unreachable within `K` Moore hops!).

#### Table 2A — Fixed 3-Row Home Camps (`seam = L − 6`), Recursive Camps (`seam = 2^k` on `L_k`), and 1-Row Edges

| Grid | Regime | Camp `b` | Seam | `K=6` `edge_free` | `K=6` Wall? | `K=6` `mid_shear` | `K=2L` `edge_free` | `K=2L` `mid_shear` |
|---|---|---|---|---|---|---|---|---|
| `6×6` | Fixed `b=3` (zero seam) | `3` | `0` | `0.38307925` | No | `2.00000000` | `0.52843162` | `2.00000000` |
| `8×8` | Fixed `b=3` (`k=1` Chess) | `3` | `2` | **`0.01255977`** | No | `0.58880338` | `0.10213917` | `0.66447005` |
| `9×9` | Fixed `b=3` (odd throne) | `3` | `3` | `0.00106360` | No | `0.36905865` | `0.04038290` | `0.49095089` |
| `16×16` | Fixed `b=3` (pure `2⁴`) | `3` | `10` | **`0.0`** | **YES** | `0.00009540` | `0.00002829` | `0.06253104` |
| `20×20` | Fixed `b=3` (`k=2`) | `3` | `14` | **`0.0`** | **YES** | `0.0` | `3.5×10⁻⁷` | `0.01831088` |
| `48×48` | Fixed `b=3` (`k=3`) | `3` | `42` | **`0.0`** | **YES** | `0.0` | **`0.0`** | `3.04×10⁻⁶` |
| `16×16` | Recursive (`seam=4`) | `6` | `4` | `4.867×10⁻⁵` | No | `0.15046592` | `0.05084101` | `0.39425803` |
| `20×20` | Recursive (`k=2, seam=4`) | `8` | `4` | **`4.834×10⁻⁵`** | No | `0.15017568` | `0.07913371` | `0.39822218` |
| `48×48` | Recursive (`k=3, seam=8`) | `20` | `8` | **`0.0`** | **YES** | `0.00195384` | `0.03998547` | `0.21780500` |
| `6×6` | 1-row edge (`dist=5`) | `1` | `4` | `8.414×10⁻⁵` | No | — | `0.00419575` | — |
| `8×8` | 1-row edge (`dist=7`) | `1` | `6` | **`0.0`** | **YES** | — | `0.00038853` | — |
| `9×9` | 1-row edge (`dist=8`) | `1` | `7` | **`0.0`** | **YES** | — | `0.00011916` | — |
| `16×16..48×48` | 1-row edge (`dist≥15`) | `1` | `≥14` | **`0.0`** | **YES** | — | `≤3×10⁻⁸` | — |

#### Table 2B — Converged Stationary Harmonic Green's Weight on the Center Block (SOR residual `< 10⁻⁸`)

| Grid | Center Side | Center Area Fraction | Stationary Mean Green `u` | Center Mass Fraction (`|C|/∑u`) | SOR Iters |
|---|---|---|---|---|---|
| `6×6` zero seam | `2` | `0.111111` | `0.217391` | `0.511111` | `38` |
| `8×8` `k=1` Chess | `2` | `0.062500` | `0.198256` | `0.315249` | `39` |
| `9×9` odd throne | `1` | `0.012346` | `0.101886` | `0.121171` | `37` |
| `16×16` pure `2⁴` | `2` | `0.015625` | `0.161408` | `0.096805` | `40` |
| `20×20` `k=2` | `4` | `0.040000` | `0.234039` | `0.170912` | `90` |
| `48×48` `k=3` | `8` | `0.027778` | `0.239072` | `0.116190` | `96` |

**Plain-English takeaway (and direct repo link!):**
- On `6×6`, opposing 3-rank camps slam straight together (`seam = 0`, `mid_shear = 2.0`, `edge_free = 0.383`). On `8×8` (`k = 1`, `seam = 2`), **`K = 6` hits the sweet spot**: signal reaches the far camp with `0.012560` — **right at the `int8` quantization floor** `ε_q = 1.5/127 ≈ 0.011811` documented in [`01_from_intuition_to_formal_conjectures.md`](./01_from_intuition_to_formal_conjectures.md)!
- Move up to **`k = 2` (`20×20`)** and pure local diffusion collapses: `4.834×10⁻⁵` even with giant 8-row camps (`245×` *below* `int8` resolution!), and exact **`0.0`** with 3-row camps. Move to **`k = 3` (`48×48`)** and even recursive 20-row camps hit an **exact `0.0` causal horizon wall** at `K = 6`.
- **This is why multi-scale rays and `NoTree-v2`'s dual-leak timescale split are mathematically essential as $L_k$ grows:** in `branch 06` (`NoTree-v2`, 700 B), evolutionary pressure spontaneously split a single leak into **`ch2 = 0.0859`** (slow wire, `5×` longer propagation reach) and **`ch3 = 0.4194`** (fast local sink) — a **`4.88×`** bifurcation! Without low-leak wires or long-range ray sweeps, any constant-tick `K = 6` Moore automaton hits an exponential wall at $k \ge 2$.

---

## 3. Addition-as-Rotation Meets Scaling on `Z[i]`: Quincunx, Niven Shear, Precession & Counter-Rotation

### (a) Plain Intuition First
In the complex plane $z = e^{\sigma + i\theta}$, **adding to the real exponent scales the board**, while **adding to the imaginary exponent rotates it**. Try to combine both inside a discrete square grid without falling into the cracks between pixels, and you are forced into **Gaussian integers** $z \mapsto (a + bi)^n z$.

If you pick a $45^\circ$ twist ($1+i$), the diagonal length $\sqrt{2}$ doubles the area at every step ($\det = 2^n$) and snaps *cleanly back* onto the upright square grid every two steps—**generating the exact $2^N$ center-doubling law from geometry alone.** Pick almost any other integer step—like $(2+i)$ or $(3+2i)$—and the rotation angle is an **irrational fraction of $\pi$**: the lattice spirals forever without ever re-aligning with its own axes.

### (b) Experiment H3 — Gaussian Integer Generators, Niven Non-Alignment & `M = σI + ωJ` (**Exact Proven Math**)

Every multiplication by $a + bi$ is the $2\times 2$ real matrix
$$M = \begin{pmatrix} a & -b \\ b & a \end{pmatrix} = \sigma I + \omega J, \qquad \sigma = a,\; \omega = b,\; J = \begin{pmatrix} 0 & -1 \\ 1 & 0 \end{pmatrix},$$
with eigenvalues $\sigma \pm i\omega$, determinant $\sigma^2 + \omega^2$, **divergence** $\mathrm{tr}(M) = 2\sigma$, **discrete curl** $2\omega$, and Frobenius energy split $\frac{\sigma^2}{\sigma^2+\omega^2}$ (symmetric/radial) vs $\frac{\omega^2}{\sigma^2+\omega^2}$ (skew-symmetric/rotational).

#### Table 3A — Generator Summary & Exact Grid Re-Alignment (`n = 1..200` integer check + `10,000`-step mod `90°` check)

| Generator `a+bi` | `det` / step | Step Angle | Sym / Skew Energy | Eigenvalues | First Axis Align (`≤200`) | Min Dist to `90°` (`10,000` steps) | `nn_edge_cheb` (`n=1,2,4,6`) |
|---|---|---|---|---|---|---|---|
| **`1 + i`** (quincunx) | `2` | `45.000000°` | **`50.0% / 50.0%`** | `1 ± 1i` | **`n = 2`** (period `2`) | `0.00000000°` | `1, 2, 4, 8` |
| **`2 + i`** (Niven) | `5` | `26.565051°` | **`80.0% / 20.0%`** | `2 ± 1i` | **None** | `0.00616683°` | `2, 4, 24, 117` |
| **`3 + 2i`** (Niven) | `13` | `33.690068°` | **`69.2% / 30.8%`** | `3 ± 2i` | **None** | `0.00039195°` | `3, 12, 120, 2035` |
| **`4 + 3i`** (`3-4-5`) | `25` | `36.869898°` | **`64.0% / 36.0%`** | `4 ± 3i` | **None** | `0.00272254°` | `4, 24, 527, 11753` |
| **Counter-rot pair** | `2` (alt) | `0°` net (even) | **`100.0% / 0.0%`** | `1` (real) | every even `n` | `0.00000000°` | — |

- **Hidden algebraic identity verified:** **`4 + 3i = i·(2 − i)²`** (and `(2 + i)² = 3 + 4i`), which is why the `3-4-5` Pythagorean triple inherits its Niven irrational angle directly from `2 + i`!
- **Why Niven / unique factorization kills re-alignment:** For primitive $a + bi \in \mathbb{Z}[i]$ with $a, b \ne 0$, $(a+bi)^m$ lands on an axis iff $(a+bi)/(a-bi)$ is a root of unity—which in the UFD $\mathbb{Z}[i]$ forces $a + bi$ to be an associate of $1 + i$. Every other generator spins into a permanently aperiodic spiral shear.
- **Speed-of-light tearing:** A single `3×3` Moore stencil moves information at **`1` Chebyshev cell/tick**. Already at **`n = 2`** for `1+i` (`edge_cheb = 2`), and at **`n = 1`** for `2+i`, `3+2i`, `4+3i` (`edge_cheb = 2, 3, 4`), adjacent seed cells rip past the Moore horizon (`nn_edge_cheb > 1`), forcing cell spawning or long-range wires.
- **Link to `branch 04` Hodge curl (`branches/04_hodge_laplacian_and_pn_hybrid_lab/`):** The decomposition $M = \sigma I + \omega J$ mirrors discrete **Hodge decomposition** of board edge flows into symmetric/gradient (diffusion) vs skew-symmetric/rotational (curl) subspaces. Crucially, remember `branch 04`'s honest finding: **global `curl_frac` alone correlated *negatively* with 2-ply tactical error (`r = -0.1819`)** because crowded Mate-in-1s have high global swirl (`M1-01: 22.9%`) while sparse queen sacrifices carry low global swirl (`M2-01: 0.6%`). Curl must be paired with local checks/punctures/gradients, not treated as a standalone danger oracle.

#### Table 3B — Counter-Rotating Stabilization: Additive Nodes vs Multiplicative Area Preservation

| Step `n` | Additive `½((1+i)^n + (1−i)^n)` | Additive `|Im|` | Additive `det` | Alternating `±45°` `z_n` | Alt `det` | Alt Angle | Net Torque = 0? |
|---|---|---|---|---|---|---|---|
| `0` | `1.0 + 0.0i` | `0.0` | `1.0` | `1 + 0i` | `1` | `0.0°` | YES |
| `1` | `1.0 + 0.0i` | `0.0` | `1.0` | `1 + 1i` | `2` | `45.0°` | no |
| `2` | **`0.0 + 0.0i`** | `0.0` | **`0.0`** (node!) | `2 + 0i` | **`4`** | `0.0°` | YES |
| `3` | `-2.0 + 0.0i` | `0.0` | `4.0` | `2 + 2i` | `8` | `45.0°` | no |
| `4` | `-4.0 + 0.0i` | `0.0` | `16.0` | `4 + 0i` | **`16`** | `0.0°` | YES |
| `5` | `-4.0 + 0.0i` | `0.0` | `16.0` | `4 + 4i` | `32` | `45.0°` | no |
| `6` | **`-0.0 + 0.0i`** | `0.0` | **`0.0`** (node!) | `8 + 0i` | **`64`** | `0.0°` | YES |

Notice the crucial distinction the raw transcript glossed over: **additive conjugate superposition** $2^{n/2}\cos(n\pi/4)$ kills torque *everywhere* **but annihilates the entire field to zero at standing-wave nodes `n = 2, 6, 10, ...`**, whereas **multiplicative alternating conjugation** `((1+i)(1−i))^k = 2^k` preserves monotonic **`det = 4^k`** scaling and snaps back to `0°` net torque on every even step!

#### Table 3C — Vertex-vs-Cell Precession on the `2×2` Even Center `{(0,0),(1,0),(0,1),(1,1)}`

| Step `n` | Crosshair Pivot `(0.5, 0.5)` Drift | Cell Pivot `(0, 0)` Centroid | Offset from Vertex `√0.5·|(1+i)^n − 1|` | Dist from Origin `√0.5·2^(n/2)` |
|---|---|---|---|---|
| `0` | `0.0` | `[0.5, 0.5]` | `0.000000` | `0.707107` |
| `1` | `0.0` | `[0.0, 1.0]` | `0.707107` | `1.000000` |
| `2` | `0.0` | `[-1.0, 1.0]` | `1.581139` | `1.414214` |
| `3` | `0.0` | `[-2.0, 0.0]` | `2.549510` | `2.000000` |
| `4` | `0.0` | `[-2.0, -2.0]` | `3.535534` | `2.828427` |
| `5` | `0.0` | `[0.0, -4.0]` | `4.527693` | `4.000000` |
| `6` | `0.0` | `[4.0, -4.0]` | `5.700877` | `5.656854` |

Once an odd `3×3` grid grows into an even `2×2` center, pinning rotation to a single cell instead of the crosshair vertex introduces exact exponential precession drift `√0.5 · |(1+i)^n − 1|`.

---

## 4. The Anti-Smuggling Filter — Separating Real Sugar from Loose Dough

Exploratory transcripts generate high-value geometric insights right beside seductive overclaims. Below is the ruthless 4-tier filter applied to `Hidden_Algebra_Depth.txt`.

| Tier | Claim from Raw Transcript / Exploration | Exact Status & Reason |
|---|---|---|
| **Exact Proven Math** | `3a − 1 = 2a + 2 ⟺ a = 3, L = 8` | Uniquely verified for all integers `a ∈ [1, 20]` (algebraically unique on all `ℤ`). |
| **Exact Proven Math** | `(6+2)² = 36 + 24 + 4` and `L_k = 2L_{k−1} + 2^k = (k+3)·2^k` | Exact identities for all `k ≥ 0`, with exact dual frame/tiling equivalence and exact rational fraction `1/(k+3)²`. |
| **Exact Proven Math** | `(1+i)^n` period-2 re-alignment, `det = 2^n`; Niven non-alignment of `2+i, 3+2i, 4+3i`; `4+3i = i·(2−i)²`; vertex vs cell precession `√0.5·|(1+i)^n − 1|` | Exact theorems in `ℤ[i]` / `ℝ²`, verified symbolically and numerically. |
| **Exact Proven Math** | `M = σI + ωJ` (`50/50` energy for `1+i`, `100/0` for counter-rotating pair) | Standard Lie algebra $\mathfrak{co}(2)$ / Hodge-style symmetric–skew decomposition. |
| **Empirically Confirmed Zero-Prior Physics** | Radial dome on empty squares (`center_2x2` `‖v*‖ = 0.8417`, `perturb_l2 = 0.2727`, `+12.5%` vs corners) and pure vacuum (`0.8178` vs `0.8000`, `7.4×` lower `curl_23`) | Confirmed on deployed 684p `v1` Champion with zero `centerBias`; driven by finite-boundary zero-padding + stencil truncation. |
| **Empirically Confirmed Zero-Prior Physics** | Fixed-tick `K = 6` horizon wall at `λ = 0.263262` (`L ≥ 16` fixed camps and `48×48` recursive camps hit exact `0.0`) | Explains why `v1` succeeds on `8×8` near `ε_q ≈ 0.0118` and why `NoTree-v2`'s `4.88×` wire/sink split (`ch2 = 0.0859`, `ch3 = 0.4194`) is needed for larger boards. |
| **Empirically Confirmed Zero-Prior Physics** | Castling lowers King-square `ch3` enemy pressure (`6/6` pairs) and `king_perturb_l2` (`5/6`), and lowers `f8` threat for `O-O` (`4/4`) | Genuine partial shielding inside `f1–h3` corner sanctuaries. |
| **Qualified / Falsified** | "The `v1` field cleanly carves sharp `36 + 24 + 4` borders with highest energy at center" | **Qualified.** All-square gradients/curl peak on `margin_rim` (`+63%` / `+77%` vs `interior_6x6`) due to piece occupancy and King clamps; transitions are smooth, not sharp zone cliffs. |
| **Qualified / Falsified** | "Castling always drops the King into a lower-trauma basin" | **Falsified for aggregate `board_trauma` (`1/6` pairs lower, mean `+0.0244`) and `O-O-O` `f8` threat (`+0.0050`, `2/2` higher).** Corner tucking cuts King `ch2` mobility slightly faster than `ch3`. |
| **Qualified / Falsified** | "Additive `½((1+i)^n+(1−i)^n)` preserves area doubling with zero torque" | **Falsified at `n = 2, 6, ...`.** Standing-wave nodes collapse area to **exact `0.0`**. Use *multiplicative* alternating `((1+i)(1−i))^k = 2^k` to preserve `4^k`. |
| **Qualified / Falsified** | "`1/(k+3)²` proves Newtonian `1/r²` inverse-square gravity emerges from `L_k`" | **Falsified as a physics claim.** In 3D Newtonian gravity, `1/r²` arises from flux dilution over a 2D sphere surface $4\pi r^2$ surrounding a point source. Here, `1/(k+3)²` is simply a **2D ratio of two square areas** after canceling $(2^k)^2 / (2^k)^2$—a purely geometric index decay, NOT a gravitational force law. |
| **`[ANALOGY / OPEN SPECULATION — NOT CLAIMED AS PROOF]`** | Collatz (`3n+1`), `abc` conjecture (`a+b=c`), Twin Primes (`p, p+2`), Goldbach | Real open number-theory problems genuinely involve additive–multiplicative tension, **not** derived from `2a + 2a/a` or `L_k`. The rigorous real bridge in mathematics is **Erdős–Szemerédi sum-product theory** ($\max(|A+A|, |A\cdot A|) \gg |A|^{1+\varepsilon}$). |
| **`[ANALOGY / OPEN SPECULATION — NOT CLAIMED AS PROOF]`** | "Quantum = addition, Gravity = multiplication; `2^k` horizon replaces black-hole singularities" | Vivid structural metaphor for linear superposition vs nonlinear metric self-coupling and UV cutoffs—**zero derivation** of general relativity, quantum mechanics, or renormalization. |

---

## 5. Concrete Next Experiments & Open Questions

All four follow-ups are laptop-ready (`< 2 min` CPU, zero GPUs, pure stdlib or existing C++20 core):

1. **`20×20` (`k = 2`) Cellular Arena with `NoTree-v2` Dual-Leak Wires.** Test single-leak (`λ = 0.2633`) vs dual-leak (`ch2 = 0.0859` slow wire, `ch3 = 0.4194` fast sink) vs explicit ray-sweep bypass on a `20×20` opposing-camp capture/territory task with `K = 6` vs `K = 12`. Predict: single-leak collapses near the `4.8×10⁻⁵` horizon floor while dual-leak wires maintain cross-seam sensitivity above `ε_q = 0.0118`.
2. **Explicit Skew-Symmetric `ωJ` Counter-Rotating Channels in 0-Tree Automata.** Current `v1`/`v2` automata learn unconstrained MLP updates (`W1`, `W2`). Parameterize a paired `(u, v)` channel update with explicit `M = σI + ωJ` alternating `(σI + ωJ)(σI − ωJ) = (σ² + ω²)I` (zero net torque, exact energy growth/decay control) and test whether it reduces the `Z₂` alternating-ply sawtooth or stabilizes spiral/corridor propagation on `K+P` opposition (`branch 07`) and continuous U-traps (`branch 08`).
3. **Decoupled Castling & `O-O-O` Corner-Sanctuary Audit.** In `v1`/`v2`, evolve with a fixed `Q` anchor (fixing `NoTree-v2`'s under-weighted `Q = 0.7535`) and longer games (`≥ 80` plies), then re-run Table 1B's matched-pair test. Open question: does longer-horizon evolution spontaneously flip `Δ board_trauma` negative for `O-O` and `O-O-O`, proving castling emerges as a trauma basin once endgame/middlegame threats mature?
4. **Hodge Curl Scaling on `20×20` & `48×48` Grids.** Extend `branch 04`'s discrete Hodge decomposition to the `k = 2` (`20×20`) and `k = 3` (`48×48`) recursive frames. Open question: does local curl concentrate specifically along the `2^k × 2^k` central shear seam once opposing rays collide across a wider neutral buffer?
