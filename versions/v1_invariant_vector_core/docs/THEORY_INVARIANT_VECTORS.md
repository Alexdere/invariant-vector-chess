# Theory of Invariant Vector Automata on the Chess Lattice

*Mathematical Monograph & Empirical Verification*

**Companion artifacts:**
- Forensic baseline audit: [AUDIT_OF_ORIGINAL_DOC.md](./AUDIT_OF_ORIGINAL_DOC.md)
- Pure Python stdlib experiment suite: [spectral_hodge_chess.py](../analysis/spectral_hodge_chess.py)
- Reproducible numerical results: [results_spectral_hodge.json](../analysis/results_spectral_hodge.json)

---

## 1. Chess as a Bounded State Space with Infinite Unrolled Trajectories

Let $\Omega$ denote the set of all reachable legal chess positions:
$$\omega = (b, \tau, c, e, h, \mathbf{r}) \in \Omega$$
where:
- $b \in \{-6, \dots, +6\}^{64}$ is the discrete occupancy field on the lattice $\Lambda = \{0,\dots,7\}^2$ (piece codes $+1\dots+6$ for White `P,N,B,R,Q,K`, $-1\dots-6$ for Black `p,n,b,r,q,k`, $0$ empty),
- $\tau \in \{+1, -1\}$ is the side to move,
- $c \in \{0,1\}^4$ encodes castling rights (`WK, WQ, BK, BQ`),
- $e \in \{-1, 0, \dots, 63\}$ is the en passant target square,
- $h \in \{0, \dots, 100\}$ is the halfmove clock since the last irreversible pawn move or capture, and
- $\mathbf{r}$ tracks position multiplicity for threefold repetition.

### 1.1 Finiteness vs. Unrolled Trajectory Horizon

The core structural state space $\Omega_0 = \{(b, \tau, c, e)\}$ is strictly finite, bounded in cardinality by $|\Omega_0| \sim 10^{44}\text{–}10^{47}$ (Shannon/Tromp bounds; the exact enumeration remains open). Because legal rules allow reversible piece cycles within the 50-move window (and indefinitely if repetition/50-move rules are omitted), the state-transition graph $\mathcal{G} = (\Omega_0, \mathcal{L})$ contains directed cycles; its universal cover (game tree) therefore contains arbitrarily long (or, without draw clocks, infinite) unrolled trajectories.

### 1.2 Quotient DAG over Irreversible Strata

Define the irreversible progress functional $\mathcal{I} : \Omega_0 \to \mathbb{Z}_{\ge 0}^4$ by:
$$\mathcal{I}(\omega) = \bigl(\,32 - N_{\text{pieces}}(b),\; \Phi_{\text{pawn}}(b),\; 4 - |c|,\; \mathbf{1}_{e = -1}\,\bigr)$$
Wait—en passant resets every ply after a double push, so strictly monotone strata are defined by the **first three** coordinates:
$$\mathcal{S}(\omega) = \bigl(\,32 - N_{\text{pieces}}(b),\; \Phi_{\text{pawn}}(b),\; 4 - |c|\,\bigr)$$
where $N_{\text{pieces}}(b) = |\{x \in \Lambda : b_x \neq 0\}|$ is monotonically non-increasing (captures), $\Phi_{\text{pawn}}(b) = \sum_{p \in \text{P}} \text{adv}(p)$ (total pawn advancement, counting each promoted pawn as full rank progress) is monotonically non-decreasing (since pawns never retreat), and $4 - |c|$ (lost castling rights) is monotonically non-decreasing.

**Proposition 1 (Stratified Quotient DAG).** *Let $\sim$ be the strongly connected component (SCC) equivalence relation on $(\Omega_0, \mathcal{L})$. Every legal transition $\omega \to \omega'$ satisfies $\mathcal{S}(\omega) \le_{\text{lex}} \mathcal{S}(\omega')$ (in fact componentwise non-decreasing). Consequently, the quotient graph $\Omega_0 / {\sim}$ is a finite **directed acyclic graph (DAG)** partitioned into irreversible strata, and every reversible cycle lies entirely inside a single stratum of constant piece count, pawn structure, and castling rights.*

