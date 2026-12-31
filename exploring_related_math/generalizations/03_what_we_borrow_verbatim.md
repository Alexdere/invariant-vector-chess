# 03 — What We Borrow Verbatim (Brick-by-Brick Attribution Audit)

> **Radical Attribution Honesty:** A common failure mode in exploratory AI research is renaming classic theorems and pretending they were invented yesterday. This document does the exact opposite: **we credit every single mathematical and algorithmic brick borrowed from prior literature, verbatim.**

*Readability note:* Read the plain-English takeaway first — then inspect the full **10-Brick Provenance Table** showing who invented each tool, the exact formal equation we reuse, and precisely which repository module runs it.

---

## 1. The Short, Honest Verdict

If you take our codebase apart into individual mathematical pieces, **virtually zero individual bricks were invented from scratch by this project.**

- Our "calm settling" rule is a **104-year-old theorem** from Stefan Banach (1922).
- Our "safe set inside sealed walls" is **Knaster–Tarski fixed-point iteration** (1955) and **Jean-Pierre Aubin's viability theory** (1991).
- Our "curl vs gradient vs harmonic tension" decomposition is **Beno Eckmann's combinatorial Hodge theory** (1944), revived for graphs and cyclic games by **Jiang–Lim–Yao–Ye** (2011) and **Lek-Heng Lim** (2020).
- Our "same rule everywhere after flipping the board" is **group equivariance** (Cohen & Welling, 2016).
- Our "tiny shared local rule running $K$ ticks" is **MPNN / Neural Cellular Automata / Deep Equilibrium** (Gilmer et al., 2017; Mordvintsev et al., 2020; Bai et al., 2019).
- Our "evolution without gradients" is **Natural Evolution Strategies / antithetic ES** (Rechenberg, 1973; Hansen & Ostermeier, 2001; Wierstra et al., 2014; Salimans et al., 2017).
- Our "20-character lossless chess URL" is classic **binomial/multinomial combinatorial ranking** (Lehmer, 1960; Knuth *TAOCP*; Katona).
- Our "Dream Forge" training loop is **wake-sleep + adversarial boundary mining** (Hinton et al., 1995; Tobin et al., 2017; Pinto et al., 2017).

Why audit this so bluntly? Because **once you subtract every borrowed brick, you can finally see clearly whether anything genuinely new remains in the *assembly* — or if it's just a neat mashup.** We take that exact question head-on (with ablation proofs and honest ceilings!) in [`04_is_there_true_emergence_and_why.md`](./04_is_there_true_emergence_and_why.md).

---

## 2. Complete Brick-by-Brick Provenance Table

