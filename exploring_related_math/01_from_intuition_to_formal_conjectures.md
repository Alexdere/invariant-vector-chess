# From Intuition to Formal Conjectures

> **Scope & Style Note.** Every conjecture below is about **strict no-tree (0-search / 1-ply) bounded cellular organisms** — fixed-size recurrent fields running a tiny constant number of local ticks $K$ with zero rollout trees and zero planning graphs. Auxiliary multi-ply or rollout comparators (`v1-Champion-2Ply`, `MicroAB-D1..D3`, `Go-2Ply`, `Rollout-MPPI-16`) appear only as labeled yardsticks outside the core focus.
>
> Each family is written in **dual layers**: plain, intuitive words paired with crisp formal mathematics. Where naive intuition fails — either by textbook counterexample or by honest empirical failures in this repository — we say so plainly.

---

## Executive Map of the Five Conjecture Families

| # | Family | Naive Intuition | Status | Sharp Formal Replacement |
|---|---|---|---|---|
| **1** | **Bounded Fake-Ledge Erasure** | Sealed walls always push dead ends upstream in a tiny local field | **FALSE** (universal poly-size ruled out by complexity barriers) | **1A** Elliptic Horizon Bound · **1B** Multi-Scale Wire Bypass |
| **2** | **Temporal Tissue Continuity** | Future stable states always sit smoothly next to previous states | **FALSE** (naive static-attractor assumption breaks on discrete flips) | **2A** Contractive Viability Tube + Bounded Tissue Tear |
| **3** | **Viability vs. Progress Factorization** | Survival alone eventually drives the agent to win | **FALSE** (falsified by `branch 07` `K+R`: **100%** safe, **0%** mate) | **3A** Barrier–Quotient-Lyapunov–Hysteresis Decomposition |
| **4** | **Zero-Prior Ontology Emergence** | Survival discovers textbook piece values and Go life/death | **PARTIAL** (emerges monotonically in `v1` & `Go`, distorted in `v2`!) | **4A** Viability-Cone Log-Volume Sensitivity ($\partial \ln |C_k|/\partial n_i$) |
| **5** | **Universal Leak Scaling & Spectral Stiffening** | One universal $\lambda \approx 0.25$ and continuous CSD ($\rho \uparrow 1$) before cliffs | **BOTH REVISED** (`0.255` init confound; $\rho$ **drops** before mate!) | **5A** Stability-Horizon Boundary $\lambda^*(K,D)$ · **5B** Discrete Spectral Stiffening ($\rho \downarrow$) |

---

## Conjecture 1 — Bounded Fake-Ledge Erasure

### (a) Original Loose Intuition (Plain Words)
If you seal the walls of a finite game board and let pressure bounce backward for a few local ticks, dead-end "fake ledges" (positions that look open locally but force a loss or draw several moves later) should wash out upstream — like water backing up out of a plugged culvert — so a tiny, tree-free field can tell real exits from traps without ever searching ahead.

### (b) Naive Formalization & Why It Fails (Exact Counterexample)

**Naive Statement.** There exists a polynomial $p(n)$ such that for *every* finite two-player bounded game of board size $n$ (with state graph $G = (S, E)$ and winning/surviving Aubin viability kernel $C_\infty \subseteq S$), a cellular relaxation operator $T_\theta$ with channel width $C \le p(n)$, tick budget $K \le p(n)$, and `int8` precision $\epsilon_q$ satisfies
$$\mathbf{1}\!\left[E_\theta(s) < \tau\right] = \mathbf{1}\!\left[s \in C_\infty\right] \quad \forall s \in S.$$

**Exact Counterexample (Two-Layer Failure).**
1. **Complexity-theoretic falsification.** Generalized Chess (Fraenkel & Lichtenstein, 1981) and generalized Go (Robson, 1983) are **EXPTIME-complete**, and generalized Hex (Reisch, 1981) is **PSPACE-complete**. Evaluating a single forward pass of a poly-size, poly-tick cellular network takes time $\operatorname{poly}(n)$ — which cannot decide PSPACE- or EXPTIME-complete viability predicates unless $\mathrm{P} = \mathrm{PSPACE}$ (and strictly violates the time hierarchy for EXPTIME!).
2. **Concrete parity-gadget counterexample.** Attach a long reversible corridor of length $L \gg K$ to a single binary switch (like **king opposition** in `K+P vs K`, or a **ko-threat chain** in Go). Even *one* square sideways flips the true label from forced win ($+1$) to dead draw ($0$) with identical local degree. In `K+P vs K` (Pawn on `e4`, Black King on `e7`, Black to move), shifting the White King one file sideways from `e5` to `d5`/`f5` drops straight off $C_\infty$, yet any strictly $K$-hop local stencil without global propagation or wide channels blurs the parity jump across the boundary.

### (c) Sharp Formal Variants

