# Invariant-Chess: Future Research & Engineering Directions

This roadmap outlines **8 ambitious research and engineering directions** growing directly out of the **invariant-vector + bounded-quotient-space** paradigm explored in `invariant-chess` (compact local WebGPU cellular/field organisms, structural lesion/trauma dynamics, reversible combinatorial quotient-stratum coding, and rule-graph topological move priors).

Each direction specifies:
- **Core Invariant Idea**
- **Concrete First Prototype / Experiment**
- **Compute & Footprint Envelope**
- **Hardest Mathematical Obstacle**
- **Why It Beats Standard Approaches**

---

## 1. Quotient-DAG Retrograde Contraction & Subspace Weak Solving

### Core Invariant Idea
Chess's state transition graph $G = (S, E)$ is **not** an unstructured $10^{44}$-vertex sea: every irreversible move (pawn push, capture, castling-right loss, promotion) strictly descends a **finite directed acyclic graph (DAG) of quotient strata** $\mathcal{Q}$. Let $\pi: S \to \mathcal{Q}$ map a board state to its invariant stratum signature:
$$\pi(s) = \big(n_P^W, n_P^B, n_N^W, \dots, n_Q^B, c_{\text{castle}}, \mathcal{Z}_2\text{-orbit}\big).$$
Crucially, **every reversible move stays inside a single stratum fiber $\pi^{-1}(q)$**, and every irreversible move maps strictly forward in the topological partial order $q \prec q'$. Because our combinatorial ranking encoder (`compression/invariant_codec_bench.py`) establishes an **exact, hole-free bijection** between $\pi^{-1}(q)$ and $[0, |\pi^{-1}(q)|)$, we can contract retrograde tablebases strictly **one topological stratum at a time**, propagating only compact *boundary value tables* across incoming edges $q' \to q$ before discarding $q'$ from RAM.

### Concrete First Prototype / Experiment
- Implement a **5-piece & 6-piece Quotient-DAG retrograde solver** in pure C/Rust/Python using our `math.comb` ranking/unranking bijection directly as the dense array index (zero hash tables, zero collision overhead).
- Benchmark peak RAM and disk footprint for `KRPvKP` and `KQPvKR` partitioned by pawn-rank strata (freezing pawn-advance layers as immutable DAG sinks) against Syzygy WDL/DTZ tables.
- Test **subspace weak solving** (proving win/draw/loss for a *single* start position inside a restricted stratum cone $\downarrow q_0$) by backward-marking only states reachable from the stratum boundary with non-losing minimax values.

### Compute & Footprint Envelope
- **6-piece pawnless strata**: $< 50\text{ MB}$ RAM per stratum fiber; single-core solve in seconds.
- **8-piece pilot stratum** (e.g., `KPPvKPP` + 2 blocked minor pieces): each pawn-locked fiber has $|V_q| \approx 10^8\text{–}10^9$ positions $\implies 12\text{–}125\text{ MB}$ at 1 bit/entry (WDL bitmap) via exact combinatorial indexing, vs. terabytes when material/pawn-structure strata are solved monolithically.
- **Storage**: 1–2 bits/position uncompressed in dense bitsets; $< 0.2$ bits/position after LZ/rANS over rank-ordered orbits exploiting $\mathbb{Z}_2$ reflection canonicalization.

### Hardest Mathematical Obstacle
- **Stratum boundary fan-in** and **ephemeral en-passant cycles**: a single 8-piece stratum can have hundreds of successor capture/promotion strata $q' \succ q$ that must be summarized without materializing all of them simultaneously. Furthermore, *en-passant* creates transient cross-layer edges that break naive pawn-rank monotonicity unless folded into the preceding double-push stratum's boundary predicate.
- **Fortress & 50-move clock interaction**: weak solving under FIDE 50-move draw rules splits each reversible fiber into up to 100 halfmove-clock slices unless upper-bound DTZ certificates are kept.

### Why It Beats Standard Approaches
- Standard retrograde engines (Nalimov, Syzygy, Scorpio) rely on bespoke per-material indexers and struggle at 7–8 pieces due to monolithic DRAM pressure (7-piece Syzygy $\approx 18.4\text{ TB}$ compressed; 8-piece projections exceed $1\text{ PB}$).
- Quotient-DAG contraction turns disk/RAM pressure from $|\text{all } k\text{-piece states}|$ into $\max_q |\pi^{-1}(q)|$ (the *single largest fiber*), while enabling exact *conditional* 8-piece sub-tablebases centered on realistic pawn structures.