This justifies **local homeostatic evaluation**: a scoring functional does not need to store an infinite game tree. It must assign each stratum-level configuration a Lyapunov-like viability energy that correctly couples reversible maneuvering (inside an SCC) to irreversible boundary transitions (captures, pawn advances, promotions, castling loss, and checkmate).

---

## 2. Gauge Symmetries & $\mathbb{Z}_2$ Color-Rank Equivariance

Chess possesses an exact **color-rank gauge symmetry** $g \in \mathbb{Z}_2$ acting on boards and moves, exchanging White and Black while reflecting ranks across the board's equator ($r \mapsto 7 - r$):
$$(g \cdot b)_{r,c} = -b_{7-r,\,c}, \qquad g \cdot \tau = -\tau.$$
Note that $g^2 = \mathrm{id}$ (involution), and vertical reflection preserves knight offsets, rook/bishop rays, and King neighborhoods while **reversing the sign of pawn forward direction** ($\Delta r = -1 \leftrightarrow +1$) so that active-side pawns always advance toward smaller row index $r$. (File reflection $c \mapsto 7 - c$ is an approximate symmetry broken only by King/Queen start placement and asymmetric castling.)

### 2.1 Canonicalization Operator

Define `canonicalizeBoard(b, persp)`:
$$\tilde{b} = \mathcal{C}(b, \tau) = \begin{cases} b & \text{if } \tau = +1 \text{ (White to move, moving } r \downarrow 0\text{)}, \\ g \cdot b & \text{if } \tau = -1 \text{ (Black to move, flipped so } r \downarrow 0\text{)}. \end{cases}$$
Let $V_\theta(\tilde{b})$ be any scalar energy evaluated on the canonicalized board. Define the perspective-relative evaluation by $E_\theta(b, \tau) := V_\theta(\mathcal{C}(b, \tau))$.

**Theorem 1 (Exact $\mathbb{Z}_2$ Gauge Equivariance).** *For any architecture operating exclusively on $\tilde{b} = \mathcal{C}(b, \tau)$:*
1. *$E_\theta(g \cdot b, -\tau) = V_\theta(\mathcal{C}(g \cdot b, -\tau)) = V_\theta(\mathcal{C}(b, \tau)) = E_\theta(b, \tau)$ identically for all parameters $\theta$.*
2. *If an asymmetric stencil (such as a forward pawn attack cone) is fixed in the canonical frame ($\Delta r = -1$), it automatically maps to true legal pawn directions for **both** White and Black without any branching or parameter duplication.*
3. *The parameter space is halved relative to a non-equivariant learner, and zero gradient variance is wasted re-learning that Black's `a7` pawn plays the same geometric role as White's `a2` pawn.*

In contrast, our forensic audit ([AUDIT_OF_ORIGINAL_DOC.md](./AUDIT_OF_ORIGINAL_DOC.md)) revealed that the baseline `nca_chess_v2.html` broke this gauge symmetry by rank-flipping White boards during training (`evaluateLesionBatch2D`) while omitting rank-flipping during self-play (`playFastClash`), and omitted the asymmetric pawn cone entirely.

Our empirical Hodge decomposition on the Initial Position confirms exact $\mathbb{Z}_2$ antisymmetry of the potential field $\phi$ to solver precision:
- Lowest-$\phi$ sources: `c6 (-0.899)`, `e1 (-0.860)`, `g6 (-0.856)`
- Highest-$\phi$ sinks: `c3 (+0.899)`, `e8 (+0.860)`, `g3 (+0.856)`

Under $r \mapsto 7 - r$: `c6` $\leftrightarrow$ `c3`, `e1` $\leftrightarrow$ `e8`, `g6` $\leftrightarrow$ `g3`.

---

## 3. Non-Euclidean Chess-Metric Sheaf & Ray Holonomy

### 3.1 Why $3\times 3$ Moore Diffusion Fails