| # | Mathematical / Algorithmic Brick | Original Literature Credit | Formal Core Borrowed Verbatim | Where It Lives in This Repo | What Is *Not* Claimed as Novel |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Contractive Fixed-Point Settling** | **Banach (1922)** (*Banach Fixed-Point Theorem*) | If $\|T(u) - T(v)\| \le L\|u - v\|$ with $L < 1$ on a closed metric space, $T$ has a unique fixed point $v^*$ reached geometrically: $\|v^{(t)} - v^*\| \le L^t \|v^{(0)} - v^*\|$. Measured empirically via step-ratio $\rho = \frac{\|v^{(K)} - v^{(K-1)}\|}{\|v^{(1)} - v^{(0)}\| + \varepsilon} < 1$. | `v1` core (`ρ=0.1627`), `branch 05` Hex (`ρ=0.2698`), `branch 06` (`P_csd`), `branch 07` (`ρ<0.82` penalty), `branch 08` (`fast_tanh_c`), `branch 09` Go (`ρ=0.3375`). | Contraction mappings, damped residual iteration, and empirical residual ratios are standard numerical analysis. |
| **2** | **Exact Viability Kernel ($C_\infty$)** | **Knaster (1928) / Tarski (1955)** (*Lattice Fixed-Point Theorem*); **Aubin (1991)** (*Viability Theory*) | Backward monotone operator $C_{n+1} = C_n \cap \operatorname{Pre}(C_n)$ converging to the maximal surviving invariant set $C_\infty$ (exact retrograde endgame tablebase computation). | [`branch 07`](../../branches/07_viability_kernel_and_dream_forge/README.md) (`K+P vs K`: `331,352` states, `0.51 s`; `K+R vs K`: `62,320` $D_4$-folded states, `0.17 s`). | Retrograde endgame solving is standard since Bellman/Thompson/Nalimov/Syzygy; Aubin formalized viability kernels in continuous & hybrid control. |
| **3** | **Combinatorial Hodge–Helmholtz Decomposition & Cyclic-Game Curl** | **Eckmann (1944)** (*Harmonische Funktionen*); **Jiang, Lim, Yao, Ye (2011)** (*Math. Program.*); **Lim (2020)** (*SIAM Review*) | Orthogonal 3-way split on the simplicial complex $B_1 B_2 = 0$: $F = B_1^\top \phi \oplus B_2 \Psi \oplus \mathbf{h}$, solved via CG ($\Delta_0 \phi = B_1 F$) and CGLS ($\min \|F_{\text{sol}} - B_2 \Psi\|_2$). | `v1` [`spectral_hodge_chess.py`](../../versions/v1_invariant_vector_core/docs/THEORY_INVARIANT_VECTORS.md) (French `17.72%` harm, Lucena `98.65%` grad); [`branch 04`](../../branches/04_hodge_laplacian_and_pn_hybrid_lab/README.md) `[AUX HYBRID]` (curl-gated `2→4` ply). | The theorem, boundary matrices, CG/CGLS solvers, and interpretation of curl as non-transitive cyclic flow are 100% textbook. |
| **4** | **Group Equivariance & Canonicalization** | **Cohen & Welling (2016)** (*Group Equivariant CNNs*); classical physics gauge symmetry | Enforcing $E_\theta(g \cdot x) = E_\theta(x)$ for $g \in G_{\text{gauge}}$ via exact involution/canonicalization: $\mathbb{Z}_2$ color-rank flip (Chess), $\mathbb{Z}_2$ color-transpose (Hex), $\mathbb{Z}_2 \times D_4$ (Go), ego-centric $SO(2)$ polar frame (Drone). | `v1` (`0.000e+0`), `branch 05` (`0.000e+0`), `branch 06` ($\Pi_{\mathbb{Z}_2}^2 = I$), `branch 08` polar ring, `branch 09` (`D₄` `2.98e-8` ULP). | Parameter tying by symmetry group and canonical frames are standard geometric deep learning and classical mechanics. |
| **5** | **Weight-Shared Local Message Passing & Neural CA** | **Gilmer et al. (2017)** (*MPNNs*); **Mordvintsev, Randazzo, Niklasson, Levin (2020)** (*Growing Neural Cellular Automata*) | Synchronous residual update applying one shared MLP to gathered neighbor stalks: $v_u^{(t+1)} = (1 - \lambda) v_u^{(t)} + \lambda\,\sigma(f_\theta(\mathcal{P}(v^{(t)})_u))$. | All core models: `v1` `684p`, `b05` `509p`, `b06` `700p`, `b07` `CellNet`, `b08` `312p` polar ring, `b09` `509p`. | Weight-shared cellular/graph message passing with residual leak rates (`1 - λ`) is verbatim NCA/MPNN. |
| **6** | **Implicit Equilibrium State Semantics** | **Bai, Kolter, Koltun (2019)** (*Deep Equilibrium Models / DEQ*) | Treating the settled fixed point $v^*(x) = \Phi_\theta(v^*(x) \mid x)$ — rather than an intermediate layer — as the canonical internal representation, and computing move perturbations as equilibrium shifts $v^*(x') - v^*(x)$. | `v1` lesion sensitivity $\Delta E$, `branch 06` warm-start tissue carry (`β_mem`), `branch 07` exact backprop-through-ticks. | Fixed-point equilibrium layers (and recurrent backprop / truncated unrolling) are established DEQ/RNN theory. *(Note: `branch 07` uses exact finite-step BPTT rather than implicit differentiation.)* |
| **7** | **Black-Box Evolution Strategies** | **Rechenberg (1973)** (ES); **Hansen & Ostermeier (2001)** (CMA-ES); **Wierstra et al. (2014)** (NES); **Salimans et al. (2017)** (antithetic ES) | Gradient-free optimization using paired mirrored noise $\theta \pm \sigma \epsilon$ (antithetic variates / common random numbers) with diagonal separable variance/Adam updates (`Sep-NES + Adam`). | `v1` `coherent_arena.cpp`, `branch 05` Hex, `branch 06` `NoTree-v2`, `branch 08` `downhill_water`, `branch 09` Go. | Antithetic Gaussian perturbation estimators, CRN variance reduction, and separable NES are entirely standard derivative-free optimization. |
| **8** | **Combinatorial Binomial / Quotient Ranking** | **Lehmer (1960)**; **Knuth** (*TAOCP* Vol. 4A); **Katona / Kruskal–Katona** combinatorial number system | Lossless `BigInt` multinomial ranking via $\binom{n}{k}$ conditioned on castling-fixed pieces and irreversible pawn/material strata, plus optional $\mathbb{Z}_2$ file-mirror canonicalization saving 1.00 bit/pos. | [`branch 03`](../../branches/03_quotient_url_and_living_audio_lab/README.md) `quotient_url_codec.mjs` (`100/100` lossless, `20.39` chars mean, `3.63×` vs FEN-4). | Exact ranking/unranking of combinations and quotienting by symmetry orbits are classic discrete combinatorics and enumerative coding. |
| **9** | **Control Barrier Functions (Safe-Set Boundary Enforcement)** | **Ames, Grizzle, Tabuada (2014)** (*CBF-CLF QP*); **Nagumo (1942)** (*invariance theorem*) | Keeping state trajectories inside a forward-invariant safe set $S = \{x : h(x) \ge 0\}$ by injecting boundary repulsion / invariance pressure as $h(x) \to 0^+$ (and separating safety `CBF` from progress `CLF`). | [`branch 08`](../../branches/08_downhill_water_wind_shear_control/README.md) (`0.18 m` wall-suction cliff, `>95 A` brownout & VRS ratchets); [`branch 07`](../../branches/07_viability_kernel_and_dream_forge/README.md) safety vs progress split. | Forward-invariant set enforcement and the distinction between safety barriers (`CBF`) and convergence (`CLF`) are core nonlinear control theory. |
| **10** | **Adversarial Boundary Mining & Wake–Sleep** | **Hinton, Dayan, Frey, Neal (1995)** (*Wake-Sleep Algorithm*); **Tobin et al. (2017)** / **Pinto et al. (2017)** (adversarial mining / hard-example curriculum) | Alternating a **Wake** sweep that harvests deceptive near-boundary failures ($V_\theta(a^-) \le V_\theta(a^+) + m$) with a **Sleep** gradient update mixing `50%` mined cliff-edges and `50%` uniform/DTM anchors. | [`branch 07`](../../branches/07_viability_kernel_and_dream_forge/README.md) **Dream Forge** (`-17.6%..-44.6%` fake ledges on `K+P vs K`, `0.0%` on `K+R vs K`). | Hard-negative / adversarial boundary mining and alternating wake-sleep phases are classic machine learning curricula (we merely apply them to exact Aubin kernel boundaries $C_\infty \setminus \text{int}(C_\infty)$). |

### Minor Secondary Borrowings Worth Naming Explicitly
- **Critical Slowing Down (`CSD`) intuition:** **Scheffer et al. (2009)** (*Nature*, early-warning signals for tipping points). Notably, our [`branch 06`](../../branches/06_temporal_continuity_and_wall_backpressure/README.md) test **falsified** the textbook sign on chess collapses (`rho_csd` *dropped* with Cohen's $d = -0.44 \text{ to } -0.63$, showing rigid constriction rather than critical slowing!).
- **Bradley–Terry Elo ratings:** **Bradley & Terry (1952)** / **Elo (1978)** and **Wilson (1927)** binomial confidence intervals across `branch 05`, `06`, `07`, `09`.
- **PageRank operator flux & Fibonacci empty-board geometry:** **Brin & Page (1998)** (used analytically in `THEORY_INVARIANT_VECTORS.md` to verify emergent chess piece hierarchy matches sparse-board operator invariants to $r = 0.9971$).
- **Zobrist hashing & Tromp–Taylor Go rules:** **Zobrist (1970)**; **Tromp & Taylor (1996)** (used verbatim in `v1`, `branch 01`, `branch 06`, `branch 09`).
- **Domain-specific benchmarks:** **CC0 ECO openings** (`lichess-org/chess-openings`), **Lichess Masters / Syzygy APIs** (`branch 01`), **Polyglot `.bin` spec** (`branch 01`).
- **Not borrowed from this list:** Notice we also explicitly distinguish **what we did NOT steal**: zero hardcoded chess piece values (`VALS`), zero piece-square tables (`PST`), zero `centerBias`, zero hardcoded Go eye detectors, zero GPS/global maps or splines in `downhill_water`!

---

## 3. Two Subtle Traps When Checking Novelty

1. **Naming ≠ Inventing:** Calling a leaky graph message-passing update a *"sheaf connection"*, calling a hard-negative curriculum *"Dream Forge"*, or calling `arg min` over a contractive residual field *"homeostatic coherence"* makes the physical intuition vividly clear for humans — **but it does not add a new theorem.** The math underneath stays Banach + Aubin + Eckmann + Cohen–Welling + Mordvintsev + Salimans.
2. **Mashup ≠ Automatically Useless (and ≠ Automatically Emergent):** Almost every landmark engineering paradigm (AlphaZero = MCTS + ResNet + self-play; Transformers = attention + residual + LayerNorm + Adam) is *also* assembled from individually known mathematical pieces. The **only** honest scientific question is:

> **When you lock these exact borrowed bricks together inside a sealed bounded space with zero search tree, does anything genuinely *new* snap into existence — something that *vanishes* the instant you remove any one brick?**

That question — proven strictly with our own repo's ablation failures and honest ceilings — is the entire subject of [`04_is_there_true_emergence_and_why.md`](./04_is_there_true_emergence_and_why.md).

---

## 4. Short Bibliographic Pointers

- Aubin, J.-P. (1991). *Viability Theory*. Birkhäuser.
- Bai, S., Kolter, J. Z., & Koltun, V. (2019). Deep Equilibrium Models. *NeurIPS*.
- Banach, S. (1922). Sur les opérations dans les ensembles abstraits et leur application aux équations intégrales. *Fundamenta Mathematicae*, 3, 133–181.
- Ames, A. D., Grizzle, J. W., & Tabuada, P. (2014). Control barrier function based quadratic programs with application to adaptive cruise control. *IEEE CDC*.
- Cohen, T., & Welling, M. (2016). Group equivariant convolutional networks. *ICML*.
- Eckmann, B. (1944). Harmonische Funktionen und Randwertaufgaben in einem Komplex. *Commentarii Mathematici Helvetici*, 17, 240–255.
- Gilmer, J., Schoenholz, S. S., Riley, P. F., Vinyals, O., & Dahl, G. E. (2017). Neural message passing for quantum chemistry. *ICML*.
- Hansen, N., & Ostermeier, A. (2001). Completely derandomized self-adaptation in evolution strategies. *Evolutionary Computation*, 9(2), 159–195.
- Hinton, G. E., Dayan, P., Frey, B. J., & Neal, R. M. (1995). The "wake-sleep" algorithm for unsupervised neural networks. *Science*, 268(5214), 1158–1161.
- Jiang, X., Lim, L.-H., Yao, Y., & Ye, Y. (2011). Statistical ranking and combinatorial Hodge theory. *Mathematical Programming*, 127(1), 203–244.
- Knuth, D. E. (2011). *The Art of Computer Programming, Vol. 4A: Combinatorial Algorithms*. Addison-Wesley.
- Lehmer, D. H. (1960). Teaching combinatorial tricks to a computer. *Proc. Symp. Appl. Math.*, 10, 179–193.
- Lim, L.-H. (2020). Hodge Laplacians on graphs. *SIAM Review*, 62(3), 685–715.
- Mordvintsev, A., Randazzo, E., Niklasson, E., & Levin, M. (2020). Growing neural cellular automata. *Distill*.
- Pinto, L., Davidson, J., Sukthankar, R., & Gupta, A. (2017). Robust adversarial reinforcement learning. *ICML*.
- Rechenberg, I. (1973). *Evolutionsstrategie*. Frommann-Holzboog.
- Salimans, T., Ho, J., Chen, X., Sidor, S., & Sutskever, I. (2017). Evolution strategies as a scalable alternative to reinforcement learning. *arXiv:1703.03864*.
- Scheffer, M., et al. (2009). Early-warning signals for critical transitions. *Nature*, 461, 53–59.
- Tarski, A. (1955). A lattice-theoretical fixpoint theorem and its applications. *Pacific Journal of Mathematics*, 5(2), 285–309.
- Tobin, J., et al. (2017). Domain randomization for transferring deep neural networks from simulation to the real world. *IEEE/RSJ IROS*.
- Wierstra, D., Schaul, T., Glasmachers, T., Sun, Y., Peters, J., & Schmidhuber, J. (2014). Natural evolution strategies. *JMLR*, 15, 949–980.