---

## 2. Exact Discrete Hodge-Laplacian Chess Engines

### Core Invariant Idea
A chess position induces a weighted directed 1-cochain (tactical flow / pressure field) $F \in C^1(K)$ on the 2-complex $K$ of the board's legal-interaction graph (vertices = 64 squares, edges = legal attacks/defenses/mobility rays, 2-cells = minimal tactical triangles/quads such as pin-fork-skewer cycles). By the **Discrete Hodge Decomposition** on finite simplicial/cell complexes:
$$F = B_1^T \phi + B_2 \Psi + h$$
where:
1. **Gradient / potential flow** $B_1^T \phi$ solves the **graph Poisson / Hodge-0 Laplacian** $\Delta_0 \phi = B_1 F$ (measuring global territorial dominance and king-safety potential).
2. **Curl / solenoidal flow** $B_2 \Psi$ captures **non-conservative tactical cycles** (overloading, pins, mutual threats, Zugzwang loops, trapped-piece circulation) where no scalar potential exists!
3. **Harmonic component** $h \in \ker(\Delta_1)$ reflects **topological obstructions** (closed pawn chains, locked fortresses, opposite-colored bishop corridors).

### Concrete First Prototype / Experiment
- Construct the exact $64 \times 64$ symmetric positive semi-definite incidence Laplacian $\Delta_0 = B_1 W B_1^T$ and the triangle-cycle matrix $B_2$ for a position's live piece-interaction graph (separate White/Black and signed net channels).
- Run **8–16 Jacobi / Conjugate-Gradient iterations** in a WebGPU WGSL compute shader (fits inside a single workgroup's shared memory: $64$ floats $\times$ channels) to extract $(\phi, \|\Psi\|_2, \|h\|_2)$ per candidate move.
- Correlate curl energy $\|\Psi\|_2$ against **tactical sharpness / engine eval volatility** (comparing calm positional moves vs. pins/sacrifices/tactics on 1,000 Lichess puzzle positions).

### Compute & Footprint Envelope
- **Parameters**: $< 100$ scalar edge-weight & damping constants (no millions of NNUE weights).
- **Per-position solve**: $64$-node sparse Laplacian $\Delta_0$ converges to $10^{-3}$ in $\sim 10$ CG iterations ($\sim 2{,}000$ FLOPs CPU; $< 2\ \mu\text{s}$ batched inside a WebGPU workgroup).
- **Memory**: $< 32\text{ KB}$ per board batch in GPU SRAM / workgroup shared memory.

### Hardest Mathematical Obstacle
- **Non-linear blocker coupling**: sliding-piece edges appear and disappear discontinuously when a single pawn moves (changing the *topology* of $K$, not just edge weights $W$). A purely linear Hodge decomposition misses *discovered attacks* and *interference* unless paired with a 1-ply/2-ply spectral perturbation or X-ray attenuated edge weights (matching `train_nca_all4.py`'s `0.25` bleed factor).
- **Cycle basis selection**: on a dense 64-vertex piece graph, the full 2-clique complex has $O(n^3)$ triangles; selecting a canonical, sparse, piece-grounded 2-cell basis (e.g., shortest-path attack/defense cycles of length 3–4) is essential for real-time speed.

### Why It Beats Standard Approaches
- Hand-crafted evaluation terms (Stockfish classic) and black-box NNUEs flatten non-conservative tactical tension into a single scalar score—they cannot explicitly distinguish a *stable territorial lead* (high potential $\phi$, zero curl) from a *volatile tactical powder keg* (near-zero net $\phi$, huge curl $\Psi$).
- Exposing $(\phi, \Psi, h)$ provides a principled, algebraic **horizon-risk and search-extension trigger**: expand search when $\|\Psi\|_2$ spikes; trust static evaluation when $\|\Psi\|_2 \approx 0$ and $h$ indicates a locked fortress.

---

## 3. WebGPU 2D-Workgroup Proof-Number / Spinal-Reflex Hybrids

### Core Invariant Idea
Existing `invariant-chess` GPU prototypes evaluate 1-ply field restoration and 2-ply structural trauma uniformly across candidate moves ("spinal reflex"). However, forced mates, deep tactical refutations, and fortress breakthroughs require **asymmetric branching depth**. By mapping **one legal subtree root per WebGPU workgroup row** and parallelizing **batched 2-ply spinal-reflex leaf evaluations across workgroup columns**, a GPU shader can maintain compact **Proof-Number (`pn`) and Disproof-Number (`dn`) bounds** directly in storage buffers—expanding only the **most proving (lowest-`pn`)** or **highest-trauma** leaf frontiers while pruning structurally dead branches at the hardware wave level.

### Concrete First Prototype / Experiment
- Extend the WGSL compute pipeline to a `2D` dispatch `(num_frontiers, max_legal_moves)` where each thread evaluates a child's 6-tick homeostatic NCA trauma score and writes back `(pn_leaf, dn_leaf, trauma_delta)`.
- Maintain a compact CPU/WASM (or GPU-resident ring buffer) DAG of `16,384` active proof nodes (`16 bytes/node` = `256 KB`), selecting the top-`K` (`K = 64`) most proving leaves per GPU dispatch.
- Benchmark solve rate and wall-clock time on **WAC (Win At Chess) 300 tactical suites** and **Mate-in-3 to Mate-in-6 puzzles** comparing uniform 2-ply reflex vs. 64-way batched `pn`-spinal hybrid.

### Compute & Footprint Envelope
- **GPU memory**: `256 KB–4 MB` for active DAG + state scratchpad.
- **Throughput**: `~200k–1M` NCA-leaf evaluations/sec on an integrated laptop/browser WebGPU adapter (at 64 threads/workgroup, 6 ticks/eval).
- **Host overhead**: $< 0.5\text{ ms}$ dispatch/readback latency per frontier batch using double-buffered `MAP_READ` staging.

### Hardest Mathematical Obstacle
- **Transposition DAG cycles & GHI (Graph-History Interaction)**: standard proof-number search (`pn`/`dn`) assumes a tree; on a cyclic chess graph, shared transpositions cause double-counting of proof numbers and infinite repetition loops unless paired with **DF-PN (`df-pn`) threshold bounds** and cycle-detection via Zobrist hashes.
- **Spinal-reflex miscalibration**: initializing `pn`/`dn` from continuous NCA trauma scores risks starvations where a brilliant quiet sacrifice looks momentarily traumatic (high `dn`). Calibrating an admissible lower-bound mapping from `(trauma, curl)` to `(pn_0, dn_0)` is critical.

### Why It Beats Standard Approaches
- Traditional CPU alpha-beta search relies on deeply sequential pointer chasing and branch-heavy transposition tables that perform poorly on SIMT GPUs.
- Traditional GPU MCTS (Leela/LC0) spends huge compute on dense convolutional/transformer forward passes per node. A **2D-workgroup `pn`/spinal-reflex hybrid** keeps the evaluator microscopic (664 floats in registers!) and achieves genuine tactical depth in a **pure browser WebGPU tab** with zero server infrastructure.

---

## 4. Competitive `js13kGames` 13,312-Byte Entry

### Core Invariant Idea
Because the entire `invariant-chess` paradigm replaces gigabytes of opening books and neural weights with a **tiny differentiable rule-graph organism + combinatorial state math**, the complete playable game—legal chess rules, WebGPU/Canvas2D field renderer, living procedural audio, homeostatic 664-param (or compressed ~200-param!) NCA brain, and adaptive UI—can fit strictly inside the **13,312-byte (13 KB) zipped budget** of `js13kGames`.

### Concrete First Prototype / Experiment
- Target an exact zipped byte budget breakdown (measured via `Roadroller` + `advzip -z -4`):
  | Module | Raw JS/WGSL Target | Zipped Budget |
  |---|---:|---:|
  | Legal chess core (mailbox, castling, EP, promo, perft-verified) | ~3.4 KB | ~1.5 KB |
  | 2-ply spinal-reflex + quantized NCA weights (int8 + Huffman attractor seed) | ~2.8 KB | ~1.6 KB |
  | WebGPU/WebGL2 fluid field & organic piece renderer | ~5.5 KB | ~2.7 KB |
  | WebAudio Hodge-curl sonification (FM/filter synth, zero samples) | ~1.9 KB | ~0.9 KB |
  | Minimal DOM/Canvas UI, move input, replay/share URL codec | ~3.2 KB | ~1.5 KB |
  | **Quotient-rank shareable FEN-less board URL** + safety headroom | ~1.6 KB | ~0.8 KB |
  | **Total (with ~4.3 KB margin for polish/effects)** | **~18.4 KB** | **~9.0–12.8 KB** |
- **Bonus flex**: encode board share-links directly with our reversible `math.comb` quotient codec in Base64url (`~14–22 chars` instead of `60+` char FENs!).
- Compress NCA weights via **low-rank SVD ($r=4$) + int8 delta coding** from a homeostatic identity seed, cutting 664 floats ($2{,}656\text{ B}$) down to $< 400\text{ B}$ zipped with negligible Elo drop.

### Compute & Footprint Envelope
- **Artifact size**: strictly $\le 13{,}312$ bytes `.zip`, zero external network requests, zero third-party libraries.
- **Runtime**: 60 FPS field simulation & rendering on Chromium/Firefox/Safari (automatic WebGL2/Canvas2D fallback if WebGPU unavailable).
- **Load time**: $< 15\text{ ms}$ cold start offline.

### Hardest Mathematical Obstacle
- **Weight-compression fragility**: cellular automata live near bifurcations (stability edge of chaos). Naive int8 quantization can push spectral radius $\rho(W)$ past $1.0$, causing runaway field explosions or dead damping over 6+ ticks. Training with **quantization-aware spectral-norm clamping** ($\|W\|_2 \le 1 - \epsilon$) keeps the compressed seed strictly inside the homeostatic attractor basin.

### Why It Beats Standard Approaches
- Most 13 KB chess entries (e.g., BootChess, Toledo Nanochess) achieve tiny size by stripping UI and relying on crude classical alpha-beta loops with fixed piece-square tables.
- A homeostatic field organism turns the 13 KB constraint into an aesthetic superpower: **visible living physics** (pulsing threat fields, recoil on capture, calm glowing equilibria) with an AI opponent whose entire mind fits in $< 1\text{ KB}$.

---

## 5. Lichess Bot: "Zero-Search Homeostatic Organism"

### Core Invariant Idea
Real Elo rating against diverse humans and CCRL-calibrated bots is the ultimate antidote to circular self-play metrics. Deploying `invariant-chess` as an always-on **zero-search (1-ply field restoration)** and **2-ply spinal-reflex** Lichess Bot creates a unique public scientific benchmark: *how strong can a pure local-field homeostatic organism with 664 parameters (and no minimax tree, no alpha-beta, no MCTS, no opening book) play in live rated Blitz/Rapid?*

### Concrete First Prototype / Experiment
- Wrap the headless JS/WASM or Python/WGSL engine behind a minimal Lichess Bot API bridge (`berserk`/stdlib `urllib` NDJSON streaming), hosting two separate rated bot accounts (explicitly tagged as experimental research engines):
  1. `Homeostat-1Ply`: pure 1-ply field restoration (zero search, zero quiescence).
  2. `Spinal-2Ply`: 2-ply structural trauma reflex (catches hanging pieces & immediate recaptures/mates).
- Log full PGN + per-move `(field_energy, lesion_spike, entropy, compute_ms)` telemetry across **300+ rated games** against mixed Lichess bots (e.g., `maia1/5/9`, Stockfish levels 1–4, random/material bots) and consenting human challengers.
- Fit **Bradley-Terry / Glicko-2** curves isolating the exact Elo gain of: (a) 1-ply vs. 2-ply reflex, (b) ray-attenuated X-ray bleed, (c) Hodge curl risk penalty, and (d) opening-to-endgame phase damping.

### Compute & Footprint Envelope
- **Hardware**: runs on a single tiny CPU container (`< 50 MB RAM`, `< 5 ms/move` in Node.js/Rust/WASM) or a local WebGPU daemon.
- **Cost**: near-zero ($\sim \$0$ on free-tier hosting / local machine) with instant premove-grade response speed even at HyperBullet (`15s+0`).

### Hardest Mathematical Obstacle
- **Tactical blindness at 3+ plies (forks, back-rank mates, deflections)**: any 1- or 2-ply organism inevitably drops pieces to 3-ply combinations and mis-evaluates king-walk endgames requiring exact opposition tempo.
- **Clock/draw-repetition management**: a stateless homeostatic field naturally enters **3-fold repetition loops** in equal positions unless damped by a tiny history-repulsion energy term.

### Why It Beats Standard Approaches
- Standard chess bots compete in the crowded "yet another Stockfish clone / NNUE wrapper" arena. A **transparent, observable 664-parameter organism** turns every live game into an interpretable neuroscience experiment—users can even watch the live SVG/WebGL lesion overlay showing *why* the bot recoiled from a sacrifice or panicked under a fork.

---

## 6. Continuous Lenia / Reaction-Diffusion Board Sonification & Living Art

### Core Invariant Idea
Board positions are usually frozen as lifeless static symbols. By treating chess pieces as **boundary-condition sources/sinks** in a **continuous Lenia / Gray-Scott reaction-diffusion PDE** running at 60 FPS on the GPU:
$$\frac{\partial u}{\partial t} = \underbrace{D \nabla^2 u}_{\text{Moore diffusion}} + \underbrace{K_{\text{chess}} * u}_{\text{knight/ray kernels}} - \underbrace{\lambda_{\text{lesion}} \delta(x - x_c)}_{\text{capture trauma}} + \underbrace{\mathcal{G}(u; \mu, \sigma)}_{\text{Lenia growth}}$$
every move becomes a physical **phase transition**, and its spectral observables map naturally onto **real-time procedural WebAudio synthesis** (zero audio samples, pure DSP):
- **Total potential energy** $\|\phi\|_2 \implies$ harmonic drone root brightness & stereo width.
- **Hodge curl energy** $\|\Psi\|_2 \implies$ dissonance / inharmonic FM modulation index & vibrato rate (tactical pins literally *hum* with tension!).
- **Lesion spike** $\Delta E_{\text{trauma}}$ (capture / check) $\implies$ filtered noise transient + resonant membrane impact proportional to piece energy loss.
- **Fixed-point contraction rate** $\rho = \|u_{t+1} - u_t\| / \|u_t - u_{t-1}\| \implies$ reverb tail decay & rhythmic pulse stabilization (endgame fortresses settle into crystal-clear sine harmonics).

### Concrete First Prototype / Experiment
- Build a standalone single-HTML WebGPU + WebAudio `AudioWorklet` canvas (`128x128` continuous PDE texture overlaid cleanly with crisp SVG pieces) driven by live PGN replay (e.g., Kasparov's Immortal, Morphy's Opera Game).
- Map 4 continuous scalar observables `(potential, curl, lesion, contraction_rate)` to an FM/Karplus-Strong polyphonic engine, ensuring smooth parameter ramping (`linearRampToValueAtTime`) with zero audio clicks.
- Add an **interactive "tactical stress heatmap" scrub bar** showing the exact audio-visual crescendo at sacrifices and checkmates.

### Compute & Footprint Envelope
- **GPU**: `128x128` or `256x256` RGBA16F ping-pong texture ($\approx 130\text{ KB–}520\text{ KB}$ VRAM), `< 0.4 ms/frame` at 60 FPS even on integrated mobile GPUs.
- **Audio**: `< 3%` single-core CPU via WebAudio `AudioWorklet` at `48 kHz`, zero downloaded assets.

### Hardest Mathematical Obstacle
- **Coupling discrete legality to smooth continuous PDEs** without losing readability: if Lenia gliders drift *too* organically, pieces feel visually disconnected from attack rays; if clamped too tightly, the artwork looks static. Finding a **critical damping sweet spot** (stable steady-state patterns per legal board that visibly ripple for $\sim 1.5\text{ s}$ after each move) requires tuning kernel bandwidth $\sigma$ and growth center $\mu$ via differentiable rollouts.
- **Perceptual audio fatigue**: mapping high tension continuously to harsh dissonance becomes fatiguing over a 40-move game; psychoacoustic consonant-bias quantization (mapping curl to suspended chords / polyrhythmic pulse before true dissonance) keeps it musical.

### Why It Beats Standard Approaches
- Existing chess "sound effects" are trivial woody click `.mp3` files; existing chess visualizers draw straight red/green arrows.
- Reaction-diffusion + Hodge-curl sonification creates an **ambient, synesthetic instrument** where even a non-chess-player *feels* when a sacrifice blows open a fortress or when a position locks into a serene draw.

---

## 7. Sub-4.0 Bits/Ply Invariant-Guided Arithmetic PGN Compressor

### Core Invariant Idea
Human chess corpora (GM PGNs) compress to $\sim 5.0$–$5.2$ bits/ply under uniform legal-move coding ($\log_2 |L|$), and $\sim 4.6$ bits/ply with strong general-purpose compression / lightweight priors. In our pure-stdlib benchmark (`compression/invariant_codec_bench.py`), even a **zero-NN, 8-feature pure topological rule-graph prior** dramatically cuts move entropy on purposeful playout trajectories.

By coupling:
1. Our **exact reversible quotient-stratum state codec** (`math.comb` ranking + castling-conditioned home fixing + zero-bit conditional EP) for **O(1) random-access seek checkpoints** (e.g., every 100 games or every 64 plies), AND
2. A **tiny, causal invariant-vector probability model** (e.g., quantized 2–10 KB MLP / GBDT consuming `(piece_invariant_features, Hodge potential, curl, structural trauma, phase)`) driving a **streaming rANS (range Asymmetric Numeral Systems) entropy coder** over the legal-move distribution $P(m \mid s)$,

we can target **$< 3.5\text{–}4.0$ bits/ply** across multi-million-game Lichess/GM archives—*with zero GPU required at decode time* and *instant seekability*.

### Concrete First Prototype / Experiment
- Download a clean public 10,000-game GM/Lichess PGN benchmark slice (separate train/test split by game ID).
- Replace the 8-feature linear Boltzmann scorer in `invariant_codec_bench.py` with a **quantized int8 micro-model** (`< 64 KB` bundled directly inside the archive decoder header so decompression is 100% deterministic & self-contained!).
- Upgrade our 32-bit carryless range coder to a **fast 16-bit table-free rANS coder** in Rust/C/WASM, verifying bit-exact PGN move-stream round-trip AND checkpointed random seek to arbitrary ply `t`.
- Compare exact archive size (bytes, including model weights!) against `pgn.zst -19`, `lichess-db` binary formats, and uniform legal-move coding.

### Compute & Footprint Envelope
- **Model footprint**: `16–128 KB` deterministic integer weights (fixed-point arithmetic guarantees bit-exact cross-platform reproducibility across x86/ARM/WASM!).
- **Throughput**: `~50k–200k` plies/sec decode on 1 CPU core (dominated by fast legal-move generation, not the tiny fixed-point scorer).
- **Archive ratio**: at **3.6 bits/ply** ($\approx 0.45\text{ bytes/ply}$), a 100M-game archive averaging 80 plies takes **$\sim 3.6\text{ GB}$** instead of $\sim 45\text{ GB}$ raw PGN or $\sim 10\text{ GB}$ `zstd`.

### Hardest Mathematical Obstacle
- **Bit-exact floating-point determinism across CPUs**: entropy coders fail catastrophically on a *single ULP rounding difference* between encoder and decoder probability tables. Every feature extraction, fixed-point activation, softmax approximation (`exp` LUT), and cumulative sum normalization ($\sum q_i = 2^{14}$) must be **pure integer arithmetic**.
- **Amortizing header metadata & rare blunders**: non-move PGN tags (ELO, clock times, ECO, tournament) and rare bizarre blunders (probability $10^{-4}$ costing $\approx 13$ bits) quickly dominate the bit budget once tactical moves drop below 3.0 bits/ply. Splitting move streams from metadata streams (columnar compression) and tuning Laplace/Dirichlet tail flooring is essential.

### Why It Beats Standard Approaches
- General-purpose compressors (`zstd`, `gzip`, `lzma`) treat SAN strings like English text, failing to understand legality constraints or tactical structure.
- Giant neural compressors (LLM/Transformer arithmetic coding, e.g., `ts_zip` / Stockfish-backed coding) hit lower bits/ply (~2.5–3.2) but require **gigabytes of GPU weights** and crawl at tens of plies/sec. A **fixed-point invariant-vector rANS codec** achieves sub-4.0 bits/ply in a self-contained $< 100\text{ KB}$ decoder running entirely in browser WASM.

---

## 8. Cross-Domain Generalization: Go, Hex, Shogi, and Open-Ended Multi-Agent Cellular Ecosystems

### Core Invariant Idea
What is actually *fundamental* about `invariant-chess`—and what is merely an artifact of chess's $8\times 8$ board?

Across diverse combinatorial games and artificial-life systems, **four mathematical invariants persist unchanged**:
1. **Bounded Quotient Graphs**: any system with irreversible transitions (Go captures/ko-history? Hex stone placements! Shogi promotions/drops? Bounded multiset conservation!) decomposes into a finite stratum DAG $\mathcal{Q}$ indexed by exact multinomial/combinatorial ranking.
2. **Gauge Singularities & Topological Obstructions**: the analogue of chess pins/discovered attacks/fortresses appears as:
   - **Hex**: dual-graph percolation bridges and *virtual-connection bottlenecks* (exact Hodge-1 harmonic flow between top-bottom and left-right boundaries!).
   - **Go**: *liberties = boundary degree* of connected components, *life-and-death eyes = topological genus / $\beta_1$ homology holes* in the opponent's dual graph!
   - **Shogi**: *conservation of piece mass under drops* (exact total-piece invariant across board + both hands, changing only via promotion flips!).
3. **Viability Cones**: rather than optimizing a global terminal scalar reward, a homeostatic organism acts to remain strictly inside its **viability kernel** $\mathcal{K} = \{x : \exists \text{ control trajectory keeping } \|x(t) - x^*\| \le \epsilon\}$ (king safety in chess, alive-group two-eye genus in Go, connected percolation span in Hex).
4. **Endogenous Coherence Filters**: low-parameter local message-passing / cellular rules act as fast, interpretable **structural filters** that prune catastrophic state-space trauma without needing full forward rollouts.

### Concrete First Prototype / Experiment
- **Hex ($7\times 7$ & $11\times 11$)**: the cleanest pure-topological testbed! Hex has **no captures, no movement, purely monotone irreversible strata** (every ply strictly increases stone count by 1), and its winning condition *is literally* a discrete **graph-harmonic / electrical resistance problem** (Shannon's switching game / voltage drop across hex cells!).
  - Replace the chess stencil with a 6-neighbor hex Laplacian $\Delta_{\text{hex}}$ + WebGPU cellular homeostasis. Measure move entropy reduction and Elo vs. pure random/UCT baselines.
- **Shogi ($9\times 9$)**: extend the reversible quotient codec to include **both players' captured-hand piece multisets** (exact conservation law: $\sum \text{board} + \sum \text{hand}_W + \sum \text{hand}_B = 40$ pieces constant forever!).
- **Open-Ended Multi-Agent Cellular Ecosystem**: drop the board game rules entirely—let $N$ compact homeostatic agents (each a tiny 64–256 parameter viability-seeking NCA) compete and cooperate on a toroidal 2D resource grid where *death/damage = lesion spike* and *territory = Hodge potential $\phi$*. Measure whether emergent coalition/pinning/fortress behaviors arise spontaneously without explicit reward shaping.

### Compute & Footprint Envelope
- **Hex $11\times 11$ Laplacian**: $121 \times 121$ sparse 6-regular matrix (even simpler than chess—no sliding rays or blockers!); solves in $< 1\ \mu\text{s}$ per batch in WebGPU.
- **Go $9\times 9$ homology/liberty tracker**: union-find component graph ($81$ nodes) + local Moore/ortho stencils; fits in $< 8\text{ KB}$ per board batch.
- **Multi-agent ecosystem**: $64 \times 64$ toroidal world with $32$ agents at 60 FPS inside a single browser WebGPU tab.

### Hardest Mathematical Obstacle
- **Non-local combinatorial connectivity**: while Hex electrical conductivity captures *average* bridge strength, a single missing bottleneck cell can break an entire virtual connection (sharp $0/1$ min-cut phase transition). Similarly, in Go, *semeai* (capturing races) and *ko fights* create global parity/order dependencies that resist purely smooth local field relaxation.
- **Open-endedness without collapse**: in multi-agent cellular ecosystems, pure homeostatic viability optimization frequently collapses into static stalemate lattices ("heat death") unless coupled with exogenous resource cycles or mild evolutionary mutation of kernel parameters.

### Why It Beats Standard Approaches
- Deep RL (AlphaZero/MuZero) treats chess, Go, Hex, and Shogi as separate tabula-rasa function-approximation problems requiring distinct multi-million-parameter checkpoints and massive TPU training runs.
- Grounding each domain in its **exact quotient invariants, discrete Hodge/homology structure, and viability cones** reveals what is *universally transferable* across topologies—producing ultra-tiny, interpretable, zero-dependency engines and living simulations that teach us *why* games have strategic geometry in the first place.