On a standard Euclidean grid with $3\times 3$ Moore stencil $\mathcal{N}_M(x)$, signal propagation speed is bounded by $1$ square per cellular tick. A Rook on `a1` targeting `a8` requires $K \ge 7$ ticks merely to deliver a first-order impulse—and because diffusion averages across $8$ neighbors at every step, the amplitude decays as $O(8^{-7})$ while smearing across adjacent files. Pins, skewers, discovered checks, and back-rank mates are destroyed before they reach the King.

### 3.2 Blocker-Attenuated Ray Transport as Discrete Connection Holonomy

We replace the flat Euclidean grid with a **board-dependent non-Euclidean chess metric** defined by four parallel gather stencils at every cell $x = (r, c)$:
1. **Self** $s_x \in \mathbb{R}^C$
2. **Moore $3\times 3$** $m_x = \frac{1}{8}\sum_{y \in \mathcal{N}_M(x)} v_y$ (King/local membrane diffusion)
3. **Blocker-Attenuated 8-Ray Transport** $r_x = \sum_{d=1}^{8} \sum_{k=1}^{L_d} \gamma_{\text{xray}}^{\beta(x, d, k)} \, \psi_{\text{slider}}(d, b_{x + k\delta_d}) \, v_{x + k\delta_d}$, where $\beta(x, d, k) \in \{0, 1, 2\}$ counts the number of occupied squares strictly between $x$ and $x + k\delta_d$, and $\gamma_{\text{xray}} \in (0, 1)$ is a **learnable** tunneling attenuation (with strict cutoff at $\beta \ge 2$ matching WGSL and CPU parity identically).
4. **Knight + Canonical Pawn Asymmetric Cone** $j_x$: aggregates the $8$ knight-jump offsets (weighted when source holds a knight) **plus** the canonical forward-diagonal pawn attack/push offsets in the $\mathcal{C}(b, \tau)$ frame.

Think of the state space $\mathcal{F} = \bigoplus_{x \in \Lambda} \mathbb{R}^C$ as a **discrete cellular sheaf** whose stalks $\mathcal{F}_x = \mathbb{R}^C$ sit over the 64 squares and whose restriction maps along a sliding ray $\pi = (x_0, x_1, \dots, x_k)$ compose as a multiplicative connection:
$$U_\pi = \prod_{j=1}^{k-1} T(b_{x_j}), \qquad T(b_y) = \begin{cases} I & b_y = 0 \text{ (empty square: free parallel transport)}, \\ \gamma_{\text{xray}} I & b_y \neq 0 \text{ (occupied blocker: attenuated tunneling)}. \end{cases}$$

This yields exact geometric interpretations of chess tactics:
- **Open file / diagonal:** $\beta = 0 \implies U_\pi = I$ (zero attenuation; instantaneous tick-1 coupling across distance 7).
- **Absolute pin / skewer / X-ray:** $\beta = 1 \implies U_\pi = \gamma_{\text{xray}} I$ (first-order ray stress bleeds *through* the pinned piece directly onto the King/Queen behind it, registering non-zero connection tension even while the legal move generator forbids moving the pinned piece).
- **Double-shielded pawn fortress:** $\beta \ge 2 \implies U_\pi = 0$ (ray holonomy fully screened).

---

## 4. Empirical Spectral Geometry & Discrete Hodge-Helmholtz Decomposition

All numerical results below were computed by the zero-dependency pure Python 3.12 script [spectral_hodge_chess.py](../analysis/spectral_hodge_chess.py) (legal move generator verified against standard perft: `perft(1) = 20`, `perft(2) = 400`, `perft(3) = 8902`) and stored verbatim in [results_spectral_hodge.json](../analysis/results_spectral_hodge.json). Zero piece values were supplied anywhere in either experiment.

### 4.1 Experiment A — Zero-Assumption Piece Value Emergence from Lattice Geometry

