# 02 — Bounded Coherence vs. 8 Established Paradigms

> **Core Focus — Strict No-Tree (`0-Search`) Models:** The column **Bounded Coherence (Core)** refers strictly to our **0-search equivariant contractive cellular fields** (`312–700` parameters, `4–6` local ticks, zero branching trees or rollout sampling). Whenever a comparison mentions our repo's auxiliary yardsticks (`2-ply`, `branch 04` `2→4` ply, `branch 07` `MicroAB`, `branch 08` `Rollout-MPPI-16`), they are explicitly marked **`[OUTSIDE CORE FOCUS — AUXILIARY YARDSTICK]`**.

*Readability note:* First comes a quick, fair, plain-English contrast for each paradigm — giving established methods full credit where they win hands down! — followed by a **Master Apples-to-Apples Comparison Matrix** and a crisp formal summary of *why* the latency, capacity, and failure curves cross where they do.

---

## 1. Plain-English Comparison Against 8 Current Paradigms

### 1.1 Classical Tree Search + Handcrafted / NNUE Eval *(Stockfish, Micro-Max)*
- **What it is:** A blisteringly fast calculator that unrolls millions of future moves using alpha-beta pruning, quiescence search, and either handcrafted piece tables or a compact incrementally updated neural evaluator (`NNUE`).
- **Where it crushes us:** **Exact tactical sharpness and raw Elo.** Even our tiny classical baseline `MicroAB-D1` (`+489.1` BT Elo) beats strict 0-tree `v1` (`+221.4` BT Elo) by **`+268` Elo** because a single exact lookahead branch spots forks, hanging queens, and mate-in-1s that a blurred 6-tick pond can miss. Stockfish beats us by thousands of Elo.
- **Where Bounded Coherence is different:** Zero piece-value cheat sheet, zero branching search tree, constant $O(K|\mathcal{E}|)$ inference regardless of branching factor, and continuous applicability directly onto a `500 Hz` drone MCU without discretizing 3D physics into alpha-beta plies.
- *Repo anchor:* `branch 07` Experiment B (`[AUX-TREE]` `MicroAB-D1/D2/D3`: `489.1 / 685.3 / 797.5` vs `v1-1Ply` `221.4`).

### 1.2 Self-Play Deep RL + MCTS *(AlphaZero, MuZero, KataGo)*
- **What it is:** Deep residual/transformer networks (`10^7–10^8` parameters) coupled to Monte Carlo Tree Search (`MCTS`), trained across millions of self-play games to predict value and move priors (and in MuZero, a learned latent dynamics model).
- **Where it crushes us:** **Peak superhuman strength and long-horizon tactical discovery** across complex discrete games (Chess, Go, Shogi, Atari) with virtually zero domain heuristics.
- **Where Bounded Coherence is different:** **Four to five orders of magnitude smaller** (`312–700` params vs `~10M–100M+`), zero GPU clusters required (evolves in minutes on 2 CPU threads), runs in **`344 µs` inside `6.5 KB` RAM** on an STM32H743 microcontroller, and keeps **zero search tree at test time**. AlphaZero learns *amortized search inside a deep net reinforced by live search*; we ask how much structural intelligence fits inside a **contractive local field with no tree at all**.

