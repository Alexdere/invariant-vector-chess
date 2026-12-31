# Bounded Coherence for Humans
### A Plain-English Guide to Teaching Tiny Living Fields to Play Games and Fly Through Windstorms — Without Searching Trees

> **Readability Promise:** You do **not** need calculus, linear algebra, machine learning, or chess programming to read this guide straight through. Every time real math or code details show up, they sit inside a closed **Optional Math & Code Box**. Skip every single box and you will still get the whole idea, completely accurately. Open any box whenever you feel like slowing down and peeking under the hood.

> **Core Focus (Important):** The heart of this entire repository is **No-Tree Models** — systems that **do not calculate branching trees of future moves**. They decide what to do right now purely by keeping their present shape coherent inside a sealed, bounded box.
>
> **A few folders also include multi-step lookahead engines (`2-ply`, `3-ply`, `4-ply`, classical alpha-beta, or trajectory rollouts).** Whenever you see one of those, it is **outside the core focus** — kept strictly as an honest measuring stick so we never fool ourselves about how strong our pure no-tree models really are.
>
> **Big-picture map & honest scorecard:** Once you finish this guide, see **[`WHERE_WE_ARE.md`](./WHERE_WE_ARE.md)** (*"a strange thing in a stranger hat"* anatomy + every verified win and scoped wall) and **[`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md)** (pinned next steps + every parked idea kept alive with provenance).

---

## Chapter 1: Two Ways to Stay Upright

Imagine someone bumps your shoulder on a moving train.

You do not freeze time, picture 50,000 possible futures for your ankles, hips, and elbows, assign a point score to every future, and choose branch #14,092. Instead, you simply live inside a **balanced posture**. When a bump arrives, your body feels the tilt right now and makes the single adjustment that keeps you unbroken and upright.

Almost every famous chess computer — from the 1990s all the way to Stockfish — works like the opposite: a **hyper-fast calculator**. You hand it a cheat sheet written by humans (*"a Queen is worth 9, control the center, protect your King"*), and it branches out through millions of imaginary future boards.

This project asks a different question:

> **What if an AI didn't search the future at all — and wasn't even handed a cheat sheet?**
> What if it just treated the world like a tiny living membrane trying to stay calm, connected, and unbroken inside firm walls?

That is our **Core Focus**: **Strict No-Tree Models** (zero branching lookahead).

<details>
<summary>Optional Math &amp; Code Box — No-Tree Core vs. Out-of-Core Yardsticks</summary>

- **Strict No-Tree (Core Focus):** Given the current state $s_t$ and immediate action set $\mathcal{A}(s_t)$, a no-tree policy evaluates only the present relaxed field $\mathbf{v}^*(s_t, a)$ produced by $K$ local contractive ticks:
  $$a^* = \arg\min_{a \in \mathcal{A}(s_t)} E_\theta\big(\mathbf{v}^*(s_t, a)\big), \qquad \text{branching depth} = 1 \text{ (0 opponent lookahead)}.$$
- **Auxiliary Yardsticks (Outside Core Focus):** Any policy evaluating $\min_{a_1}\max_{a_2}$ (`2-ply`), selective `2→4` ply extensions (`branch 04`), fixed-depth alpha-beta (`MicroClassicalAB` in `branch 07`), or 16-trajectory rollouts (`Rollout-MPPI-16` in `branch 08`) is labeled **`[OUTSIDE CORE FOCUS — AUXILIARY TREE / ROLLOUT YARDSTICK]`**.
- See [`PROVENANCE.md`](./PROVENANCE.md) and [`branches/README.md`](./branches/README.md) for the exact label on every branch.

</details>

---

## Chapter 2: A Living Pond of 64 Squares

Picture a chessboard not as wooden squares, but as a shallow pond divided into 64 tiny cells.

Each piece drops a ripple into the square beneath it. For just **six quick pulses**:
1. On pulse 1, every piece pushes a wave of pressure into the squares it reaches (pawns diagonally forward, knights in an L-jump, bishops and rooks down straight lines).
2. On pulses 2 through 6, those ripples bump into each other, push back, and even seep faintly **through** a blocking piece like a quiet X-ray — so a rook hiding behind a pawn still casts a shadow down the file.
3. By pulse 6, the pond settles down. Then the organism looks at one simple question: *"Does my side feel calm and connected, or pinched and torn?"*

To keep ourselves completely honest, when we evolved the first clean version (**`v1`**, just **684 tiny numbers** — smaller than a small thumbnail image), we gave it **zero human chess wisdom**:
- **Every piece started identical.** A Pawn and a Queen were both given strength `0.825`.
- **Zero hint to control the center.**
- **Zero human games or opening books.**

We enforced only two survival rules:
1. **Stay calm:** your internal ripples must shrink and settle instead of exploding into static.
2. **Stay alive:** don't get checkmated, and keep legal ways to move.

Just from trying to survive under those two rules, the tiny 684-number brain spontaneously rediscovered three pillars of chess on its own:
- **Piece Hierarchy:** From a completely flat start, it separated **`Pawn < Knight < Bishop < Rook < Queen`** (and when we deleted one piece at a time to test what hurt its calm most, removing a Queen hurt almost twice as much as removing a Pawn).
- **The Center:** With zero hint about the middle of the board, its attention pulled inward — center strength grew nearly **three times stronger** relative to corners.
- **Real Grandmaster Openings:** When we checked its moves against roughly 3 million real over-the-board Master games via Lichess (`branch 01`), **42% of its no-tree moves** matched real human Master theory — and in the Open Ruy Lopez it played **4 straight textbook moves** matching games played by Magnus Carlsen and Fabiano Caruana before inventing its own wild move.

And the entire game — full legal chess rules, graphics, WebGPU engine, CPU engine, and the evolved brain — zips down to **8.2 kilobytes** (with a deluxe edition including procedural sound and shareable compressed URLs at **11.5 kilobytes**, well under the 13 KB `js13kGames` ceiling).

<details>
<summary>Optional Math &amp; Code Box — The 684-Parameter Automaton &amp; "Stay Calm" Rule</summary>

- **Exact $\mathbb{Z}_2$ Gauge Symmetry:** Every board is flipped into the side-to-move's bottom-up frame before ticking, guaranteeing mathematically identical evaluations for White and Black (`|E(+1) - E(-1)| = 0.000e+0`).
- **Endogenous Coherence Ratio:**
  $$\rho = \frac{\|\mathbf{v}^{(K)} - \mathbf{v}^{(K-1)}\|}{\|\mathbf{v}^{(1)} - \mathbf{v}^{(0)}\| + 10^{-6}} < 1$$
  On the `v1` Gen-70 champion, per-tick change shrinks `0.11172 → 0.00299 → 0.00040`, giving $\rho = 0.1637$.
- **Learnable Flat Charges:** `g_type = 0.15 + 1.35 * sigmoid(2 * G[t-1])`. At Gen 0, `G = [0,0,0,0,0,0]` so every piece has `g = 0.825`. By Gen 70: `P=0.561, N=0.639, B=0.809, R=0.904, Q=1.096`. By Gen 140: `P=0.507, N=0.732, B=0.826, R=1.127, Q=1.180`.
- **Bonus Geometry Proof:** In [`spectral_hodge_chess.py`](./versions/v1_invariant_vector_core/analysis/spectral_hodge_chess.py), splitting chess attacks like wind currents (**Hodge-Helmholtz**: $F = \nabla\phi \oplus \nabla\times\Psi \oplus \mathbf{h}$) showed that locked French pawn walls trap **17.7% harmonic tension**, Scholar's Mate assaults spike **20.4% swirl/curl**, and simple King+Rook endgames collapse into a **98.7% straight downhill slope**.
- Source files: [`versions/v1_invariant_vector_core/`](./versions/v1_invariant_vector_core/README.md) · [`branches/01_precedent_and_novelty_explorer/`](./branches/01_precedent_and_novelty_explorer/README.md)

</details>

---

## Chapter 3: Why Sealed Walls Kill "Fake Ledges"

Why would a local feeling about *right now* ever protect you from falling off a cliff four moves later?

Think of pouring water into two different landscapes:
- **The open universe:** Imagine a calm river flowing through a wide valley with no outer walls. It can feel completely smooth right up until it pours off an unseen cliff, because nothing outside the valley pushes back.
- **A sealed glass box:** Now put solid walls around the valley — like the 64 squares of chess, the fixed rules, and checkmate as a drain. When a corridor hits a dead end inside a sealed box, **pressure has nowhere to go except backward up the stream**.

A "fake ledge" is a move that looks calm right now, yet quietly traps you inside a dead end. We tested this directly in **`branch 07`** on two tiny chess worlds small enough to solve **100% exactly**: **King+Pawn vs King** (where stepping one square off the right path throws away a win or causes stalemate) and **King+Rook vs King**.

We trained strict **no-tree** fields of three sizes — **Tiny (`191 bytes`)**, **Base (`699 bytes`)**, and **Wide (`2,675 bytes`)** — and tested a trick called the **Dream Forge**: instead of only showing the brain random positions, we actively hunted down the trickiest *cliff-edge* positions where one step stays safe and the next step falls off a fake ledge.

What happened?
- **Every single size improved with the Dream Forge** on `K+P vs K`: fake-ledge mistakes dropped **18% to 45%** (down to **12.2%**, keeping **95.2% viability** on a 699-byte brain).
- On `K+R vs K`, **all three Dream-Forge brains hit `0.0%` fake-ledge mistakes** (zero hanging rooks, zero stalemates — **100% safe forever**).
- **AND we caught a huge surprise:** staying *100% safe forever* didn't actually win `K+R vs K` within 100 moves (`0%` checkmates)! Why? Because the brain learned to hover safely inside the safe zone in circles instead of driving the enemy King into the corner. **Safety alone is not progress** — you need both walls to keep you safe *and* a gentle downhill slope pushing you forward.

<details>
<summary>Optional Math &amp; Code Box — Aubin's Viability Kernel &amp; Dream-Forge BPTT</summary>

- **Exact Viability Kernel ($C_\infty$):** Given a finite sealed state space $S$ and safe set $C_0$, iterating $C_{n+1} = C_n \cap \operatorname{Pre}(C_n)$ stops cleanly at the exact maximal set $C_\infty$ from which survival/winning can be guaranteed forever.
- **Exact `K+P vs K` & `K+R vs K` Tablebases:** `331,352` legal `K+P vs K` states (10/10 textbook opposition checks passed) and `62,320` $D_4$-folded `K+R vs K` states.
- **Held-Out Fake-Ledge Drop (`Uniform → Dream Forge`, strict 0-tree, 420 BPTT steps):**
  - `K+P vs K` Tiny (`191 B`): `23.0% → 15.8%` (`-31.3%` rel); Conv100 `70% → 75%`
  - `K+P vs K` Base (`699 B`): `14.8% → 12.2%` (`-17.6%` rel); Viability `95.2%`
  - `K+P vs K` Wide (`2,675 B`): `28.5% → 15.8%` (`-44.6%` rel)
  - `K+R vs K` all 3 sizes: **`0.0%` fake ledges, `100.0%` viability**, **`0.0%` 100-ply conversion** (3-fold repetition orbits safely inside $C_\infty$).
- **Files:** [`branches/07_viability_kernel_and_dream_forge/`](./branches/07_viability_kernel_and_dream_forge/README.md) · [`dream_forge_inspector.html`](./branches/07_viability_kernel_and_dream_forge/dream_forge_inspector.html)

</details>

---

## Chapter 4: Memory Without Calculation

In `v1`, every time the organism considered a move, it wiped the pond completely flat and pulsed 6 times from scratch — like having **total amnesia between turns**.

In **`branch 06` (`NoTree-v2`, 700 numbers)**, we gave the organism **zero search tree**, and instead added three purely present-tense senses:
1. **Tissue Memory:** carry the calm settled shape from the *previous* turn into the *next* turn, and penalize moves that abruptly **tear** it.
2. **Reflective Walls:** let the outer edges of the board and locked pawn walls bounce pressure back inward instead of soaking it up silently.
3. **Fast vs. Slow Channels:** let each of the 8 internal channels pick its own fading speed — so some can stay crisp like wires while others smooth out like water.

Without a single instruction telling it which channel should be fast or slow, it spontaneously split them nearly **5× apart** — turning one channel into a steady long-memory **wire** for its own pressure and another into a fast **sink** for enemy pressure. Against a random player, its strict 0-tree score jumped from `62–38–0` (`v1`) to **`98–2–0` (`99%`!)**.

And then we ran the **"Shadow of a Blunder"** test across **150 real tactical collapses** (including 17 famous classic chess masterpieces) compared against 150 calm moments:
- **Did the field see trouble coming before the trap snapped?** **Yes — strongly.** Its overall stress score (`trauma`) rose **5 full half-moves early** (`T-5` all the way to `T`), and its **tissue-tear** signal spiked sharply on the victim's own last moves.
- **Did the board wobble noisier before collapse?** **Actually the opposite!** That was our favorite surprise: collapsing positions settled *faster and more rigidly* — like getting squeezed into a tight corner where nothing can wiggle anymore — rather than shaking noisily.
- **Did wall back-pressure alone predict blunders?** **No** — honestly, it came out flat/statistically invisible.

<details>
<summary>Optional Math &amp; Code Box — Cross-Turn Continuity &amp; Blunder-Shadow Stats</summary>

- **Warm-Start Tissue Carry:** $\mathbf{v}^{(0)}_t = (1-\beta_{\text{mem}})\,\text{Seed}(B_t) + \beta_{\text{mem}}\,\Pi_{\mathbb{Z}_2}(\mathbf{v}^*_{t-1})$ with evolved `beta_mem = 0.0877`, `w_tear = 0.5907`, `w_csd = 1.4220`.
- **Spontaneous Dual-Regime Leaks:** `leak[0..7] = [0.2927, 0.1808, 0.0859, 0.4194, 0.2927, 0.3042, 0.2456, 0.3431]` (`4.88×` ratio between `ch2` own-pressure wire and `ch3` enemy-pressure sink).
- **150 Collapse vs. 150 Calm Control Lead Times (Cohen's $d$):**
  - `trauma`: `T-5: +0.59`, `T-4: +0.73`, `T-3: +0.53`, `T-2: +0.61`, `T-1: +0.49`, `T: +0.63`
  - `tissue_tear`: `T-1: +0.58` ($z = +5.02$, alternating victim-move parity spike)
  - `rho_csd` (sign reversal): `T-5: -0.44`, `T-4: -0.63`, `T-2: -0.63`, `T-1: -0.62`
  - `wall_backpressure`: honest null (`|z| ≤ 1.55`)
- **Honest Ablation Note:** In 32-ply evolution games `Q` landed lower (`0.754` vs `v1`'s `1.096`), so `NoTree-v2` lost head-to-head to 140-gen `v1-1Ply` (`8–66–26`). Next clean experiment: longer games / fixed `Q` scaling + `NoTree-v2` memory.
- **Files:** [`branches/06_temporal_continuity_and_wall_backpressure/`](./branches/06_temporal_continuity_and_wall_backpressure/README.md) · [`temporal_continuity_lab.html`](./branches/06_temporal_continuity_and_wall_backpressure/temporal_continuity_lab.html)

</details>

---

## Chapter 5: Keeping Ourselves Honest (No-Tree vs. Calculators)

Here is the honest truth about where our tiny **no-tree** chess organisms stand against real calculators right now.

When we put our 684-byte strict no-tree `v1` champion into a calibrated gauntlet (`branch 07`) against a plain classical calculator that *does* use a hand-written piece-value sheet (`P=1, N=3, R=5, Q=9`) and tree search (`[OUTSIDE CORE FOCUS — AUXILIARY TREE YARDSTICK]`):
- **Random moves:** `0` Elo (baseline)
- **Our strict 0-tree 684-byte organism (no cheat sheet, no search):** **`+221` Elo**
- **Classical calculator looking 1 move ahead:** **`+489` Elo**
- **Classical calculator looking 2 moves ahead:** **`+685` Elo**
- **Classical calculator looking 3 moves ahead:** **`+798` Elo**

That is why staying strictly honest matters so much.
- A **blurred 6-tick pond** still misses razor-thin discrete traps where one tiny square flips checkmate — especially right at `684 bytes`.
- Adding a short tree search *immediately* boosts accuracy — in **`branch 04`**, extending only high-tension lines from 2 to 4 moves jumped our 24-puzzle tactical score from `66.7%` to **`83.3%`** while cutting **82% of brute-force work**. That proves our field geometry is a fantastic tension radar, **yet that hybrid is intentionally labeled outside our core focus** because the real big-idea prize is pushing **no-tree** sharpness directly.

<details>
<summary>Optional Math &amp; Code Box — Anchored Bradley-Terry &amp; Out-of-Core Tree Yardsticks</summary>

- All engines below labeled `[AUX-TREE]` sit **outside the core no-tree focus**:
  - `Random-Legal`: `0.0` (baseline)
  - `v1-Champion-NoTree-1Ply` (**CORE, 684 B, 0-search**): **`221.4`** (`44–36–0` vs Random)
  - `v1-Champion-2Ply [AUX-TREE]`: `285.5` (`+75.0` vs 1-ply)
  - `MicroAB-D1 [AUX-TREE]`: `489.1` (`2–29–49` vs `v1-1Ply`)
  - `MicroAB-D2 [AUX-TREE]`: `685.3`
  - `MicroAB-D3 [AUX-TREE]`: `797.5`
- In [`branches/04_hodge_laplacian_and_pn_hybrid_lab/`](./branches/04_hodge_laplacian_and_pn_hybrid_lab/README.md) (`[AUXILIARY HYBRID — OUTSIDE CORE FOCUS]`): `Curl-Triggered Hybrid (2→4)` hits `20/24 (83.3%, 158.7 nodes)` vs `2-Ply` `16/24 (66.7%)` and `Full-3Ply` `22/24 (91.7%, 883.3 nodes)` — saving **82.03%** of nodes.

</details>

---

## Chapter 6: Proving It Isn't a Chess Trick — Hex, Go, and a Blind Drone

If an idea only works on chess, it might just be a clever chess quirk. So we dropped the **exact same calm-and-viable no-tree rule** into **three completely different worlds**:

### 1. Hex (`branch 05` — Pure Connection, Zero Captures)
On a $7\times 7$ diamond board where you just try to connect Top to Bottom, a **509-byte** zero-assumption organism beat random players **86%** of the time (2-ply) and beat a local neighbor-counting baseline even with zero lookahead.

### 2. Go (`branch 09` — Group Capture & "Two-Eye Immortality")
In $7\times 7$ Go, there are no moving pieces — instead, groups get surrounded and vanish unless they carve out **two separate empty holes ("two eyes")**, making them immortal forever. We never told our **509-byte strict no-tree Go organism** what an "eye" was. Yet across 120 carefully matched shapes (exact same number of stones, exact same number of open edges!), it cleanly ranked:
> **Two-Eye Immortal (`-0.231`) safer than One-Eye Vulnerable (`-0.219`) safer than Eyeless (`-0.203`)**
at **every single checkpoint from Generation 10 to Generation 80** — and crushed its untrained self **`200–0`**.

**And look at the eerie universal number across all three board games:**
Without talking to each other, **Chess, Hex, and Go all independently evolved the exact same settling/fade constant (`leak`)**:
- **Chess:** **`0.263`**
- **Hex:** **`0.274`**
- **Go:** **`0.243`**

### 3. A Blind Drone in a `28 m/s` Windstorm (`branch 08` — `downhill_water`)
Board games are fun, but what happens in **continuous physical reality**?

We sealed a virtual `1.8 kg` drone inside an unforgiving concrete city canyon with **zero GPS**, **`28 m/s` swirling corner gusts**, a **deadly wall-suction cliff** within `18 cm` of concrete, **motor lag (`14 ms`)**, a **downwash lift-collapse trap (`VRS`)**, a **battery brownout cliff (`> 95 A` reboots mid-air)**, and a blindfolded laser scanner that sees only `12 m` forward with a `9 ms` delay.

The goal wasn't to hug a pre-drawn line — we called the game **Blind Downhill Percolation**:
1. Pull gently toward a compass beacon 2 km away (sliding sideways or backwards around obstacles is totally allowed — flow like water!).
2. Always preserve at least one safe exit inside the 12 m light cone.
3. Battery ticks down — hovering safely forever loses.

Our **strict no-tree polar homeostat** (`312` numbers wrapped in a `16×8` ring around the drone, zero rollout planning!) beat **every classical baseline** across **200 unseen adversarial canyons**:
- **Our No-Tree Polar Homeostat (CORE):** **`62.5%` escaped** (`70.0%` U-shaped dead-end traps, `75.7%` wind-shear alleys, **`0%` brownouts, `0%` VRS crashes**)
- **`Rollout-MPPI-16` (`[Out-of-Core Rollout Yardstick]`):** `34.5%` escaped (**`0.0%` U-traps!**)
- **Classical Spline-PID line-follower:** `18.0%` escaped (**`0.0%` U-traps**, `82%` battery stall)
- **Classical Potential Field (`APF`):** `13.0%` escaped (`5.7%` U-traps, `67%` battery stall)

And it fits with huge breathing room inside **one-third** of a tiny bare-metal microcontroller (**STM32H743**, zero GPU): **6.5 KB RAM** (limit 42 KB), **9.3 KB code + brain** (limit 21 KB), and **`344 µs` per tick** (limit `660 µs`).

<details>
<summary>Optional Math &amp; Code Box — Cross-Topology Constants &amp; STM32H743 Proof</summary>

| Domain | Params | Tree Policy | Leak $\lambda$ | Contraction $\rho$ | Headline Verified Result |
|---|---:|---|---:|---:|---|
| Chess `v1` | `684` | CORE: 0-Search / 2p aux | **`0.2633`** | `0.1627` | `P<N<B<R<Q`, `42.2%` moves in OTB Masters |
| Hex `7×7` | `509` | CORE: 0-Search / 2p aux | **`0.2735`** | `0.2698` | `79.5%` 1p / `86.0%` 2p vs Random |
| Go `7×7` | `509` | CORE: 0-Search | **`0.2426`** | `0.3375` | `200–0` vs Gen-0; monotonic `2-eye < 1-eye < 0-eye` |
| Drone `500 Hz` | `312` | CORE: 0-Search Polar Ring | continuous | `< 1` | **`62.5%` escaped** (`70%` U-traps) vs `34.5%` MPPI |

- STM32H743 `1/3` worst-case proof (`g++ -Os -fno-exceptions -fno-rtti -c` + `size`): `6,484 / 42,000 B` RAM (`15.4%`), `8,081 B` code + `1,248 B` weights = `9,329 / 21,000 B` ITCM (`44.4%`), `~165,000 / 316,000` cycles = `343.8 / 660 µs` (`52.2%`).
- Note: On `Go 7×7`, strict 0-tree trailed the hand-coded capture/atari heuristic (`24.5%`) and `Go-2Ply [AUX-TREE]` (`+346.1` Elo) — confirming the exact capture-sharpness pattern (`Chess +85 → Hex +127 → Go +346`).

</details>

---

## Chapter 7: Where to Play, Listen, and Explore

Every lab below is a single self-contained HTML file — zero install, zero build step, opens offline in any modern browser:

- **Launch the Flagship Native Eidola Workstation (all 8 variants, 1–4/overlap/superpose windows, live Stockfish 16, APIs, Notepad & SVG/PNG export):** [`app/invariant_eidola_workstation.html`](./app/invariant_eidola_workstation.html)
- **Watch a drone flow around wind shear & draw new walls:** [`branches/08_downhill_water_wind_shear_control/urban_canyon_wind_tunnel.html`](./branches/08_downhill_water_wind_shear_control/urban_canyon_wind_tunnel.html)
- **Play strict no-tree chess with memory trails & blunder shadows:** [`branches/06_temporal_continuity_and_wall_backpressure/temporal_continuity_lab.html`](./branches/06_temporal_continuity_and_wall_backpressure/temporal_continuity_lab.html)
- **Spot exact "fake ledges" in `K+P vs K`:** [`branches/07_viability_kernel_and_dream_forge/dream_forge_inspector.html`](./branches/07_viability_kernel_and_dream_forge/dream_forge_inspector.html)
- **Play strict no-tree $7\times 7$ Go & test Two-Eye shapes:** [`branches/09_go_topological_eye_immortality/go_eye_invariant_lab.html`](./branches/09_go_topological_eye_immortality/go_eye_invariant_lab.html)
- **Play $7\times 7$ Hex against the connection organism:** [`branches/05_cross_topology_hex_invariant_lab/hex_invariant_lab.html`](./branches/05_cross_topology_hex_invariant_lab/hex_invariant_lab.html)
- **See where our zero-assumption engine matched Grandmasters:** [`branches/01_precedent_and_novelty_explorer/precedent_explorer_app.html`](./branches/01_precedent_and_novelty_explorer/precedent_explorer_app.html)
- **Hear tactical curl & share ~20-char `#q=` links:** [`branches/03_quotient_url_and_living_audio_lab/living_sonification_lab.html`](./branches/03_quotient_url_and_living_audio_lab/living_sonification_lab.html)
- **Plug it into CuteChess / En Croissant / Lichess:** [`branches/02_uci_and_lichess_bot_bridge/README.md`](./branches/02_uci_and_lichess_bot_bridge/README.md)
- **Inspect the `[Out-of-Core]` Hodge-Curl `2→4` ply microscope:** [`branches/04_hodge_laplacian_and_pn_hybrid_lab/hodge_tactical_inspector.html`](./branches/04_hodge_laplacian_and_pn_hybrid_lab/hodge_tactical_inspector.html)
- **Read the original unaltered starting doc & why we changed it:** [`versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md`](./versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md)
- **Dig into the formal math, open gaps & emergence debate:** [`exploring_related_math/README.md`](./exploring_related_math/README.md) · [`exploring_related_math/generalizations/README.md`](./exploring_related_math/generalizations/README.md)
- **Check the regime stamps & anti-smuggling ledger:** [`REGIME_AND_PROVENANCE_LEDGER.md`](./REGIME_AND_PROVENANCE_LEDGER.md)
- **Drop live `0-Tree` chess & quotient codec chips into Eidola (plus Hermione `0-Tree` memory):** [`branches/10_eidola_bridge_and_bazaar_chips/README.md`](./branches/10_eidola_bridge_and_bazaar_chips/README.md)
- **Explore `3×3 → 8×8 → 20×20`, castling sanctuaries & `Z[i]` spiral lattices:** [`exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md`](./exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md)