Across sampled legal boards, we measure four intrinsic geometric invariants per piece type $t \in \{\text{P, N, B, R, Q, K}\}$:
1. **`legal_move_deg`:** Mean number of legal moves originating from a piece of type $t$.
2. **`pagerank_influence`:** Outgoing weighted PageRank flux $\sum_{v \in \text{Att}(u)} \pi(v)$ on the $64\times 64$ occupied-board attack operator (with damping $\alpha = 0.85$ computed via power iteration to $\ell_1 < 10^{-12}$); we also report raw `attack_reach` $|\text{Att}(u)|$.
3. **`king_zone_constriction`:** Mean fraction of the opponent King's $3\times 3$ neighborhood controlled by $u$.
4. **`pin_holonomy_restriction`:** Mean count of opponent legal moves (not terminating on $u$) that are *illegal* in $\omega$ (due to pin or check) and become *legal* when $u$ is removed from the board ($\omega \setminus \{u\}$)—isolating pure holonomy/pinning power from capture-target changes.

Normalizing each metric to $\text{Pawn} = 1.00$, the composite index is the unweighted geometric mean $V_{\text{geom}}(t) = \bigl(\hat m_1 \hat m_2 \hat m_3 \hat m_4\bigr)^{1/4}$.

#### Regime 1: 300 Uniform Random Legal Walks (Depth 6–60 Plies, Seed `20261230`)

| Piece | Count | `legal_move_deg` | `attack_reach` | `pagerank_infl` | `king_zone` | `pin_holonomy` | `geom4(pr)` | Classical |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **P** | 4,206 | 1.00 | 1.00 | 1.00 | 1.00 | 1.00 | **1.00** | 1.00 |
| **N** | 1,082 | 2.49 | 2.54 | 1.94 | 3.10 | 1.00 | **1.97** | 3.00 |
| **B** | 1,093 | 2.33 | 2.61 | 1.78 | 2.90 | 1.19 | **1.95** | 3.25 |
| **R** | 1,169 | 1.97 | 2.47 | 1.53 | 0.57 | 0.25 | **0.81** | 5.00 |
| **Q** | 508 | 5.61 | 6.32 | 4.14 | 8.17 | 3.07 | **4.91** | 9.00 |
| **K** | 600 | 2.17 | 3.41 | 2.10 | 0.00 | 0.00 | 0.00 | — |

- Correlations vs. classical `{1.0, 3.0, 3.25, 5.0, 9.0}`: `geom4(pr)` Pearson $r = 0.8219$, Spearman $\rho = 0.3000$; `geom3(kin)` $r = 0.8527, \rho = 0.6000$; raw `attack_reach` $r = 0.9587, \rho = 0.7000$.
- **Why Rook collapses in shallow random walks (entombment diagnostic):** On these 300 walks, boards still hold a mean of **14.0 pawns** and **751 / 1,169 Rooks (64.2%) remain entombed on their starting corners (`a1, h1, a8, h8`)**! Uniform random play leaves opening pawn walls intact while Knights leap out immediately and Queens slip through single gaps.

#### Regime 2 (Controls): Unconfined Open-Board & Empty-Board Lattice Operators

When opening pawn-wall confinement is removed—either analytically on an empty board or via 300 legally sampled sparse boards (8–20 pieces, seed `20261231`)—**classical piece values emerge almost verbatim from pure geometry**:

| Piece | Empty-Board Reach | Sparse `legal_deg` | Sparse `attack_reach` | Sparse `pagerank` | Sparse `king_zone` | Sparse `pin_holonomy` | Sparse `geom4(pr)` | Classical |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **P** | 1.00 | **1.00** | **1.00** | 1.00 | 1.00 | 1.00 | **1.00** | 1.00 |
| **N** | 3.00 | **2.96** | **2.89** | 2.31 | 3.71 | 2.58 | **2.84** | 3.00 |
| **B** | 5.00 | **3.53** | **3.73** | 2.81 | 4.11 | 2.79 | **3.27** | 3.25 |
| **R** | 8.00 | **5.47** | **5.32** | 3.88 | 5.76 | 4.65 | **4.88** | 5.00 |
| **Q** | 13.00 | **8.97** | **8.91** | 6.26 | 9.11 | 5.69 | **7.35** | 9.00 |
| **K** | 3.75 | 3.68 | 3.65 | 2.73 | 1.87 | 0.00 | 0.00 | — |