### 1.3 Amortized Searchless Giant Transformers *(DeepMind 270M Searchless Chess, Ruoss et al. 2024)*
- **What it is:** A large decoder-only transformer (`~270M` parameters) trained purely by supervised learning on Stockfish action-value labels over tens of millions of positions — producing **0-search (`1-ply`) grandmaster-level chess**!
- **Why this comparison is the sharpest one:** Searchless Chess proves that **strict 0-search play can reach ~2,895 Elo** *if* you spend `270M` parameters and distill massive search-tree supervision (Stockfish's years of alpha-beta labels).
- **Where Bounded Coherence is different:**
  - **Parameter ratio:** `~400,000×` smaller (`684` params vs `270,000,000` params).
  - **Supervision:** Zero Stockfish teacher labels, zero piece-value priors, zero game databases (`v1` learned `P < N < B < R < Q` and `42.2%` Master opening moves from pure flat survival + coherence!).
  - **Inductive bias:** Equivariant physical field relaxation with readable internal stresses (`trauma`, `curl`, `ρ`), vs dense opaque token attention.
  - **Honest trade-off:** `270M` Searchless Chess demolishes `v1` in chess strength (`~2,895` vs `+221` BT Elo over Random); Bounded Coherence lives in the **ultra-tiny, self-contained, zero-teacher, real-time physical control** corner.

### 1.4 Classical Control Barrier + Control Lyapunov (`CBF-CLF QP`) & HJB Reachability *(Ames et al. 2014; Mitchell et al. 2005)*
- **What it is:** The gold standard of formal safety control. `CBF-CLF` solves a tiny convex Quadratic Program (`QP`) at every tick to keep a system inside a provably safe barrier set ($h(x) \ge 0$) while moving downhill on a Lyapunov progress function ($V(x)$). `HJB` computes the *exact* backwards reachable tube (continuous cousin of Aubin's $C_\infty$!) by solving a PDE on a state-space grid.
- **Where they crush us:** **Mathematical safety certificates.** When you know the exact ODEs, disturbances, and a hand-constructed valid barrier $h(x)$ (and have low enough dimension $n \le 5\text{–}6$ for HJB), they deliver *rigorous guarantees* — zero neural guesswork.
- **Where Bounded Coherence is different:**
  - Exact `HJB` suffers the **curse of dimensionality** (memory explodes exponentially past ~4–6 continuous dimensions) and fails on partial-observability `12 m` blindfolded LiDAR + `9 ms` delay + `28 m/s` unknown vortex shear.
  - Handcrafted `CBF`s often become **infeasible** inside non-convex U-shaped dead-end traps (because a single myopic barrier has no memory of the rear wall or lateral percolation hysteresis!).
  - In a deep sense, Bounded Coherence is a **learned, memory-bearing, equivariant surrogate for the combined `CBF` (walls) + `CLF` (ratchet) pair** — sacrificing formal continuous-time proof certificates to handle non-convex cavities, partial sensing, and discrete combinatorial graphs like Chess/Go/Hex.

### 1.5 Artificial Potential Fields (`APF`) & Rimon–Koditschek Harmonic Navigation *(Khatib 1986; Rimon & Koditschek 1992)*
- **What it is:** Treats the goal as a downhill gravity well and obstacles as repulsive hills; Rimon–Koditschek (and Laplace/harmonic potential planners) refine this on *known* maps so all saddle points are unstable and local minima disappear.
- **Where harmonic navigation crushes us:** When the **entire map is already known** in 2D/3D and static, solving Laplace's equation guarantees **exact zero-local-minima navigation** with zero training!
- **Where Bounded Coherence is different:**
  - When the map is **unknown / partially observed** (like `branch 08`'s `12 m` forward LiDAR with a `120°` blind rear sector and dynamic `28 m/s` vortices), classical memoryless `APF` gets trapped hard — scoring just **`13.0%` escaped (`5.7%` U-traps, `67.0%` battery stall)** in our 200-canyon benchmark!
  - Adding **persistent multi-channel cellular memory (`M_occ`, `H_lat`, `P_shear`, `R_stress`)** and **vector-valued contractive diffusion** jumps escape from **`13.0%` → `62.5%` (`70.0%` U-traps)** in `344 µs`!
  - On discrete graphs, our own Hodge-Helmholtz test ([`THEORY_INVARIANT_VECTORS.md`](../../versions/v1_invariant_vector_core/docs/THEORY_INVARIANT_VECTORS.md)) showed that locked French pawn chains carry **`17.72%` harmonic loop energy** — tension that *no* scalar potential $\phi$ can represent at all.

### 1.6 Sampling-Based Trajectory Rollouts (`MPC` / `MPPI`) *(Williams et al. 2016/2017)*
- **What it is:** Shoots dozens or thousands of noisy simulated action trajectories forward over a short time horizon $H$ using a dynamics model, scores each trajectory, and blends the winners.
- **Where it crushes us:** **Open multi-obstacle slaloms with crisp dynamics models.** Look at our own honest `branch 08` table: `Rollout-MPPI-16` (`[OUTSIDE CORE FOCUS — AUXILIARY YARDSTICK]`) crushed our polar homeostat inside **Dense City Blocks (`76.7%` vs `38.3%`)** because explicit short-horizon slalom rollouts thread narrow zig-zag gaps cleanly!
- **Where Bounded Coherence is different:** Inside **U-shaped cul-de-sacs** deeper than the rollout horizon $H$, memoryless short-horizon sampling is completely blind — **`Rollout-MPPI-16` scored `0.0%` on U-traps (`39.0%` battery stall)** vs **`70.0%`** for our persistent `16×8×6` polar homeostat! Rollouts trade persistent *space* for finite *time*; bounded coherence trades finite *time* for persistent *space*.

### 1.7 Standard Neural Cellular Automata (`NCA`), MPNNs & Deep Equilibrium Models (`DEQ`) *(Mordvintsev et al. 2020; Gilmer et al. 2017; Bai et al. 2019)*
- **What they are:** The direct architectural cousins of Bounded Coherence! `NCA` grows self-repairing patterns via weight-shared local pixel rules; `MPNN` runs message passing on arbitrary graphs; `DEQ` defines a layer's output implicitly as a fixed point $z^* = f_\theta(z^*, x)$.
- **Why this comparison matters (radical honesty):** Structurally, our core update law *is* a tiny equivariant `NCA`/`MPNN`/`DEQ`! Standard `NCA`/`GNN`/`DEQ` models are far more flexible for open-ended morphogenesis, molecular property prediction, image segmentation, and large-scale supervised learning.
- **What Bounded Coherence adds on top (strictly as a *system recipe*, not a new layer):** Locking **four specific constraints together** that standard `NCA`/`MPNN`/`DEQ` leave optional: (1) sealed viability boundaries (`C∞`) with reflective/observable cliffs, (2) an irreversible ratchet/progress clock (`Q_ratchet`) preventing static orbits, (3) exact gauge equivariance + domain-causal stencils (ray holonomy / 2-bridge / diagonal eyes / log-polar bins), and (4) explicit endogenous contraction gating ($\rho < 1$) + `Dream Forge` boundary-cliff mining.

### 1.8 Active Inference / Variational Free-Energy Principle *(Friston 2010)*
- **What it is:** A broad theoretical neuroscience framework modeling agents as minimizing **variational free energy** (surprise / prediction error) across generative beliefs and actions inside a **Markov blanket** separating internal from external states.
- **Conceptual kinship:** Our sealed container + `trauma` minimization + homeostatic posture maintenance looks poetically very close to Active Inference!
- **Key differences (zero hype):**
  - Standard Active Inference formulates full probabilistic beliefs $q(s)$ and **Expected Free Energy** over *planned future action sequences* (which implicitly re-introduces a policy-tree search over horizon $T$!), and has historically drawn criticism for unfalsifiable flexibility when choosing priors/generative models.
  - Bounded Coherence is **non-probabilistic, strictly 0-tree, constructively falsifiable, and tiny**: exact deterministic `int8` weights (`312–700 B`), exact `C∞` tablebase checks (`branch 07`), exact `perft`/hardware timing proofs (`344 µs` on STM32H743), and clean empirical ablation failures (`K+R` `0%` mate, `wall_backpressure` null, Go `24.5%` vs heuristic).

---

## 2. Master Apples-to-Apples Comparison Matrix

| Paradigm | Core Mechanism | Tree / Rollout Policy | Prior Knowledge Needed | Typical Parameter Footprint | Inference Latency Scaling (per step) | Interpretability | Biggest Failure Mode | Sweet Spot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bounded Coherence (Core)** | Weight-shared equivariant contractive field ($K=4\text{–}6$ ticks) inside sealed walls + ratchet | **Strict 0-Tree** (1-step action argmin; *0 opponent plies*) | Container rules, walls, symmetry $G$, causal stencil $\mathcal{E}$ (zero piece values/maps) | **`312–700`** (`~0.3–1.2 KB`; `2.7 KB` Wide) | **$O(K \cdot |\mathcal{E}| + |\mathcal{A}|)$** (`344 µs` MCU; `~2 ms` Chess 1p) | **High** — live field heatmaps, `ρ`, `trauma`, `curl`, lesion $\Delta E$ | Sharp deep tactical parity/mate gadgets; `0%` conversion without ratchet; unsealed open worlds | **Ultra-tiny, zero-teacher, real-time reflex + non-convex trap escape inside sealed spaces** |
| **Classical Tree + Eval / NNUE** *(Stockfish, MicroAB)* | Alpha-beta minimax + quiescence + heuristic / NNUE leaf eval | Deep branching tree ($d = 1\text{–}40+$) | Rules + human piece values/PSTs or large training corpus | `10^2` (hand) to `~10^7–10^8` (NNUE) | Exponential $O(b^{d/2})$ (cut by pruning) | Medium (PV line + leaf breakdown) | Continuous partial-obs physics; huge branching factor; horizon effect | Peak exact combinatorial game tactics & verifiable shortest-mate lines |
| **Self-Play Deep RL + MCTS** *(AlphaZero, MuZero, KataGo)* | Deep ResNet/Transformer + PUCT tree search + self-play | Heavy live MCTS (`100–10,000+` sims/move) | Game rules (MuZero learns dynamics too) | `~10^7–10^8+` (`40–400 MB+`) | $O(N_{\text{sims}} \cdot C_{\text{net}})$ (GPU/TPU) | Low-Medium (policy/value heads + MCTS visits) | Compute cost; brittle OOD transfer; opaque failure modes | Superhuman mastery in closed high-branching discrete games |
| **Searchless Giant Transformer** *(DeepMind 270M Chess)* | Amortized attention predicting action values directly | **0-Search** (1 forward pass) | Rules + massive search-teacher labels (Stockfish) | `~2.7 × 10^8` (`~1 GB`) | $O(L \cdot N^2 d)$ (GPU/TPU) | Low (dense attention weights) | Needs giant teacher oracle; blind outside training distribution | Fast 0-search play when massive compute & teacher labels exist |
| **`CBF-CLF QP` & `HJB` Reachability** | Convex QP barrier/Lyapunov filter; exact backward PDE tube | **0-Search** (instantaneous QP / grid lookup) | Exact ODEs, disturbance bounds, valid barrier $h(x)$ | `0` (analytic) or grid $O(M^n)$ | QP $O(u^3)$ (`<1 ms`); HJB lookup $O(1)$ after huge offline solve | **Very High** (formal proof certificates!) | `HJB`: curse of dimensionality ($n \gtrsim 6$); `CBF`: infeasible in non-convex U-traps | Safety-critical low-D known-dynamics hardware needing formal proofs |
| **`APF` & Harmonic Functions** *(Khatib, Rimon–Koditschek)* | Gradient descent on scalar goal well + obstacle repulsion / Laplace PDE | **0-Search** (instantaneous gradient) | Map geometry (exact known map for harmonic guarantee) | `0` (or map grid) | $O(1)$ local (`~10 µs` MCU APF) | **Very High** (scalar contour map) | Local-minimum U-traps (`5.7%` in `b08`); cannot encode loop/curl tension | Static known-map obstacle avoidance & ultra-cheap reactive repulsion |
| **Sampling Rollouts** *(`MPC` / `MPPI`)* | Simulates $N$ noisy trajectories over horizon $H$ & averages | **Trajectory Rollout Tree** (`N × H` sims) | Forward dynamics model + step cost | `0`–`10^3` (cost/model params) | $O(N \cdot H)$ (`308 µs` for `N=16` in `b08`) | Medium (sampled fan of future arcs) | Traps deeper than horizon $H$ (`0.0%` U-traps in `b08`!) | Smooth short-horizon multi-gap slaloms (`76.7%` Dense City in `b08`) |
| **Standard `NCA` / `MPNN` / `DEQ`** | Weight-shared local cellular / graph updates / implicit fixed point | **0-Search** (single $K$-tick / root-find pass) | Training data + task loss | `10^3–10^7` | $O(K \cdot |\mathcal{E}| \cdot d^2)$ | Medium (visual/graph node states) | Unbounded drift / oscillation without contraction & walls; stalling without ratchet | Pattern morphogenesis, GNN scientific modeling, dense vision/segment tasks |
| **Active Inference / `FEP`** | Variational free-energy minimization over generative beliefs | Usually **Expected Free Energy** policy tree over horizon $T$ | Generative model + prior preference distribution | Varies (`10^1–10^6`) | Often exponential in policy horizon unless amortized | High conceptually; lower numerically | Unfalsifiable prior tuning; heavy planning cost at scale | Computational neuroscience hypotheses & unified perception-action theory |

---

## 3. The Fundamental Trade-Off Curve: *Space* vs. *Time* vs. *Parameters*

Plain English: Every intelligent system has to pay for looking around corners. There are **three currencies**:

1. **Time at inference (Tree Search):** Unroll the future explicitly (`Stockfish`, `AlphaZero`, `MPPI`). *Huge tactical accuracy, expensive compute, stalls when the trap is deeper than your horizon.*
2. **Capacity / Parameters (Amortized Giant Net):** Memorize the value of every corner inside hundreds of millions of weights (`270M Searchless Chess`). *Fast at runtime, requires huge offline compute + teacher labels.*
3. **Structured Space (Bounded Coherence):** Store a **compressed physical posture** inside a tiny equivariant, contractive field surrounded by sealed walls and an irreversible ratchet. *Tiny footprint (`~1 KB`), `344 µs` latency, zero teacher labels, escapes deep non-convex cavities — at the cost of finite resolution blur on sharp multi-move parity/mate gadgets.*

Mathematically, if $B$ is the branching factor, $d$ is the tactical horizon needed to clear a trap, $P$ is parameter count, and $K$ is relaxation tick count:

$$\begin{aligned}
\text{Tree Search latency} &\sim O(B^d) \quad &&\text{(exponential in horizon, tiny } P\text{)},\\
\text{Giant Amortized Net} &\sim O(P_{\text{giant}}) \quad &&\text{(}P_{\text{giant}} \gg 10^8\text{, teacher-hungry)},\\
\text{Bounded Coherence (Core)} &\sim O(K \cdot |\mathcal{E}|) \quad &&\text{(}P \approx 300\text{–}700\text{, linear in sealed container size)}.
\end{aligned}$$

**When should you *not* use Bounded Coherence?**
- If you need grandmaster Chess/Go strength (`>2000` Elo) → use **Tree Search / MCTS / NNUE**.
- If you have exact low-D ODEs and need a courtroom-grade safety certificate → use **`CBF-CLF` / `HJB`**.
- If your world is an open, unsealed text/knowledge space with no crisp walls → use **Large Transformers** (and attach a formal verifier cage if safety matters).
- If you want to squeeze maximum intelligence out of **`< 2 KB`, `< 0.5 ms`, zero-GPS, zero-teacher, partial-observability sealed environments** — especially ones with U-traps, shear, or topological connectivity — **Bounded Coherence occupies a genuinely distinct, remarkably under-explored sweet spot.**
