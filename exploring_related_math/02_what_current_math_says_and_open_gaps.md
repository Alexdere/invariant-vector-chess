# What Current Math Says & Open Research Gaps

> **Purpose.** Before inventing new math, we draw an honest boundary line between **(1) settled theorems already proved in the literature** and **(2) genuinely open problems** that touch **strict no-tree (0-search / 1-ply) bounded cellular organisms** directly. Every theorem and every gap is presented in **plain intuitive words** *and* **crisp formal mathematics**, with concrete laptop-runnable first experiments for all six open gaps.

---

## Part 1 — What Current Mathematics Already Proves

### 1. Tarski's Fixed-Point Theorem (1955) & Aubin Viability Theory (1991)

**Plain Words.**
If you want to know the exact set of positions from which a player can *stay alive forever*, you don't have to guess paths forward. Start with every legal position, repeatedly throw out any state that has no safe escape move (or where the opponent can force you into the already-thrown-out zone), and stop when nothing else gets thrown out. Mathematics guarantees this shrinking process **always hits the unique largest safe core** — it never gets stuck in an ambiguous order-dependent mess.

**Formal Statement.**
Let $(2^S, \subseteq)$ be the complete lattice of subsets of a finite state space $S$, and define the monotone controllable predecessor operator
$$\operatorname{Pre}(C) \;=\; \big\{s \in S_{\text{me}} : N(s) \cap C \neq \emptyset\big\} \;\cup\; \big\{s \in S_{\text{opp}} : N(s) \subseteq C\big\}.$$
By **Knaster–Tarski (1955)**, the monotone map $\mathcal{F}(C) = S_{\text{safe}} \cap \operatorname{Pre}(C)$ possesses a unique greatest fixed point $C_\infty = \operatorname{gfp}(\mathcal{F})$, which **Aubin (1991)** calls the **viability kernel** $\operatorname{Viab}(S_{\text{safe}})$:
$$C_0 = S_{\text{safe}}, \qquad C_{t+1} = C_t \cap \operatorname{Pre}(C_t), \qquad C_\infty = \bigcap_{t=0}^{|S|} C_t.$$

**What It Explains in This Repo.**
- Exact backward peeling is literally what generates the ground-truth tablebases in `branch 07` (`K+P vs K`: 331,352 states, `K+R vs K`: 62,320 states) and Experiment 2 (`25 → 21 → 19 → 18 → 18` in 4 iterations).
- It also explains the **fundamental gap**: $C_\infty$ is a *set membership* predicate (survival), **not** a progress ordering! Any policy that merely enforces $s' \in C_\infty$ is formally allowed to cycle forever (as in `branch 07`'s `K+R` `100%` safe / `0%` mate result).

---

### 2. Computational Complexity Barriers (Fraenkel–Lichtenstein 1981, Reisch 1981, Robson 1983, Papadimitriou 1988)

**Plain Words.**
No matter how clever a tiny fixed-size neural or cellular field is, it *cannot* solve every possible Chess, Hex, or Go position in a single fast forward pass. Mathematicians proved that those games allow you to wire arbitrary logic puzzles and exponential traps out of legal pieces. In addition, even finding a local minimum of a discrete energy landscape can be inherently slow (**PLS-complete**).

**Formal Statement.**
- **Generalized $n \times n$ Chess** (Fraenkel & Lichtenstein, 1981): deciding forced win from an arbitrary legal position is **EXPTIME-complete**.
- **Generalized $n \times n$ Go** (Robson, 1983): deciding forced win under ko/superko rules is **EXPTIME-complete**.
- **Generalized $n \times n$ Hex** (Reisch, 1981): deciding winning player from an arbitrary position is **PSPACE-complete**.
- **Polynomial Local Search (PLS-completeness)** (Johnson, Papadimitriou & Yannakakis, 1988): finding a *local* optimum of a discrete potential over a neighborhood graph can require exponential improvement steps for greedy descent.