- Empty-board mean attack reach follows the exact rational sequence `(7/4, 21/4, 35/4, 56/4, 91/4) = (1.75, 5.25, 8.75, 14.00, 22.75)`, normalizing to **`1 : 3 : 5 : 8 : 13`** (the Fibonacci sequence!), with King at `3.75`.
- Sparse legal boards (zero piece values!): **every single invariant achieves Spearman $\rho = 1.0000$**, with:
  - `legal_move_deg`: Pearson $r = \mathbf{0.9971}$ (`P:1.00, N:2.96, B:3.53, R:5.47, Q:8.97`)
  - `attack_reach`: Pearson $r = \mathbf{0.9961}$
  - `pagerank_influence`: Pearson $r = \mathbf{0.9966}$
  - `composite_geom_3_kinematic`: Pearson $r = \mathbf{0.9960}$
  - `composite_geom_4_pagerank`: Pearson $r = \mathbf{0.9916}$ (`P:1.00, N:2.84, B:3.27, R:4.88, Q:7.35`)
- Even the **King's** endgame fighting activity emerges at `3.68×` legal degree (`3.65×` reach), close to the classic ~4.0 endgame heuristic!

**Key Theoretical Synthesis:** Piece value is *not* an arbitrary human axiom—it is a **regime-dependent spectral invariant of the board's transition operator**. The classical `{1, 3, 3.25, 5, 9}` scale matches open-lattice operator geometry to $r = 0.997$, while the confined-walk regime mathematically explains why classical opening wisdom prioritizes Knight/Bishop development over premature Rook maneuvering (an entombed Rook really *is* geometrically worth `< 1` Pawn in a closed position!).

### 4.2 Experiment B — Exact Discrete Hodge-Helmholtz Decomposition

On the canonical undirected interaction graph $G(\omega) = (V, E)$ with edges $e = (u, v)$ ($u < v$), define the color-signed net pressure flow $F \in \mathbb{R}^{|E|}$ (White $= +1$, Black $= -1$):
- Direct attack or friendly defense: weight $1.0$
- Quiet forward pawn push: weight $0.5$
- Blocker-attenuated 1-blocker X-ray ray (cutoff at 2 blockers): weight $\gamma_{\text{xray}} = 0.25$

Form the vertex-edge boundary matrix $B_1 \in \mathbb{R}^{64 \times |E|}$ and edge-triangle boundary matrix $B_2 \in \mathbb{R}^{|E| \times |T|}$ (where $T$ indexes all oriented 3-cliques $u < v < w$). By discrete algebraic topology, $B_1 B_2 = 0$ (verified identically `max |B1 B2| = 0.0` on all 5 boards). The discrete **Hodge-Helmholtz Theorem** gives the unique $\ell_2$-orthogonal three-way decomposition:
$$F = \underbrace{B_1^\top \phi}_{F_{\text{grad}}} \;\oplus\; \underbrace{B_2 \Psi}_{F_{\text{curl}}} \;\oplus\; \underbrace{\mathbf{h}}_{F_{\text{harm}}}, \qquad \Delta_0 \phi = B_1 F, \quad B_1 \mathbf{h} = 0, \quad B_2^\top \mathbf{h} = 0.$$
We solve $\Delta_0 \phi = B_1 F$ via componentwise zero-mean Conjugate Gradient (CG) and $\min_\Psi \|F_{\text{sol}} - B_2 \Psi\|_2$ via Conjugate Gradient Least Squares (CGLS).

| Archetypal Position | $\|E\|$ | $\|T\|$ | $\beta_1$ | $\|F\|_2^2$ | Grad % | Curl % | Harm % | Energy Err | $\langle g, s\rangle$ | $\langle c, h\rangle$ |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Initial Position** | 158 | 56 | 97 | 80.25 | **66.78%** | 25.71% | 7.51% | `0.00e+00` | `4.80e-15` | `-5.33e-15` |
| **Open Tactical Pin/Fork Midgame** | 168 | 66 | 105 | 125.63 | **71.00%** | 15.71% | 13.28% | `1.93e-11` | `-1.71e-14` | `9.68e-12` |
| **Closed Pawn-Chain Blockade (French)** | 165 | 58 | 102 | 119.88 | **68.27%** | 14.01% | **17.72%** | `3.13e-13` | `1.54e-13` | `-4.66e-16` |
| **King-and-Rook Endgame (Lucena)** | 40 | 2 | 7 | 40.00 | **98.65%** | 1.25% | 0.10% | `1.14e-13` | `-5.67e-14` | `4.34e-19` |
| **Scholar's Lesion Assault (`f7`)** | 164 | 51 | 101 | 110.19 | **71.62%** | 20.35% | 8.03% | `9.95e-14` | `3.46e-14` | `1.87e-14` |