Let $\mathcal{G}$ be a finite game graph with viability kernel $C_\infty$ defined by the Tarski fixed point
$$C_0 = S_{\text{legal}}, \qquad C_{t+1} = C_t \cap \operatorname{Pre}(C_t), \qquad C_\infty = \bigcap_{t \ge 0} C_t,$$
where $\operatorname{Pre}(C) = \{s \in S_{\text{me}} : \exists s' \in N(s)\cap C\} \cup \{s \in S_{\text{opp}} : \forall s' \in N(s),\, s' \in C\}$.

- **Variant 1A (Elliptic Horizon Bound — Diffusive Fake Ledges).** Suppose a game family $\mathcal{G}_D$ has *non-parity, locally diffusive* fake-ledge depth bounded by $L_{\max}$, effective diameter $D$, and an operator $T_\theta$ with spectral contraction factor $\beta \in (0, 1)$ per tick and quantization step $\epsilon_q$. Then the fake-ledge boundary error decays exponentially with tick budget $K$ only up to the **quantization-horizon floor**:
  $$\left\| u^{(K)} - u^* \right\|_\infty \;\le\; \underbrace{\beta^K \|u^{(0)} - u^*\|_\infty}_{\text{incomplete convergence}} \;+\; \underbrace{\frac{\epsilon_q}{1 - \beta}}_{\text{quantization accumulation}},$$
  and any boundary signal traversing a dead-end corridor of length $L$ under per-hop attenuation $\alpha \in (0, 1)$ becomes **indistinguishable from zero** once
  $$\alpha^L < \epsilon_q \quad \Longleftrightarrow \quad L > \frac{\ln(1/\epsilon_q)}{\ln(1/\alpha)}.$$
  For repo `int8` quantization ($\epsilon_q = 1.5/127 \approx 0.011811$), `test_conjectures.py` yields the exact attenuation ceilings for $\alpha = 1 - \lambda$:
  - $L = 3$: signal drowns once $\lambda > 0.7722$
  - $L = 4$: $\lambda > 0.6704$
  - $L = 5$: $\lambda > 0.5882$
  - $L = 6$: $\lambda > 0.5228$

- **Variant 1B (Multi-Scale Wire Bypass — Non-Local Parity).** Let a state graph have maximum sliding/long-range coupling depth $R$ (e.g., rook/bishop rays in Chess, virtual bridges in Hex, group liberty sharing in Go). Replacing a pure nearest-neighbor stencil $\mathcal{N}_1(u)$ with a bounded multi-scale stencil $\mathcal{N}_{\text{ms}}(u) = \mathcal{N}_1(u) \cup \mathcal{N}_{\text{ray}}(u) \cup \mathcal{N}_{\text{group}}(u)$ reduces the effective graph diameter from $D_1$ to $D_{\text{ms}} \ll D_1$, shrinking the required tick budget from $K = \Omega(D_1)$ to $K = \Omega(D_{\text{ms}})$ for **quotient-regular** (non-gadget) regions. It still does *not* bypass EXPTIME/PSPACE parity locks.

### (d) Plain-English Translation
A tiny local pressure field *cannot* magically solve arbitrary puzzle locks (math forbids it). What it *can* do is wash out dead ends up to a measurable distance set by how many ticks $K$ you run, how fast pressure leaks away, and how coarsely `int8` rounds tiny numbers. Adding long-range "wires" (rook rays, Hex bridges, Go group-liberty readouts) shrinks the effective board diameter so pressure reaches farther in fewer ticks — which is why real endgames like `K+R vs K` become trivial to bound, while knife-edge opposition in `K+P vs K` still leaks errors.

### (e) Empirical Status in This Repo
- **Strong confirmation on bounded/non-parity geometry (`K+R vs K`, `branch 07`).** Across 62,320 legal states (`max_dtm = 32`), *every* strict no-tree model from **191 bytes** (`Tiny`, $K=3$) to **2,675 bytes** (`Wide`, $K=8$) achieved **`100.00%` viability-preservation match** and **`0.00%–0.25%` fake-ledge false-safe rate** (test MSE `0.0815–0.1990`).
- **Sharp partial success + honest non-monotonic failure (`K+P vs K`, `branch 07`).** Across 331,352 legal states (`max_dtw = 39`, rife with opposition fake ledges):
  - `Tiny` (191B, $K=3$): `23.00%` false-safe (Uniform) → `15.75%` (DreamForge)
  - `Base` (699B, $K=6$): `14.75%` (Uniform) → **`12.25%`** (DreamForge, **`95.25%`** viability match — best overall!)
  - **Honest failure:** `Wide` (2,675B, $K=8$) **regressed** sharply under Uniform sampling to **`28.50%` false-safe** (`88.75%` viability match), and even under DreamForge only reached `15.75%` (worse than `Base`). More parameters without tighter parity regularization overfit or under-converged inside 420 training steps.
- **Continuous canyon analog (`branch 08`).** With zero rollout trees (312 params / 1,248B, 4 ticks/step), the polar homeostat escaped **`27.14%`** of U-traps (vs `0.0%` Spline-PID, `1.43%` Memoryless-APF, `0.0%` auxiliary MPPI-16) and **`70.0%`** of shear alleys — **honest failure:** **`0.0%`** in dense narrow-alley cities (`51.0%` battery stall across 200 canyons).

---

## Conjecture 2 — Temporal Tissue Continuity

### (a) Original Loose Intuition (Plain Words)
The future stable state of a game or physical environment should resemble the previous stable state — like living tissue that stretches smoothly from one turn to the next instead of teleporting into an unrelated configuration. Carrying the previous turn's settled field forward should make stability cheaper and expose looming disasters as a "tear" in the tissue.

### (b) Naive Formalization & Why It Fails (Exact Counterexample)

**Naive Statement (Static-Attractor Continuity).** If $v^*_{t}$ is the settled fixed point at ply $t$ and move $a_t$ is legal, then $\|v^*_{t+1} - v^*_t\|$ is uniformly small ($\le \delta$) for all non-terminal plies.

**Exact Counterexample.**
1. **Discrete combinatorial topology jumps.** In Chess, a single capture (`Qxd5`) or discovered check flips attack rays across the entire board instantaneously; in Go, playing the last liberty captures a 20-stone chain in one ply; in Hex, placing one stone bridges two halves of the board. The equilibrium $v^*$ jumps discontinuously: $\|v^*_{t+1} - v^*_t\| = O(1)$, not $O(\delta)$.
2. **Perspective alternation (`Z2` parity sawtooth).** Even in a calm game, alternating side-to-move changes which player has the initiative. In `branch 06`'s `blunder_shadow_study.json`, `tissue_tear` exhibits a massive **alternating ply sawtooth** across `T-5..T`:
   - `T-5`: `d = +0.2014` (`z = +1.74`)
   - `T-4`: `d = -0.3927` (`z = -3.40`)
   - `T-3`: `d = +0.4941` (`z = +4.28`)
   - `T-2`: `d = -0.6543` (`z = -5.67`)
   - `T-1`: `d = +0.5801` (`z = +5.02`)
   - `T`:   `d = -0.5065` (`z = -4.39`)
   A naive monotone-tear rule ("tear always increases toward collapse") is **directly falsified** by the repo's own data!

### (c) Sharp Formal Variant

- **Variant 2A (Contractive Viability Tube + Bounded Tissue Tear).** Let the recurrent operator $F(v; x_t)$ be $\kappa$-contractive ($\kappa < 1$) in its field state $v$ and $L_x$-Lipschitz in the local input perturbation $\Delta x_t = x_{t+1} - x_t$. Let $\mathcal{T}_{\text{tear}}(t) := \|v^*_{t+1} - \Phi(v^*_t)\|$ be the **canonicalized tissue tear** (comparing equilibria after applying the perspective/symmetry transport $\Phi$, e.g., `Z2` mirror-flip). Then:
  1. **Input-to-State Stability (ISS) tube:** For any sequence of moves with bounded structural change $\|\Delta x_t\| \le \Delta_{\max}$, the warm-started fixed point stays inside a tube of radius
     $$\|v^{(K)}_{t+1} - v^*_{t+1}\| \;\le\; \kappa^K \|v^*_t - v^*_{t+1}\| \;\le\; \frac{\kappa^K L_x}{1 - \kappa} \|\Delta x_t\|.$$
  2. **Inverse tear diagnostic:** A large tear $\mathcal{T}_{\text{tear}}(t) \gg \frac{L_x}{1-\kappa}\Delta_{\text{calm}}$ occurs *precisely* when the move crosses a **non-local structural boundary** (ray unblock, capture cascade, liberty collapse, or check/mate cliff) — *not* uniformly on every ply, and its sign must be evaluated conditioned on whose turn it is ($\text{stm} \in \{+1, -1\}$).

### (d) Plain-English Translation
The field doesn't stay smooth across *every* move — captures and checks rip it suddenly. What *is* true is that when the operator contracts reliably ($\kappa < 1$), small quiet moves only nudge the equilibrium slightly, so carrying last turn's field forward saves settling work. When a *giant* rip shows up after properly aligning perspectives, it flags a genuine topological change — provided you don't confuse the attacker's move with the defender's move.

### (e) Empirical Status in This Repo
- **Contraction & residual confirmed.** Both `v1` (`coh_residual = 0.000402`, `mean_rho = 0.1627`) and `NoTree-v2` (`coh_residual = 0.000755`, `mean_rho = 0.1610`) maintain ultra-tight fixed-point convergence across games.
- **Honest ablation failures in `branch 06` (`notree_v2_metrics.json`).** Carrying persistent memory and wall reflection **did not** beat the simpler stateless `v1` baseline in strict 0-tree head-to-head play:
  - `NoTree-v2-Full` vs `NoTree-v2-NoMemory`: `4W / 86D / 10L` (`0.47`, **`-20.87 Elo`** — memory slightly *hurt* or tied!)
  - `NoTree-v2-Full` vs `NoTree-v2-NoWallReflect`: `14W / 74D / 12L` (`0.51`, **`+6.95 Elo`** — indistinguishable from noise!)
  - `NoTree-v2-Full` vs `NoTree-v1-Champion-1Ply`: `8W / 66D / 26L` (`0.41`, **`-63.23 Elo`** — `v2` **lost** to `v1`!)
  - `NoTree-v2-Full` vs `Pure-Mobility-0Tree`: `37W / 60D / 3L` (`0.67`, `+123.02 Elo`) and vs `Random-Legal`: `98W / 2D / 0L` (`0.99`, `+798.25 Elo`).
  *Lesson:* temporal continuity is a real mathematical property of contractive maps (and helped break 2-cycles in Experiment 2 below!), yet `v2`'s specific `beta_mem = 0.0877` evolution did **not** translate into Elo gain over `v1`.

---

## Conjecture 3 — Viability vs. Progress Factorization

### (a) Original Loose Intuition (Plain Words)
Staying alive is the engine of intelligence: if a system relentlessly avoids losing states and stays inside the safe viable core, winning should happen naturally as the opponent runs out of room.

### (b) Naive Formalization & Why It Fails (Exact Counterexample)

**Naive Statement (Survival Implies Conversion).** Let $\pi(s) \in \arg\min_{s' \in N(s)} B_{C_\infty}(s')$ be any strict 1-ply policy minimizing a viability barrier $B_{C_\infty}$ (where $B(s) = 0$ on $C_\infty$ and $B(s) = +\infty$ on $S \setminus C_\infty$). Then every trajectory starting in a winning state $s_0 \in W \subseteq C_\infty$ reaches the goal sink $S_{\text{win}}$ in finite time.

**Exact Counterexample (Both Empirical & Synthetic).**
1. **Repo falsification (`branch 07`, `K+R vs K`).** On the exact 62,320-state `K+R vs K` tablebase (58,853 winning states, 3,467 draws), **ALL SIX** strict 0-tree models achieved **`100.00%` viability-preservation match** and **`0.00%–0.25%` false-safe rate** — yet achieved **`0.00%` checkmate conversion rate** (mean conversion plies `100.00`, DTM-optimal match only `11.75%–37.75%`)! Once every safe move scores $0$, the policy happily shuffles the rook in reversible safe cycles forever.
2. **Mathematical counterexample (Experiment 2, `test_conjectures.py`).** On our exact 26-state 4-stratum quotient graph ($|C_\infty| = 18$, Tarski converges in 4 iterations: `25 → 21 → 19 → 18 → 18`), `pure_barrier_deterministic` scores **`100.00%` survival / `0.00%` win / `100.00%` cycle stall** across 200 seeded rollouts! Even with uniform random tie-breaking, it reaches only **`53.50%` win** (mean `27.551` steps) on just 18 safe states — on `K+R`'s 58,853 safe states, the random-walk mixing time explodes far beyond 100 plies.

### (c) Sharp Formal Variant

- **Variant 3A (Barrier–Quotient-Lyapunov–Hysteresis Decomposition).** Any strict 0-tree (1-ply) value functional capable of both *never dying* and *actually winning* on a finite game graph with reversible safe cycles **must factorize** into three distinct mathematical terms:
  $$E(s; h_t) \;=\; \underbrace{B_{\partial C_\infty}(s)}_{\text{(1) Hard Viability Barrier}} \;+\; \underbrace{\alpha\, V_{\mathcal{Q}}\!\big(\pi(s)\big)}_{\text{(2) Quotient-DAG Lyapunov Tilt}} \;+\; \underbrace{\beta\, H\!\big(s;\, h_t\big)}_{\text{(3) Cross-Turn Tissue Hysteresis}},$$
  where:
  1. $B_{\partial C_\infty}(s) = 0$ on $C_\infty$ and $B_{\partial C_\infty}(s) > \max \alpha V_{\mathcal{Q}} + \max \beta H$ outside $C_\infty$ (safety dominates greed lexicographically — **positive invariance** of $C_\infty$).
  2. $\pi: C_\infty \to \mathcal{Q}$ collapses reversible cyclic fibers (e.g., identical rook-box sizes or equal pawn rank) into a **DAG quotient** $\mathcal{Q}$, and $V_{\mathcal{Q}}$ decreases strictly along edges toward the winning sink $S_{\text{win}}$ (a discrete **Control Lyapunov Function** guaranteeing finite-time termination).
  3. When $V_{\mathcal{Q}}$ is only *approximated* by a coarse local field $\widehat{V}_{\mathcal{Q}}$ (creating shallow local-minimum ripples or 2-cycles inside a fiber), a decaying visit/field-memory repulsion $H(s; h_t) = \sum_{\tau < t} \gamma^{t-\tau} \mathbf{1}[s = s_\tau]$ with $\beta$ bounded strictly below the barrier gap $B_{\text{gap}}$ breaks reversible cycles **without** introducing tree search and **without** ever allowing the agent to exit $C_\infty$.

### (d) Plain-English Translation
"Don't step off the cliff" tells you how to stand still safely forever — it does **not** tell you which way is downhill to the finish line. To actually win without searching ahead, a 0-tree energy must combine: (1) a steep fence along the cliff edge (`Barrier`), (2) a steady slope shrinking the opponent's box (`Quotient Lyapunov`), and (3) a tiny "stale-carpet" penalty on squares you just stood on (`Hysteresis`) so minor bumps in the slope can't trap you pacing in circles.

### (e) Empirical Status in This Repo (`conjecture_test_results.json`, Experiment 2)

| Strict 0-Tree (1-Ply) Policy (200 rollouts, max 60 steps) | Survival % | Goal-Sink Win % | Cycle-Stall % | Mean Steps |
|---|---:|---:|---:|---:|
| `pure_barrier_deterministic` | **100.00%** | **0.00%** | **100.00%** | `None` |
| `pure_barrier_random_tie` | **100.00%** | **53.50%** | **46.50%** | `27.551` |
| `barrier_plus_exact_dag_rank` | **100.00%** | **100.00%** | **0.00%** | **`5.170`** |
| `barrier_plus_coarse_rank_saddle` | **100.00%** | **62.00%** | **38.00%** | `5.435` |
| `barrier_plus_coarse_rank_plus_hysteresis` | **100.00%** | **100.00%** | **0.00%** | **`6.040`** |

- Exact match with `branch 07`: pure barrier reproduces `100%` safe / `0%` mate; adding an exact quotient-DAG rank immediately gives `100% / 100%` in `5.17` steps; adding coarse-rank local ripples stalls `38%` in safe 2-cycles; adding strictly 0-tree cross-turn hysteresis (`beta = 0.25, decay = 0.80`) restores **`100%` survival and `100%` win** in just `6.04` steps!
- Note: in `K+P vs K` (`branch 07`), pawn irreversibility acts as a built-in natural DAG rank — which is *why* `K+P vs K` converted **`60%–75%`** even without explicit progress shaping, while completely reversible `K+R vs K` stalled at **`0.00%`**!

---

## Conjecture 4 — Zero-Prior Ontology Emergence

### (a) Original Loose Intuition (Plain Words)
If you feed an organism zero rules-of-thumb — no piece values (`P=1, N=3, B=3, R=5, Q=9`), no "make two eyes in Go," no "control the center in Hex" — and evolve it purely for survival and keeping its future options open, it should spontaneously rediscover the textbook ontology of the game.

### (b) Naive Formalization & Why It Fails (Exact Counterexample)

**Naive Statement (Canonical Recovery).** For any game with classical strategic ontology $\mathcal{O}^*$ (piece values, bridge values, two-eye immortality), zero-prior viability evolution converges uniquely to weights $\theta^*$ whose induced sensitivities are strictly proportional to $\mathcal{O}^*$.

**Exact Counterexample / Failure Modes.**
1. **Unidentifiability under correlated survival signals.** Survival on a finite horizon conflates *mobility*, *material*, *safety*, and *board geometry*. A knight's fork/blockade mobility can mimic or exceed a queen's survival contribution inside a noisy, short-horizon `1-ply` self-play arena!
2. **Concrete repo falsification (`branch 06`, `notree_v2_metrics.json`).** Under `NoTree-v2`, the evolved piece charges completely **scrambled** textbook Chess piece ordering:
   - `v2` `g_ratios_vs_pawn`: `P = 1.00`, **`N = 4.75`**, `B = 3.65`, `R = 3.78`, **`Q = 3.04`**, `K = 3.81`!
   Here Knight (`4.75`) outranked Rook (`3.78`), Bishop (`3.65`), **and Queen (`3.04`)**!
3. **Go strength gap (`branch 09`, `go_metrics.json`).** Even though the evolved `509`-param Go organism separated two-eye vs single-eye vs eyeless shapes in the **right order**, the margin was tiny (`~0.009` trauma units!), and in strict 0-tree play it **lost decisively** (`55–145`, `0.275`, **`-168.40 Elo`**) to the trivial hand-crafted `Local-Contact-0Tree` baseline!
4. **Hex bridge ratio (`branch 05`, `hex_metrics.json`).** Evolved `bridge_lesion_energy = 0.006915` vs `isolated_lesion_energy = 0.007701` (`bridge_vs_isolated_ratio = 0.898`, slightly *below* `1.0` — bridge stones did *not* dominate isolated stones in lesion energy!), and `Hex-Coherent-1Ply` vs `Local-Degree-1Ply` was `109–91` (`0.545`, CI95 `[0.476, 0.613]` — overlapping chance!).

### (c) Sharp Formal Variant

- **Variant 4A (Viability-Cone Log-Volume Sensitivity).** Define the **$k$-step viability cone** $C_k(s) = \{s' \in S : s' \text{ reachable in } k \text{ legal safe plies}\}$. Zero-prior survival does *not* recover arbitrary textbook scoring — it recovers the **first-order sensitivity of the log viability-cone volume** (or conditional escape probability) with respect to each structural feature $n_i$:
  $$g_i^{\text{eff}}(s) \;\propto\; \frac{\partial \ln |C_k(s)|}{\partial n_i} \quad \text{(piece charge / mobility leverage)},$$
  and, for topological enclosures in Go with fixed stone count and fixed liberty count $L = 2$ (controlling for raw degree!), the **first Betti number / independent-eye invariant** $\beta_1(G)$ induces a strictly positive survival-cone sensitivity:
  $$\Delta_{\text{eye}} := \mathbb{E}\!\left[E(s) \mid \beta_1 = 0,\, L=2\right] - \mathbb{E}\!\left[E(s) \mid \beta_1 = 2,\, L=2\right] > 0,$$
  because an opponent must consume two disjoint internal vacancies rather than one external capture boundary — *even at identical instantaneous liberty count $L = 2$*.

### (d) Plain-English Translation
Evolution without priors doesn't memorize a chess grandmaster's book (`1-3-3-5-9`). It measures a narrower, sharper quantity: *"if I delete this piece or fill this loop, how much does my near-term freedom to keep moving shrink?"* That's why in clean runs it gets the **ordinal rank** right (`P < N < B < R < Q` in `v1`, and `2-eye < 1-eye < 0-eye` in `Go` at identical 2 liberties) while still getting **ratios compressed** (`Q/P ≈ 1.95`, not `9.0`!) and occasionally scrambling ranks (`v2`: `N > Q`) when extra unregularized fitness terms dominate.

### (e) Empirical Status in This Repo
- **`v1` Chess (`champion_genome.json`, 684B — STRONG ORDINAL MATCH, compressed ratios):**
  - `g_charges`: `P = 0.561`, `N = 0.639`, `B = 0.809`, `R = 0.904`, `Q = 1.096` (`K = 0.661`)
  - `g_ratios_vs_pawn`: `P = 1.00`, `N = 1.14`, `B = 1.44`, `R = 1.61`, `Q = 1.95` (`K = 1.18`) — **strictly monotonic `P < N < B < R < Q`!**
  - Counterfactual lesion energy (exact same strict order!): `P = 0.707`, `N = 0.832`, `B = 0.960`, `R = 1.042`, `Q = 1.337` (`K = -0.069`)
- **`v2` Chess (`notree_v2_metrics.json`, 700B — HONEST REGRESSION):** `N (4.75) > K (3.81) > R (3.78) > B (3.65) > Q (3.04) > P (1.00)`.
- **`Go` 7×7 (`go_metrics.json`, 509B — EXACT MATCHED-CONTROL ORDERING, small margin):** Across 120 shapes matched at **exact 8B + 8W stones, 1 connected Black group, exact 2 liberties**:
  - `two_eye_alive`: trauma `0.438676` (std `0.00176`)
  - `single_eye_vulnerable`: trauma `0.447921` (std `0.00540`), delta vs two-eye **`-0.009245`**
  - `false_eye_eyeless`: trauma `0.456823` (std `0.00755`), delta vs two-eye **`-0.018147`**
  - Beats `Random-Legal` `199–1` (`+919.54 Elo`) and `Gen0` `200–0` (`+1040.39 Elo`), but **loses** `55–145` (`-168.40 Elo`) to `Local-Contact-0Tree`.

---

## Conjecture 5 — Universal Leak-Horizon Scaling & Discrete Spectral Stiffening

### (a) Original Loose Intuition (Plain Words)
Two physical analogies were proposed:
1. *(Universal Leak)* Across completely different topologies (Chess, Hex, Go), evolution seems to discover a universal "magic leak" $\lambda \approx 0.24\text{–}0.27$.
2. *(Critical Slowing Down)* Just like an ecosystem or power grid approaching a tipping point slows down in recovering from perturbations ($\rho \uparrow 1$), a chess position approaching checkmate or queen loss should show rising $\rho_{\text{csd}} \uparrow 1$ several plies before the cliff.

### (b) Naive Formalization & Why Both Fail

1. **Why naive "Universal $\lambda \approx 0.25$" fails (radical honesty check!).**
   Inspecting the actual C++ source files (`coherent_arena.cpp:589`, `hex_invariant_arena.cpp:421`, `go_eye_arena.cpp:553,1889`) reveals:
   $$\text{leak} = 0.08 + 0.35\,\sigma(2w_{\text{leak}}), \qquad w_{\text{leak}}^{(0)} = 0 \;\Longrightarrow\; \lambda^{(0)} = 0.255!$$
   **All three arenas initialized $\lambda$ right at `0.255`!** Moreover, looking across full `generation_history`:
   - **Hex** (`hex_metrics.json`): `0.255` (gen 0) → `0.3139` (gen 10) → **`0.2735`** (champion gen 30) → drifted **down** to **`0.2176`** (gen 80) while `mean_rho` rose `0.063 → 0.430`!
   - **Go** (`go_metrics.json` vs README): `0.255` (gen 0) → `0.2429` (gen 30) → **`0.2183`** (on-disk champion gen 49; earlier README gen 59 snapshot had `0.2426`) → drifted **down** to **`0.1757`** (gen 80) while `mean_rho` rose `0.197 → 0.619`!
   - **Chess `v2`** (`notree_v2_metrics.json`): `leak_base = 0.2633`, yet per-channel `leak_vec` spread wildly from **`0.0859` to `0.4194`**!
   Furthermore, in `test_conjectures.py` Experiment 1, naive `screened_harmonic` and `damped_jacobi` operators on nonnegative graphs did *not* produce an interior Pareto bowl at all (`opt = 0.02` and `opt = 0.64` respectively — hitting endpoints!).

2. **Why naive "Continuous CSD ($\rho \uparrow 1$)" fails (exact sign reversal!).**
   For a smooth 1D fold bifurcation $x_{t+1} = x_t + r + x_t^2$ as $r \to 0^-$, the Jacobian eigenvalue at the stable equilibrium $x^* = -\sqrt{-r}$ is $f'(x^*) = 1 - 2\sqrt{-r} \uparrow 1$ (`0.1056 → 0.9717` in Experiment 3).
   In `branch 06`'s `blunder_shadow_study.json` (150 collapse trajectories vs 150 matched calm controls across `T-5..T`), **`rho_csd` moved in the exact OPPOSITE direction at EVERY single ply**:
   - `T-5`: `0.1645` vs `0.1675` (`d = -0.4355`, `z = -3.77`)
   - `T-4`: `0.1633` vs `0.1676` (`d = -0.6280`, `z = -5.44`)
   - `T-3`: `0.1637` vs `0.1675` (`d = -0.5573`, `z = -4.83`)
   - `T-2`: `0.1631` vs `0.1675` (`d = -0.6341`, `z = -5.49`)
   - `T-1`: `0.1630` vs `0.1674` (`d = -0.6174`, `z = -5.35`)
   - `T`:   `0.1631` vs `0.1673` (`d = -0.5683`, `z = -4.92`)
   Meanwhile `trauma` rose sharply (`d = +0.4886` to `+0.7282`, `z = +4.23` to `+6.31`).

### (c) Sharp Formal Variants

- **Variant 5A (Stability-Horizon Boundary for Additive Leaky Cellular Fields).** The actual update in all three repo arenas is an **additive leaky residual operator** (NOT damped Jacobi!):
  $$v^{(t+1)}(u) = \operatorname{clip}\!\Big((1 - \lambda)\,v^{(t)}(u) + \gamma_0\,\tilde{f}_\theta\!\big(\mathcal{N}_u(v^{(t)})\big),\; -2.5,\; 2.5\Big),$$
  with effective coupling $\gamma_0 \approx 0.25\text{–}0.35$. Linearizing gives $M_\lambda = (1 - \lambda)I + \gamma_0 P_{\text{int}}$, which is strictly contractive iff
  $$\lambda \;>\; \lambda_{\text{crit}} := \gamma_0\,\rho(P_{\text{int}}).$$
  - For finite effective horizon $K_{\text{eff}}$ (multi-turn persistent field: $K_{\text{eff}} \sim 10\text{–}32$ ticks), minimizing MSE vs exact harmonic truth balances **small-$\lambda$ instability divergence** against **large-$\lambda$ signal attenuation** — creating a true **interior Pareto bowl** whose minimum climbs monotonically toward $\lambda_{\text{crit}}$!
  - Adding an explicit coherence penalty ($\rho_{\text{op}} < 1$) pins $\lambda^*$ just above $\lambda_{\text{crit}}$ (`0.237–0.285` for $\gamma_0 \in [0.25, 0.30]$).

- **Variant 5B (Discrete Spectral Stiffening Theorem — Degree Pinching & Faber-Krahn).** On a bounded graph with fixed diagonal leak $\lambda \in (0, 1)$ and either:
  - *(i) Fixed-denominator degree-coupled stencil:* $M(s) = (1 - \lambda)I + (\gamma / d_{\max})\,A_{\text{active}}(s)$, or
  - *(ii) Dirichlet wall-absorbing stencil:* $M_{\text{dir}}(s) = (1 - \lambda)I + \gamma_{\text{dir}}\,D_{\text{full}}^{-1} A_{\text{active}}(s)$,

  shrinking the active legal cavity $\Omega(s)$ toward entrapment/checkmate ($d(s) \downarrow 0$, surface-to-volume ratio $\uparrow$) strictly **reduces** the Perron-Frobenius spectral radius $\rho(M(s))$ down to the pure-leak floor $(1 - \lambda)$, and drives the 6-tick contraction observable $\rho_6(s) = \|v^{(6)}-v^{(5)}\|/\|v^{(1)}-v^{(0)}\|$ monotonically **down** toward $(1 - \lambda)^5$ (**Discrete Spectral Stiffening**), while boundary-stress trauma $E(s)$ rises monotonically!
  $$\text{Continuous Fold: } r \to 0^- \implies \rho \uparrow 1, \quad \text{vs.} \quad \text{Discrete Pinch: } d(s) \downarrow 0 \implies \rho(M(s)) \downarrow (1 - \lambda),\;\; \rho_6 \downarrow (1 - \lambda)^5.$$

### (d) Plain-English Translation
First, the repo's famous `0.24–0.27` leak cluster is **not** a spooky magic constant of the universe: every arena started at `0.255`, and late generations drifted lower (`0.17–0.22`). Still, there *is* real math behind the neighborhood: in the repo's additive leaky equation, if leak $\lambda$ drops below $\gamma_0 \rho(P_{\text{int}}) \approx 0.24\text{–}0.28$, waves start amplifying instead of settling, so any long-horizon coherent field naturally sits right above that cliff.

Second, a dying chess position behaves like a **walled-in drum**, not a tipping boulder. A boulder near a cliff wobbles more and more slowly ($\rho \uparrow 1$). A king boxed into a shrinking pocket loses legal escape rays — waves bounce straight into absorbing walls and die *faster* ($\rho \downarrow$)! So the repo's "wrong-sign" `rho_csd` (`d = -0.44` to `-0.63`) was actually measuring real **Discrete Spectral Stiffening**.

### (e) Empirical Status in This Repo (`conjecture_test_results.json`, Experiments 1 & 3)
- **Experiment 1 (`repo_leaky`, $\gamma_0 = 0.30$, `eps_q = 1.5/127`, $\lambda_{\text{crit}} = 0.283\text{–}0.285$):**
  - `K = 3, 6`: unconstrained optimum stays at `0.02` (`bowl = False` — instability hasn't blown up yet); coherence-constrained (`rho_op < 0.98`) optimum pins to **`0.32`**.
  - `K = 10`: **true interior bowl** emerges at **`λ* = 0.12–0.14`** (`mse = 0.1666–0.2381`).
  - `K = 16`: interior bowl climbs to **`λ* = 0.20`** (`mse = 0.0979–0.1401`).
  - `K = 32`: interior bowl climbs to **`λ* = 0.26`** (`mse = 0.0291–0.0357`) — matching Chess (`0.2633`) and Hex (`0.2735`)!
  - Honest note: `screened_harmonic` stays at `0.02` and `damped_jacobi` stays at `0.64` across all $(D, K)$ (no ringing in nonnegative diffusion starting from $v^{(0)}=0$).
- **Experiment 3 (Exact 64-node `8×8` lattice, fixed `λ = 0.263262` matching `v1`):**
  - Continuous fold ($r: -0.20 \to -0.0002$): exact eigenvalue **`0.1056 → 0.9717`** (`monotone_up = True`), relaxation time $\tau: 0.445 \to 34.853$.
  - Discrete fixed-denom degree-coupled ($d: 28 \to 0$): `rho_op` **`0.9799 → 0.7367`**, `rho_6` **`0.8931 → 0.2171`** (`= 0.7367^5` exactly!), trauma **`0.0141 → 3.5182`** (`rho_down = True`, `trauma_up = True`).
  - Discrete Dirichlet wall-absorbing ($d: 28 \to 0$): `rho_op` **`0.9367 → 0.7367`**, `rho_6` **`0.7213 → 0.2171`**, trauma **`0.0128 → 3.5182`** (`rho_down = True`, `trauma_up = True`).
  - Note also how close `branch 06`'s observed `rho_csd` (`0.163–0.167`) lies just below the pure-leak scalar floor `0.2171` because learned negative/zero-sum `tanh` couplings shrink the effective diagonal decay slightly below `0.737` (effective per-step factor $\approx 0.163^{1/5} = 0.696$).

---

## Verification Artifact

All synthetic verification numbers above are reproducible in ~5 seconds using pure Python 3.12 stdlib:
- Script: [test_conjectures.py](file:///home/antigravity/invariant-vector-chess/exploring_related_math/experiments/test_conjectures.py)
- Raw JSON: [conjecture_test_results.json](file:///home/antigravity/invariant-vector-chess/exploring_related_math/experiments/conjecture_test_results.json)