Therefore, for any strict no-tree cellular evaluator $f_\theta$ running $K = \operatorname{poly}(n)$ ticks over $N = \operatorname{poly}(n)$ cells with width $C = \operatorname{poly}(n)$ (total runtime $\operatorname{poly}(n)$):
$$\exists\, \text{family of legal parity-gadget positions } \{s_n\} \text{ on which } \operatorname{sign}(E_\theta(s_n)) \neq \mathbf{1}[s_n \in C_\infty]$$
unconditionally for EXPTIME-hard games (by the Time Hierarchy Theorem), and conditionally on $\mathrm{P} \neq \mathrm{PSPACE}$ for Hex.

**What It Explains in This Repo.**
It kills the *naive* universal version of Conjecture 1 cleanly. Any positive theory of no-tree cellular fields **must** restrict to *quotient-regular / low-gadget-thickness* game regions or accept bounded nonzero error (like `K+P vs K`'s `12.25%` residual opposition fake-ledge error in `branch 07`).

---

### 3. Kakutani (1944) & Doyle–Snell (1984) Harmonic / Random-Walk Duality

**Plain Words.**
If you pin the goal boundary at `+1` and the trap/cliff boundary at `-1`, and then let every interior square repeatedly average its neighbors, the settled number on each square equals the exact probability that a blind drunkard wandering randomly from that square hits the goal before falling off a cliff! That's why smooth local averaging solves escape and bottleneck problems *without ever enumerating paths*.

**Formal Statement.**
Let $G = (V, E)$ be a finite connected graph with boundary $\partial V = G_{\text{goal}} \sqcup G_{\text{trap}}$ and interior $V^\circ = V \setminus \partial V$. Define the graph Laplacian $(Lu)_i = u_i - \frac{1}{\deg(i)}\sum_{j \sim i} u_j$. The unique solution $u^*$ to the discrete Dirichlet problem
$$L u^* = 0 \text{ on } V^\circ, \qquad u^*|_{G_{\text{goal}}} = +1, \qquad u^*|_{G_{\text{trap}}} = -1$$
satisfies, for a simple random walk $(X_t)$ with hitting time $\tau = \inf\{t \ge 0 : X_t \in \partial V\}$,
$$u^*(x) \;=\; \mathbb{P}_x(X_\tau \in G_{\text{goal}}) - \mathbb{P}_x(X_\tau \in G_{\text{trap}}).$$
By electrical network duality (**Doyle & Snell, 1984**), $u^*$ also minimizes the Dirichlet energy $\mathcal{E}(u) = \frac{1}{2}\sum_{(i,j)\in E}(u_i - u_j)^2$, so local Jacobi/Gauss-Seidel relaxation is monotone gradient descent on $\mathcal{E}$.

**What It Explains in This Repo.**
- Why **Hex** connection/bottlenecks and **canyon U-trap escape** (`branch 08`: `27.14%` U-trap, `70.0%` shear alley vs `0.0%` PID) respond naturally to local elliptic back-pressure!
- **Crucial limitation:** Kakutani assumes a *random* opponent (harmonic *mean*). Real games have an *adversarial* opponent (`min/max`) — which leads directly to Theorem #4!

---

### 4. Tug-of-War & the $\infty$-Laplacian PDE (Peres, Schramm, Sheffield & Wilson, 2009)

**Plain Words.**
This is the **single deepest existing mathematical cousin** to strict no-tree bounded games! Replace Kakutani's blind random walk with **Tug-of-War**: at every step, two players flip a coin to decide who moves the token to one of the neighboring squares — one player tries to reach `+1`, the other tries to drag you into `-1`. The exact value function is no longer a simple neighbor *average* — it is the **average of the BEST neighbor and the WORST neighbor**! In the continuum limit, this gives the famous **$\infty$-Laplacian PDE**.

**Formal Statement.**
On a finite graph $G = (V, E)$ with boundary $\partial V$, a function $u : V \to \mathbb{R}$ is **$\infty$-harmonic** (discrete Tug-of-War value) iff on every interior node $x \in V^\circ$,
$$\Delta_\infty^G u(x) \;:=\; \frac{1}{2}\!\left(\max_{y \sim x} u(y) + \min_{y \sim x} u(y)\right) - u(x) \;=\; 0,$$
equivalently (when each player wins control with probability $\frac{1}{2}$, or deterministically alternating with a turn variable):
$$u(x) \;=\; \frac{1}{2}\!\max_{y \sim x} u(y) + \frac{1}{2}\!\min_{y \sim x} u(y).$$
In the continuum limit $h \to 0$, $u$ is the unique viscosity solution to the normalized $\infty$-Laplace equation:
$$\Delta_\infty u \;:=\; \frac{1}{|\nabla u|^2}\,\langle D^2 u\,\nabla u,\; \nabla u\rangle \;=\; 0.$$
*(Peres, Schramm, Sheffield & Wilson, 2009: existence, uniqueness, and exact game-theoretic dynamic-programming identity!)*

**Why It Beats Linear Harmonic Averaging for Games.**
- A linear mean blurs a single forced checkmate (`-1`) against 10 safe-looking moves (`+0.5`), producing a falsely optimistic score (`+0.36`).
- The **$\infty$-Laplacian** operator (`min/max`) refuses to average away a killer tactical threat: if the opponent has *even one* crushing reply, $\min_{y \sim x} u(y) = -1$ drags the node down immediately — **while remaining a purely local 1-hop fixed-point PDE with zero trajectory tree!**
- **Wait — honest caveat:** in deterministic *alternating* (non-coin-flip) games, the exact Bellman operator is purely `max` on our nodes and `min` on opponent nodes (no $\frac{1}{2}$ blend), which is the degenerate/zero-randomness limit of biased Tug-of-War. Our current repo arenas (`v1`, `05`, `06`, `09`) use **linear stencil means + `ReLU/tanh`**, *not* explicit `min/max` or `softmin/softmax` envelopes!

---

### 5. Discrete Hodge–Helmholtz Theory (Eckmann 1944; Jiang et al. 2011; Lim 2020)

**Plain Words.**
Any arrow field drawn on the edges of a graph (for instance, "move A looks better than move B") breaks cleanly into exactly **three independent pieces**: (1) a smooth downhill **slope** (gradient — never loops!), (2) local **swirls** (curl — rock-paper-scissors loops around triangles!), and (3) global **vortices** around holes in the board (harmonic circulation). A **cycle-free** progress function exists *only* when the swirl and vortex pieces vanish!

**Formal Statement.**
For a simplicial 2-complex (vertices $V$, edges $E$, triangles $F$) with coboundary operators $d_0 : C^0 \to C^1$ (`grad`) and $d_1 : C^1 \to C^2$ (`curl`), the space of edge flows $C^1(G; \mathbb{R})$ admits the orthogonal **Hodge decomposition**:
$$C^1 \;=\; \underbrace{\operatorname{im}(d_0)}_{\text{gradient (acyclic)}} \;\oplus\; \underbrace{\operatorname{im}(d_1^*)}_{\text{curl (local 3-cycles)}} \;\oplus\; \underbrace{\ker(\Delta_1)}_{\text{harmonic (global loops)}}, \qquad \Delta_1 = d_0 d_0^* + d_1^* d_1.$$
For any pairwise preference flow $f \in C^1$, the exact potential $s = \arg\min_{s \in C^0} \|d_0 s - f\|_2^2$ extracts the integrable progress ranking, while the residual $r = f - d_0 s$ measures **cyclic intransitivity** (local curl + global loops).

**What It Explains in This Repo.**
- Explains rigorously why `branch 06` measures `mean_local_curl = 0.1760` (non-zero cyclic frustration!), why `Memoryless-APF` stalls in `branch 08` U-traps (`1.43%` escape), and why pure symmetric barrier potentials fail to break reversible `K+R` loops.
- **Honest empirical note:** in `branch 06`'s `blunder_shadow_study.json`, `local_curl` was noisy pre-collapse (`d = -0.248` to `+0.167`) and only dropped distinctly at the collapse ply `T` (`d = -0.401`, `z = -3.47`) — meaning curl alone is *not* a clean early-warning blunder predictor.

---

### 6. Banach Contraction (1922), Input-to-State Stability (Sontag 1989) & Deep Equilibrium Models (Bai et al. 2019)

**Plain Words.**
If every update tick pulls any two different guesses strictly closer together (by a factor $\kappa < 1$), then: (1) there is **one unique settled state**, (2) you always converge to it fast, (3) bumping the board slightly only bumps the settled state slightly (ISS), and (4) you can differentiate right through the *settled* state without unrolling a million ticks (Deep Equilibrium / DEQ implicit differentiation!).

**Formal Statement.**
- **Banach Fixed-Point Theorem:** If $T : \mathcal{X} \to \mathcal{X}$ on a complete metric space satisfies $d(T(u), T(v)) \le \kappa\, d(u, v)$ with $\kappa \in [0, 1)$, then $T$ has a unique fixed point $u^*$ and $\|u^{(K)} - u^*\| \le \frac{\kappa^K}{1 - \kappa}\|u^{(1)} - u^{(0)}\|$.
- **Input-to-State Stability (Sontag, 1989):** For $u_{t+1} = F(u_t, w_t)$ driven by bounded turn-to-turn input jumps $w_t = x_{t+1} - x_t$, $\|u_t - u^*_t\| \le \beta(\|u_0 - u^*_0\|, t) + \gamma(\sup_{\tau \le t} \|w_\tau\|)$ — formalizing the **contractive viability tube** in Conjecture 2A.
- **Deep Equilibrium Implicit Theorem (Bai, Kolter & Koltun, 2019):** At $u^* = F_\theta(u^*; x)$,
  $$\frac{\partial \mathcal{L}}{\partial \theta} \;=\; \frac{\partial \mathcal{L}}{\partial u^*}\!\left(I - \frac{\partial F_\theta}{\partial u^*}\right)^{-1}\!\frac{\partial F_\theta}{\partial \theta},$$
  so `branch 07`'s finite-horizon BPTT (`rel_err = 0.00288`) is a truncated Neumann-series approximation to exact equilibrium differentiation!

---

## Part 2 — Six Concrete Open Mathematical Gaps to Investigate Next

Current math gives us strong building blocks — yet leaves **six sharp, genuinely open questions** right where our strict 0-tree bounded organisms live.

---

### Gap 1 — Tight $(C, K, \epsilon_q)$ Capacity Bounds on *Quotient-Regular* Game Graphs

- **Plain Words.** Complexity theory only tells us what fails on *worst-case puzzle gadgets*. Real chess endgames like `K+R vs K` (`100.0%` viability match in **191 bytes**!) are clearly *not* adversarial gadgets. We still have **no theorem** telling us how many channels $C$, ticks $K$, and quantization bits $b$ are necessary and sufficient to approximate $\mathbf{1}_{C_\infty}$ on *natural, regular* game graphs.
- **Formal Problem.** Define a natural class $\mathcal{G}_{\text{reg}}(D, \Delta, \text{tw})$ of game graphs excluding long parity switches. Find tight upper and lower bounds on $(C, K, b)$ such that a quantized $C$-channel, $K$-tick, $b$-bit local cellular operator achieves
  $$\sup_{s \in S} \big|\widehat{\mathbf{1}}_{C_\infty}(s) - \mathbf{1}_{C_\infty}(s)\big| \;\le\; \delta \quad \text{(or bounded false-safe rate } \le \delta\text{)}.$$
  Why did `K+P vs K` **regress** from `Base` (`699B`, `12.25%` false-safe) to `Wide` (`2,675B`, `15.75%` DreamForge / `28.50%` Uniform) while `K+R vs K` hit `0.00%` at `191B`?
- **First Toy Experiment (Laptop-Runnable).** Construct a parameterized family of **2D grid chase games** (Cops-and-Robbers with $1$ obstacle wall) where board size $N \in \{6..12\}$ and wall slit width $w \in \{1..4\}$ vary cleanly. Solve exact $C_\infty$ via Tarski peeling, then train tiny cellular fields across $(C, K) \in \{2,4,8\} \times \{2,4,6,10\}$ in float32 vs `int8` to map the empirical phase transition curve $K_{\min}(D, w, \epsilon_q)$!

---

### Gap 2 — Finite-Tick Discrete Cellular Approximations to the Tug-of-War **$\infty$-Laplacian**

- **Plain Words.** Our current arenas compute *linear neighbor averages* (Kakutani style), which blur a single catastrophic blunder with safe neighbors. Exact Tug-of-War uses `max/min` ($\infty$-Laplacian), which is **sharply adversarial** yet still purely local! We do *not* yet have clean convergence or quantization-stability theorems for **finite-$K$, learned-channel, softmin/softmax $\infty$-Laplacian cellular fields** on alternating two-player games.
- **Formal Problem.** Replace linear neighbor aggregation $\bar{v}_u = \frac{1}{|N(u)|}\sum_{w \sim u} v_w$ with a **temperature-scaled log-sum-exp (soft-$\infty$-Laplacian) stencil**:
  $$T_{\beta,\lambda}(v)(u) \;=\; (1 - \lambda)\,v(u) + \lambda\!\left(\frac{1}{2}\operatorname{LSE}_{+\beta}\!\big(\{v_w\}_{w \sim u}\big) + \frac{1}{2}\operatorname{LSE}_{-\beta}\!\big(\{v_w\}_{w \sim u}\big)\right)$$
  (or turn-conditioned `LSE_{+β}` / `LSE_{-β}`). Determine the optimal annealing schedule $\beta(K)$ and contraction bound relating $T_{\beta,\lambda}^K$ to the exact discrete $\infty$-harmonic value $u^*_\infty$ — and measure whether adding a *single* `min/max` channel breaks `K+P vs K` opposition errors and Go's **`55–145` loss to `Local-Contact-0Tree`**.
- **First Toy Experiment (Laptop-Runnable).** On the exact `K+P vs K` (331,352 states) or a `6×6` mini-opposition board, compare 6-tick convergence error against exact Tarski/minimax truth for three zero-tree operators with the *same* parameter count: (a) linear mean Laplacian, (b) biased Tug-of-War $\frac{1}{2}(\max + \min)$, and (c) smooth `LSE_{±β}` ($\beta \in \{1, 3, 8, 20\}$). Measure fake-ledge false-safe rate directly!

---

### Gap 3 — Joint Control-Barrier + Cycle-Free Quotient-DAG Lyapunov Functionals in One Tiny Field

- **Plain Words.** Experiment 2 proved we need *both* a cliff fence (safety) *and* a downhill slope (progress) — plus hysteresis when the slope has bumps. Can a **single tiny weight-shared cellular network** (say `< 1 KB`) learn *both* simultaneously without the slope accidentally pushing the agent over the cliff, and without needing a hand-built quotient map $\pi$?
- **Formal Problem.** Give necessary and sufficient conditions on a **single scalar readout** $E_\theta(s) = U^\top v_\theta^{(K)}(s)$ such that:
  1. *(CBF / Positive Invariance)* $E_\theta(s) < 0$ on $C_\infty$ and $E_\theta(s) \ge 0$ on $S \setminus C_\infty$, AND
  2. *(Quotient-CLF)* On every non-terminal fiber equivalence class $[s] \in \mathcal{Q}$, there exists $s' \in N(s) \cap C_\infty$ with $E_\theta(s') \le E_\theta(s) - \delta$ ($\delta > 0$), AND
  3. The Hodge curl residual $\|r_{\text{curl}}\|$ of the induced greedy policy vanishes inside every safe stratum.
  *(Notice the tension: Lipschitz smoothness encourages constant values inside large safe plateaus, fighting condition (2)!)*