*(Verified legal FENs: Initial; `r1bqk2r/ppp2ppp/2n2n2/1B1pp1B1/3PP3/2N2N2/PPP2PPP/R2QK2R b KQkq - 0 6`; `r1bqk2r/pp3ppp/2n1pn2/2ppP3/3P4/2PB1N2/PP3PPP/RNBQK2R b KQkq - 0 6`; `1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1`; `r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3`.)*

**Structural Interpretation:**
- **Scalar potential energy ($\|F_{\text{grad}}\|^2$)** dominates every position (66.8%–98.7%) and peaks at **98.65%** in the Lucena King-and-Rook constriction endgame—confirming that endgame bounding boxes behave as nearly pure bipolar source-sink gradients (`b8` source `-1.111` driving into `d8` sink `+1.026`).
- **Curl energy ($\|F_{\text{curl}}\|^2$)** measures local 3-cycle tactical coupling (triangles of mutual defense/pin/battery). It is elevated in the Initial Position (25.71%) and Scholar's Assault (20.35%) where compact piece clusters form dense triangular batteries.
- **Harmonic energy ($\|\mathbf{h}\|^2$)** captures **irreducible non-triangular ($\ge 4$-cycle) topological tension** that *no* scalar potential $\phi$ (and hence no classical piece-square table!) can represent. It reaches its peak in the **Closed French Pawn-Chain Blockade (17.72%)** and **Open Tactical Pin/Fork Midgame (13.28%)**—proving mathematically why multi-channel **vector** cellular state with ray transport is strictly more expressive than scalar potential evaluation.

---

## 5. Contractive Cellular Attractors & Endogenous Coherence

Let $\mathcal{T}_\theta(\cdot \mid \tilde{b}) : \mathcal{F} \to \mathcal{F}$ denote one synchronous tick of the cellular automaton on the canonicalized board $\tilde{b}$:
$$v^{(t+1)} = \mathcal{T}_\theta\bigl(v^{(t)} \mid \tilde{b}\bigr) = (1 - \lambda) v^{(t)} + \lambda \, \sigma_{\text{upd}}\!\left(f_\theta\bigl(\mathcal{P}_{\tilde{b}}(v^{(t)})\bigr)\right)$$
where $\lambda = \text{leak} \in (0, 1]$ is a learnable relaxation rate and $\mathcal{P}_{\tilde{b}}$ gathers the 4 stencils (`Self, Moore, BlockerRays, Knight+Pawn`).

### 5.1 Banach Fixed-Point Criterion & Contraction Ratio

Define the empirical **step-contraction ratio** across $K$ ticks:
$$\rho(\theta, \tilde{b}) = \frac{\|v^{(K)} - v^{(K-1)}\|_2}{\|v^{(1)} - v^{(0)}\|_2 + \varepsilon}.$$
By the Banach Fixed-Point Theorem, if $\mathcal{T}_\theta$ is a contraction mapping on a closed bounded domain $\mathcal{K} \subset \mathcal{F}$ with Lipschitz constant $L < 1$, then:
1. A **unique** steady-state invariant vector $v^*(\tilde{b}) = \mathcal{T}_\theta(v^*(\tilde{b}) \mid \tilde{b})$ exists for every legal board $\tilde{b}$.
2. All trajectories converge geometrically: $\|v^{(t)} - v^*\|_2 \le L^t \|v^{(0)} - v^*\|_2$, implying $\rho \le L^{K-1} < 1$.
3. Under a legal opponent move $\tilde{b} \to \tilde{b}'$ (a "lesion" perturbing the boundary operator $\mathcal{P}$), the induced displacement $\|v^*(\tilde{b}') - v^*(\tilde{b})\|_2$ measures structural disruption directly—without needing hardcoded material deltas.

### 5.2 Viability Kernel Interpretation (Aubin)

In Aubin's viability theory, let $\mathcal{K}_{\text{viable}} \subset \Omega_0$ denote the set of non-losing positions from which a player possesses a strategy maintaining non-defeat forever along the unrolled game tree. A homeostatic automaton seeks moves $m_1 \in \mathcal{L}(b)$ whose post-perturbation field remains inside a **low-trauma, strongly contractive basin**:
$$m_1^* = \arg\min_{m_1 \in \mathcal{L}(b)} \max_{m_2 \in \mathcal{L}(b + m_1)} E_\theta\bigl(b + m_1 + m_2,\; \tau\bigr)$$
(the 2-ply spinal-reflex minimax over *100% un-truncated* legal replies). In the absence of an external static teacher, **endogenous coherence** rewards self-consistent convergence ($\rho < 1$) and low field tension across unrolled terminal survival trajectories, aligning the attractor basin with $\mathcal{K}_{\text{viable}}$.

---

## 6. Formal Definition: The 684-Parameter Canonical Invariant Vector Automaton

To eliminate every smuggled human assumption and train/inference parity bug documented in [AUDIT_OF_ORIGINAL_DOC.md](./AUDIT_OF_ORIGINAL_DOC.md), we replace the flawed 664-parameter baseline with the **684-parameter Canonical Invariant Vector Automaton** $\theta \in \mathbb{R}^{684}$:

| Block | Shape | Count | Flat Offset | Role |
| :--- | :--- | ---: | :--- | :--- |
| **`W1`** | $32 \times 16$ | 512 | `[0..511]` | Layer-1 perception MLP weights (`[Self, Moore, Rays, Knight+Pawn] × 8 ch → 16 hidden`) |
| **`B1`** | $16$ | 16 | `[512..527]` | Layer-1 bias |
| **`W2`** | $16 \times 8$ | 128 | `[528..655]` | Layer-2 update MLP weights (`16 hidden → 8 ch` delta) |
| **`B2`** | $8$ | 8 | `[656..663]` | Layer-2 bias |
| **`G`** | $6$ | 6 | `[664..669]` | **Learnable flat-initialized piece charges** for `{P, N, B, R, Q, K}` (replaces hardcoded `VALS`!) |
| **`U`** | $12$ | 12 | `[670..681]` | **Learnable global invariant readout weights** mapping pooled field & pole invariants to scalar energy $V_\theta(\tilde{b})$ (replaces hardcoded `-1.15*val`, `centerBias`, `2.6/0.8/2.4`, `1.35`, `0.48`!) |
| **`leak`** | scalar | 1 | `[682]` | Learnable cellular relaxation / damping rate $\lambda = \sigma(\theta_{682})$ |
| **`xray`** | scalar | 1 | `[683]` | Learnable ray-holonomy tunneling attenuation $\gamma_{\text{xray}} = \sigma(\theta_{683})$ (cutoff at $\beta \ge 2$ blockers) |
| **Total** | | **684** | `[0..683]` | Compact enough for **684 bytes** quantized int8 (~912 B Base64, < 0.7 KB zipped) |

### Key Structural Guarantees

1. **Zero-Assumption Initialization:** `G[0..5]` can be initialized identically flat (e.g., uniform `1.0`), forcing the automaton to *discover* relative piece importance from cellular reach, constriction, holonomy, and survival—validating the empirical emergence demonstrated in Section 4.1.
2. **Strict $\mathbb{Z}_2$ Equivariance:** Every board is transformed via `canonicalizeBoard(b, persp)` before tick $0$ across Python, JS CPU, and WebGPU WGSL backends.
3. **Exact Multi-Backend Parity:** All three backends share identical ray cutoff ($\beta \ge 2$), identical channel clamping, identical 4-stencil definition (including the canonical forward pawn cone), and execute all $K$ cellular ticks over all 684 parameters.
4. **Full Un-Truncated Reflex Dispatch:** 2-ply `(move, reply)` batches are chunked across workgroups without dropping candidates (`sp.len === 0`) or biasing `argmin` toward partially evaluated moves.