- **First Toy Experiment (Laptop-Runnable).** Take the exact 62,320-state `K+R vs K` tablebase (which is already on disk in `branch 07`!) and run a 30-second ablation testing lexicographic barrier+Lyapunov loss vs pure survival loss vs survival + decaying visit-trace hysteresis on a 699-byte strict 0-tree model. Target: move `K+R` conversion from **`0.00%`** to **`> 95%`** while holding viability-preservation at **`100.00%`**!

---

### Gap 4 — Spectral Theory of State-Dependent Degree-Pinching Operators

- **Plain Words.** Standard early-warning theory (Ecology, Climate, Neuroscience) assumes a smooth tipping point where recovery *slows down* ($\rho \uparrow 1$). Our repo proved the **exact opposite** happens on bounded discrete boards before checkmate ($\rho \downarrow$, `d = -0.44` to `-0.63`!), and Experiment 3 reproduced it cleanly via degree-pinching + Faber–Krahn wall absorption. Yet we lack a clean **unified theorem** classifying *when* a discrete dynamical system approaching collapse slows down ($\rho \uparrow 1$) versus *stiffens* ($\rho \downarrow 1 - \lambda$).
- **Formal Problem.** Consider a parameterized family of bounded nonlinear operators $F(v; s) = (1 - \lambda) v + \gamma \sigma(W_s v + b_s)$ along a collapse trajectory $s_0, s_1, \dots, s_T$ ending at an absorbing terminal $s_T$. Derive an explicit phase-boundary criterion separating:
  - **Softening / CSD regime** ($\frac{d\rho}{dt} > 0$, driven by eigenvalue approach to the unit circle or saddle-node tangency in the nonlinear gain $\sigma'$), vs.
  - **Stiffening regime** ($\frac{d\rho}{dt} < 0$, driven by shrinking active subgraph conductance / rising Dirichlet eigenvalue $\lambda_1(-\Delta_{\Omega(s_t)})$ or `tanh` saturation $\sigma' \to 0$!).
- **First Toy Experiment (Laptop-Runnable).** On the 64-node lattice of `test_conjectures.py` Experiment 3, sweep *two* axes: (i) legal degree $d: 28 \to 0$, and (ii) coupling nonlinearity gain $g$ across the critical saturation edge (with $\tanh(g \cdot x)$). Plot the exact 2D sign map of $\Delta \rho_6$: verify where stiffening flips into CSD or critical slowing down — and check whether Chess positions with *high tension / pins* (before capture) sit in a different quadrant than *cornered mates*!

---

### Gap 5 — Quantization-Stable Contraction & Limit Cycles on the `int8` Lattice

- **Plain Words.** Banach's theorem guarantees a smooth float32 contraction settles to **one exact point**. On an `int8` grid (step $\epsilon_q = 1.5/127 \approx 0.0118$), numbers can't shrink smaller than half a grid step — so a contraction can get stuck **buzzing forever in a tiny 2-cycle or plateau** right around the true answer! Worse, if a tie-break sits inside that buzz radius, the 0-tree policy flips randomly between moves.
- **Formal Problem.** Let $Q_{\epsilon_q} : \mathbb{R}^d \to (\epsilon_q \mathbb{Z})^d$ be nearest-neighbor rounding and let $T$ be a $\kappa$-contraction ($\kappa < 1$) on $\mathbb{R}^d$ with unique fixed point $u^*$. Characterize:
  1. The **ultimate invariant trapping box** $\mathcal{B}(u^*, \kappa, \epsilon_q)$ containing all discrete attractors of $\widehat{T} = Q_{\epsilon_q} \circ T$ (worst-case radius $\frac{\epsilon_q}{2(1-\kappa)}$ in $\ell_\infty$, with exact period-$p$ limit-cycle existence bounds as $\kappa \to 1^-$!), and
  2. Sharp conditions ensuring **order preservation** $\operatorname{sign}(\widehat{u}_i - \widehat{u}_j) = \operatorname{sign}(u^*_i - u^*_j)$ across a fake-ledge boundary of gap $\Delta_{\text{ledge}}$ (note Go's tiny two-eye margin `0.0092` is **smaller than one single `int8` weight step `0.0118`!**).
- **First Toy Experiment (Laptop-Runnable).** Iterate a 4-node coupled `repo_leaky` operator purely on exact integer lattice $Q_{\epsilon_q} \circ T$ across 1,000 random initializations for $\kappa \in [0.50, 0.99]$ and `bits` $\in \{6, 7, 8, 10\}$. Measure (i) exact fraction ending in fixed points vs period-2/period-k limit cycles, and (ii) minimum margin needed so zero false-safe flips occur under rounding.

---

### Gap 6 — Constructive Definition of "Gadget Thickness" (Separating Fast Percolation from Parity Locks)

- **Plain Words.** We intuitively know the difference between a *canyon wall* (easy for water/pressure to flow around!) and a *combination lock* (one wrong digit blocks everything!). But mathematics doesn't yet have a single clean graph number — a **"gadget thickness"** — that looks at a finite game graph and predicts *before training* whether a tiny 0-tree local field will solve it easily (like `K+R vs K`) or hit a brick wall (like Chess opposition, Go ko fights, or dense narrow-alley cities in `branch 08`).
- **Formal Problem.** Define a computable local-global structural invariant $\Theta(\mathcal{G}, C_\infty)$ — candidate ingredients include:
  - **Viability boundary Cheeger/conductance ratio** $\Phi(\partial C_\infty)$,
  - **Flip-sensitivity / discrete Total Variation** of $\mathbf{1}_{C_\infty}$ (how often adjacent legal states flip win/loss — exact measure of razor-thin opposition!),
  - **Spectral gap of the signed/alternating adjacency operator**, and
  - **Minimum parity-switch depth** (shortest cycle or cut switching Player/Opponent parity in $\operatorname{Pre}$).
  Conjecture: low $\Theta$ implies polynomial $(C, K)$ elliptic approximation of $C_\infty$; high $\Theta$ (like `K+P` opposition or Reisch Hex gadgets) implies exponential error growth under bounded $(C, K)$.
- **First Toy Experiment (Laptop-Runnable).** Compute all four candidate invariants on a unified suite of 5 small graphs: (1) `branch 08`-style U-trap grid, (2) `branch 08`-style dense narrow-alley grid (`0.0%` success!), (3) `K+R vs K` subgraph, (4) `K+P vs K` opposition subgraph, and (5) a tiny `3×3` Reisch-style parity switch gadget. Correlate each invariant directly against the empirical fake-ledge false-safe rate of a fixed 6-tick cellular solver!

---

## Summary Table: Settled Math vs. Open Frontier

| Topic | Already Settled? | Key Reference | Immediate Repo Payoff |
|---|---|---|---|
| Exact survival core | **YES** | Knaster–Tarski (1955), Aubin (1991) | Ground-truth `C_∞` tablebases (`branch 07`) |
| Universal poly-size 0-tree impossibility | **YES** | Fraenkel–Lichtenstein (1981), Reisch (1981), Robson (1983) | Kills naive universal Conjecture 1 |
| Linear elliptic escape duality | **YES** | Kakutani (1944), Doyle–Snell (1984) | Explains Hex & canyon U-trap back-pressure |
| Minimax local PDE duality | **YES** (continuum/infinite-tick) | Peres–Schramm–Sheffield–Wilson (2009) | **Gap 2:** finite-$K$ soft-$\infty$-Laplacian stencils |
| Cycle-free vs swirling flows | **YES** | Eckmann (1944), Jiang et al. (2011) | Explains `K+R` loops & curl diagnostics |
| Contraction, ISS & implicit diff | **YES** (continuous) | Banach (1922), Sontag (1989), Bai et al. (2019) | **Gap 5:** `int8` lattice limit cycles |
| Regular-graph $(C, K, \epsilon_q)$ bounds | **OPEN** | — | **Gap 1:** explains `Wide` regression in `K+P` |
| Single-field CBF + Quotient-CLF | **OPEN** | — | **Gap 3:** fixes `K+R` `100%` safe / `0%` mate |
| Discrete Stiffening vs CSD boundary | **OPEN** | — | **Gap 4:** formalizes `branch 06` `rho_csd` sign flip |
| Quantized Banach trapping & order | **OPEN** | — | **Gap 5:** protects Go's `0.009` eye margin on `int8` |
| "Gadget Thickness" invariant | **OPEN** | — | **Gap 6:** predicts 0-tree solvability pre-training |

---

## Companion Files
- Formalized conjectures & empirical status: [01_from_intuition_to_formal_conjectures.md](file:///home/antigravity/invariant-vector-chess/exploring_related_math/01_from_intuition_to_formal_conjectures.md)
- Reproducible verification script: [test_conjectures.py](file:///home/antigravity/invariant-vector-chess/exploring_related_math/experiments/test_conjectures.py)
- Raw JSON results: [conjecture_test_results.json](file:///home/antigravity/invariant-vector-chess/exploring_related_math/experiments/conjecture_test_results.json)
