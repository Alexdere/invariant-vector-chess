# 01 — Generalizing Bounded Coherence Into Other Spaces

> **Core Focus — Strict No-Tree (`0-Search`) Models:** Everything in this document studies **present-tense, contractive field automata** that act without unrolling future search trees or trajectory rollouts. Whenever classical lookahead baselines (alpha-beta, `MPPI`, `MPC`, `MCTS`) appear for orientation, they are explicitly demarcated as **`[OUTSIDE CORE FOCUS — AUXILIARY YARDSTICK]`**.

*Readability note:* Every concept below begins in **plain intuitive English** and then supplies the crisp **formal mathematical specification**. Skip any equations and the argument still holds end to end.

---

## 1. The 5 Minimal Axioms of a Bounded Coherence Space

Why did the exact same tiny rule — *"keep a local wave-field calm, contractive, and viable inside firm walls"* — spontaneously discover chess piece values, Go two-eye immortality, Hex center-percolation, and drone U-trap escape?

Because none of those results depend on wood, stones, or rotors. They depend on **five structural properties of the problem container itself**. If a problem satisfies all five, a tiny equivariant no-tree field has a real mathematical chance to work. If even one is missing — as we prove with our diagnostic anti-example at the end — the paradigm breaks in a predictable, diagnosable way.

### Plain-English Summary of the Five Axioms

1. **Sealed Boundary Walls (No Invisible Cliffs):** Every valid situation lives inside a known container with hard outer edges and explicit failure drains (checkmate, zero liberties, concrete wall, line trip, margin call). Pressure that hits a dead end cannot vanish quietly into an unbounded void — it has to **reflect backward** into the space where the agent can feel it right now.
2. **An Irreversible Ratchet (A Built-In Progress Clock):** Pure safety is not enough. If nothing ever ticks forward irreversibly, the safest policy on earth is to hover in a tiny safe circle forever. The container needs a one-way ratchet — pawn pushes and captures, stone placement, battery amp-hours, routing nets remaining, or shrinking inventory-decay windows — that forbids endless stalling.
3. **An Exact Symmetry (So One Rule Covers Every Vantage Point):** The world looks structurally the same after a flip, rotation, or role swap (White vs Black in chess/Go/Hex; heading-relative polar coordinates on a drone). Folding the state into that canonical frame slashes parameter count and stops the agent from wasting capacity re-learning mirror copies of the same lesson.
4. **Causal Local Stencils (Matching the True Physics of Influence):** A local patch must gather information along the *actual* pathways where forces travel — not just a blind $3\times 3$ box. Chess needs blocker-attenuated sliding rays (for pins and X-rays); Hex needs 2-bridge virtual connections; Go needs diagonal corners (where eyes live); a drone needs a log-spaced polar ring around its tightest clearance cliff.
5. **A Contractive Settling Operator (Calm Convergence Within $K$ Ticks):** When you pulse the local field $K$ times (here $K = 4\text{–}6$), ripples must **shrink and settle** toward a unique equilibrium rather than oscillating chaotically or blowing up. That settling turns a tiny $K$-tick local computation into a coherent, repeatable "posture" reading — and yields free diagnostic signals (settling rate $\rho$, trauma, curl) on the exact same pass.

### Formal Definition

A **Bounded Coherence Space** is a 6-tuple
$$\mathfrak{B} = \bigl(\, X,\; \mathcal{B}_{\text{walls}},\; \pi : X \to \mathcal{Q}_{\text{ratchet}},\; G_{\text{gauge}},\; \mathcal{E}_{\text{stencil}},\; \Phi_\theta \,\bigr)$$
satisfying the following five minimal axioms:

1. **Axiom A1 — Sealed Boundary & Viability Container ($\mathcal{B}_{\text{walls}}$):**
   $X$ is a finite or compact metric state space partitioned into viable interior states $X_{\text{safe}}$, absorbing failure/exit boundaries $\partial_{\text{fail}} X \subseteq \mathcal{B}_{\text{walls}}$, and target/goal boundaries $\partial_{\text{goal}} X \subseteq \mathcal{B}_{\text{walls}}$, equipped with legal transitions $\mathcal{A}(x)$ such that the **Aubin viability kernel** $C_\infty \subseteq X_{\text{safe}}$ is non-empty and well-defined (no unmodeled side-door exits escaping $X$).
   - *Hard requirement:* Terminal failure drains and geometric boundaries must be observable directly in the sensor/state encoding of $\partial X$, so local pressure gradients can reflect off dead ends rather than terminating at an open sink.

2. **Axiom A2 — Irreversible Quotient Ratchet ($\pi : X \to \mathcal{Q}_{\text{ratchet}}$):**
   There exists a non-trivial monotone functional $\pi : X \to (\mathcal{Q}_{\text{ratchet}}, \preceq)$ onto a partially ordered (ideally finite/compact DAG) quotient space such that every legal step $x \to x'$ satisfies $\pi(x) \preceq \pi(x')$, with either:
   - strict finite-horizon termination (e.g., Hex 49-ply fill, drone battery `620 A·s` / `26.0 s`), or
   - a strictly decreasing Lyapunov/progress bias penalizing prolonged residence inside a single reversible equivalence class $\pi^{-1}(q)$ (preventing the `K+R vs K` zero-conversion orbit documented in [`branch 07`](../../branches/07_viability_kernel_and_dream_forge/README.md)).

3. **Axiom A3 — Gauge Equivariance Group ($G_{\text{gauge}}$):**
   A finite or Lie symmetry group $G_{\text{gauge}}$ acts faithfully on $(X, \mathcal{A})$ preserving $\mathcal{B}_{\text{walls}}$ and the dynamics up to sign/role involution, together with a canonicalization map $\mathcal{C} : X \to \tilde{X}$ (or equivariant representation $\rho_g$) such that the scalar trauma functional satisfies exact invariance:
   $$E_\theta(g \cdot x) = E_\theta(x) \qquad \forall\, g \in G_{\text{gauge}}.$$

4. **Axiom A4 — Causal Interaction Stencil / Sheaf ($\mathcal{E}_{\text{stencil}}$):**
   At every cell/node $u$ of the discretized domain $\Lambda(x)$, a sparse gather operator $\mathcal{P}_x$ collects neighbor stalks along a small set of interaction edges $\mathcal{E}_{\text{stencil}}(x)$ capturing the **1-step physical/rule transport topology** of the domain (including long-range ballistic conduits where forces jump non-locally, such as sliding rays, power transmission lines, or virtual 2-bridges), keeping the discrete operator sparse enough for real-time relaxation.

5. **Axiom A5 — Contractive Local Fixed-Point Operator ($\Phi_\theta$):**
   On the stalk bundle $\mathcal{F} = \bigoplus_{u \in \Lambda} \mathbb{R}^C$, the weight-shared synchronous tick map
   $$\Phi_\theta(v \mid x) = (1 - \lambda) \odot v + \lambda \odot \sigma\!\bigl(f_\theta(\mathcal{P}_x(v))\bigr), \qquad \lambda \in (0, 1]^C$$
   is empirically contractive over a finite $K$-tick horizon on a compact domain $\mathcal{K} \subset \mathcal{F}$:
   $$\rho(\theta, x) = \frac{\|v^{(K)} - v^{(K-1)}\|_2}{\|v^{(1)} - v^{(0)}\|_2 + \varepsilon} < 1,$$
   inducing a unique (or warm-start-tracked) equilibrium $v^*(x)$ and a strict no-tree policy:
   $$a^* = \arg\min_{a \in \mathcal{A}(x)} E_\theta\bigl(v^*(\text{step}(x, a))\bigr).$$

> **Diagnostic Sanity Rule:** Notice what happens if Axiom A1 holds *without* Axiom A2: you get eternal safe circling (`branch 07` `K+R vs K`: `100.0%` safe, `0.0%` mate). If Axiom A2 holds *without* Axiom A1: you get fast, confident marching straight off unmodeled cliffs. You need **both** sealed walls *and* a ratchet.

---

## 2. Already-Tested Instantiations (Verified Baseline Matrix)

Before projecting into new territories, here are the **four already-built, empirically verified** instances of $\mathfrak{B}$ in this repository:

| Instantiation | Params / State | Walls $\mathcal{B}_{\text{walls}}$ | Ratchet $\mathcal{Q}_{\text{ratchet}}$ | Symmetry $G_{\text{gauge}}$ | Causal Stencil $\mathcal{E}_{\text{stencil}}$ | Leak $\lambda$ / $\rho$ | Headline Verified Result (Strict 0-Tree Core) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Chess `8×8`** (`v1` / `NoTree-v2` / `b07`) | `684 B` (`v1`), `700 B` (`v2`), `191–2,675 B` (`b07`) | $8\times 8$ rim, piece legality, checkmate/stalemate drains (`C∞` exact on `K+P`/`K+R`) | $(32 - N_{\text{pieces}},\, \Phi_{\text{pawn}},\, 4 - |c|)$ + 50-move / 3-fold clocks | $\mathbb{Z}_2$ color-swap + rank flip (`err = 0.000e+0`) | Self, $3\times 3$ Moore, blocker-attenuated 8-ray ($\beta \ge 2$ cutoff), Knight + forward Pawn cone | `leak = 0.2633`, `ρ = 0.1627` (`v1`); `ch2=0.0859 / ch3=0.4194` (`v2`) | `P<N<B<R<Q`, `42.2%` moves in OTB Masters; `v2` `98–2–0` vs Random, `T-5` trauma `d=+0.591`; `b07` `K+P` fake ledges `-17.6%..-44.6%`; `v1` `+221.4` BT Elo vs `Random=0` |
| **Hex `7×7`** (`branch 05`) | `509 B` (`680` B64) | $7\times 7$ diamond perimeter + Top/Bottom & Left/Right Dirichlet poles | Strictly monotone 49-ply board fill (zero captures) | $\mathbb{Z}_2$ color-swap + transpose (`err = 0.000e+0`) | Self, 6-hex neighbor mean, 6 two-bridge virtual connectors, Top→Bottom gradient | `leak = 0.2735`, `ρ = 0.2698` | `79.5%` (`+235.4` Elo) vs Random, `54.5%` (`+31.4` Elo) vs `Local-Degree`, center/edge norm `0.255 → 0.662` |
| **Go `7×7`** (`branch 09`) | `509 B` (`680` B64) | $7\times 7$ edges, suicide ban, zero-liberty capture drain, positional superko | Superko + finite area endgame (`komi = 5.5`) + raw liberty cone | $\mathbb{Z}_2$ (`0.000e+0`) $\times$ $D_4$ (`2.98e-8` ULP) | Self, 4 orthogonal neighbors, 4 diagonal corners (eye geometry), shear `O - S` | `leak = 0.2426`, `ρ = 0.3375` | `200–0` vs Gen-0, `189–11` (`94.5%`) vs Random; monotonic `2-eye < 1-eye < 0-eye` Gen 10–80 (`-0.231 < -0.219 < -0.203`); `24.5%` vs hand-coded `Local-Contact` |
| **Drone `downhill_water`** (`branch 08`) | `312` floats (`1,248 B`), `16×8×6` ring (`3,072 B`) | Concrete AABBs, `0.18 m` wall-suction cliff, `12 m` `240°` LiDAR cone, `> 95 A` brownout & VRS cliffs | `620 A·s` battery amp-hour clock (`26.0 s`) + `2 km` tilted bearing gravity | $SO(2)$ ego-centric heading frame + left/right reflection symmetry | Log-spaced polar radial bins `[0.18..12.0 m]`, angular neighbor ring, persistent rear `120°` memory | `4` ticks / `500 Hz`, `fast_tanh_c`, `ρ < 1` | **`62.5%` escaped (`70.0%` U-traps, `75.7%` shear)**, `0%` brownout/VRS vs `34.5%` `MPPI [AUX]`; STM32H743 `343.8/660 µs`, `6.5/42 KB` RAM |

*Auxiliary yardsticks intentionally kept outside core no-tree focus:* `v1-2Ply`, `branch 04` curl-triggered `2→4` ply (`83.3%`, `-82.03%` nodes), `branch 07` `MicroAB-D1/D2/D3` (`489–798` Elo), `branch 08` `Rollout-MPPI-16` (`34.5%`, `0%` U-traps), `branch 09` `Go-2Ply` (`+346.1` Elo over `1-ply`).

---

## 3. Six New Target Spaces (Concrete Blueprints)

Each blueprint below maps the five axioms explicitly and identifies **what a "fake ledge" actually is**, the **smallest honest weekend prototype**, and the **single hardest failure mode** most likely to break the approach.

---

### Target Space 1 — Underactuated Robotics & Underwater/Aerial Shear Navigation
*(Legged capture-point viability, tethered ROV current traps, fixed-wing stall envelopes)*

**Plain-English intuition:** Walking robots and underwater ROVs are just heavier, slower relatives of `downhill_water`. A bipedal robot stays upright not by planning 500 future footfalls, but by keeping its **capture point** inside a shrinking polygon of safe landing spots while a gentle forward lean carries it across the room. An ROV slipping past a subsea pylon in a shear current has a **tether snag cliff** and a **thruster-saturation cliff** that look totally harmless two seconds before they pull it sideways into the steel.

- **Walls $\mathcal{B}_{\text{walls}}$:**
  - *Biped:* Ground friction cone ($\mu N$), joint torque/angle limits, zero-moment-point / Divergent Component of Motion (`DCM`) boundary, swing-foot clearance height, and obstacle AABBs.
  - *ROV:* Hull/concrete clearance + Bernoulli suction near seabed/pylons, tether length sphere $\|x - x_{\text{anchor}}\|_2 \le L_{\text{tether}}$, tether-snag wrapping constraint around obstacles, and thruster current/cavitation ceiling.
- **Irreversible Ratchet $\mathcal{Q}_{\text{ratchet}}$:**
  - *Biped:* Mission energy budget + step-cycle phase monotonicity (each touchdown commits a discrete support-polygon transition) + goal-bearing potential.
  - *ROV:* Battery/umbilical thermal budget + mission waypoint progress (plus cumulative tether winding number $\omega_{\text{wind}} \in \mathbb{Z}$ as a topological memory coordinate so winding *cannot* silently accumulate).
- **Symmetry $G_{\text{gauge}}$:**
  - Ego-centric body-frame heading $SO(2)$ (yaw invariance) + bilateral $\mathbb{Z}_2$ left-right mirror symmetry (flipping left/right stance foot and lateral slip/gust signs identically).
- **Causal Stencil $\mathcal{E}_{\text{stencil}}$:**
  - *Biped:* Phase-coupled `contact × polar-surroundings` stalk grid (`[self, adjacent support rays, extrapolated DCM ballistic ray, ground-slope gradient]`) so an unsteppable hole 1.5 m ahead pushes back onto the current torso posture.
  - *ROV:* `16 × 8 × C` ego-centric polar ring (mirroring `branch 08`) **plus a dedicated 1D tether-node chain** coupled at the stern cell so snag tension along a wrapped cable reflects straight back to the ROV thruster controller.
- **Fake Ledges:**
  - *Biped:* Stepping into a fast comfortable stride directly onto a narrowing bridge or slick patch where the *next* footfall lies outside the reachable friction cone (looks balanced on tick $t$, guaranteed tip-over at $t+2$).
  - *ROV:* Taking the shortest leeward gap behind a reef/pylon where the dead-water eddy looks calm right now, only to exceed tether radius or enter a counter-current recirculation cell with zero reverse thrust margin.
- **First Tiny Prototype:**
  - A 2D **spring-loaded inverted pendulum (`SLIP`) hopper** crossing randomly placed stepping-stone islands separated by unsteppable chasms, with a `12-bin` forward polar sensor ring + `~300`-parameter contractive homeostat running at `500 Hz`. Compare strictly against `APF` and a short-horizon `[AUX] MPPI` baseline on held-out dead-end stepping-stone forks.
- **Hardest Failure Mode:**
  - **Underactuated phase delay / non-minimum-phase reversal:** Unlike an omnidirectional quadrotor, a fixed-wing aircraft or tall biped sometimes has to briefly lean *toward* the cliff (counter-steering) before banking away. If the `K`-tick field penalizes instantaneous wall proximity monotonically without encoding momentum-adjusted stopping distance, it will freeze or over-correct into stall/tip-over.

---

### Target Space 2 — Power-Grid Cascading Failure & Kirchhoff Flow Control
*(Thermal line-trip ratchets, Braess's paradox fake ledges, Hodge harmonic loop flows)*

**Plain-English intuition:** An electrical grid is literally a physical graph carrying voltage potentials and circulating loop currents — almost verbatim the discrete Hodge-Helmholtz math we already verified on chess! When one overloaded line gets too hot and **snaps open**, its load dumps instantaneously onto its neighbors, setting off domino blackouts. A tiny no-tree cellular field sitting right on the bus/line graph could keep **thermal back-pressure** circulating continuously across the grid, damping loop tension *before* the first relay trips — in microseconds, far faster than solving a global optimization tree.

- **Walls $\mathcal{B}_{\text{walls}}$:**
  - Nodal voltage band limits $V_i \in [V_{\min}, V_{\max}]$, bus frequency band $f \in [f_{\min}, f_{\max}]$, generator ramp/reactive-power caps, and thermal line-current limits $|I_e| \le I_e^{\max}$ (`N-1` secure operating boundary).
- **Irreversible Ratchet $\mathcal{Q}_{\text{ratchet}}$:**
  - **Breaker-trip cascade ratchet:** Once an overheated line trips, automatic reclosing takes seconds-to-minutes (practically irreversible on sub-second transient timescales): $\pi(x) = |E_{\text{energized}}|$ decreases monotonically during a fault, paired with a cumulative $I^2 t$ thermal-damage integrator on every line and under-frequency load-shedding stages.
  - *Progress term:* Must still serve customer load $P_{\text{demand}}$ (shedding all load to hit `0 A` everywhere is the grid analogue of hovering forever inside `K+R vs K`!).
- **Symmetry $G_{\text{gauge}}$:**
  - **Gauge invariance of phase angles:** $\theta_i \mapsto \theta_i + c$ (identical to the zero-mean Laplacian gauge in `spectral_hodge_chess.py`!) and **graph permutation equivariance** (weight-shared message passing over arbitrary bus topologies — no fixed $8\times 8$ coordinate indices!).
  - Polarity inversion $\mathbb{Z}_2$ on net-flow sign if line limits are symmetric.
- **Causal Stencil $\mathcal{E}_{\text{stencil}}$:**
  - Incidence graph of buses $V$, lines $E$, and fundamental cycles/2-cells $T$ carrying **DC-power-flow / Kirchhoff susceptance weights** $b_e$:
    - *Node stalk:* voltage angle error, net injection, spinning reserve margin, thermal stress.
    - *Edge stalk:* signed flow $F_e$, thermal headroom $I_e^{\max} - |F_e|$, accumulated $I^2 t$ heat, and **Hodge curl/harmonic residual** (`F = B₁ᵀφ ⊕ B₂Ψ ⊕ h` — isolating trapped **loop flows** that scalar nodal pricing cannot see!).
- **Fake Ledges:**
  - **Braess's paradox & latent `N-1` overload:** Switching a redundant tie-line *in* or redispatching a generator can *lower* average congestion across the grid right now while pushing one hidden parallel bottleneck from `96%` to `101%` thermal capacity — triggering a catastrophic islanding cascade 200 ms later.
- **First Tiny Prototype:**
  - **IEEE 14-bus or 30-bus DC-flow simulator** with thermal $I^2 t$ line-trip latches, random single-line faults, and a `< 500`-parameter edge-and-node equivariant contractive field adjusting generator redispatch + FACTS phase-shifters (strictly 0-tree, zero full-grid LP solver at runtime). Measure fraction of served load surviving `N-1` and `N-2` faults vs droop control and local greedy shedding.
- **Hardest Failure Mode:**
  - **Non-local instantaneous redistribution (speed-of-light Kirchhoff jump):** When a line trips on one side of a continental grid, power redistributes across **the entire connected component immediately** — not at 1 hop per tick. With only `K = 6` local hops, a cellular automaton misses distant parallel-path overloads unless `K` scales with graph diameter (or adds a fast algebraic/susceptance-weighted multi-hop ray stencil, analogous to chess sliding rays).

---

### Target Space 3 — VLSI Chip / PCB Congestion Percolation & Routing
*(Bounded silicon die, netlist completion ratchet, pre-rip-up congestion back-pressure)*

**Plain-English intuition:** Routing wires on a microchip is almost identical to playing **two-thousand games of Hex simultaneously** on a multi-layer grid. Every wire wants to connect its pins inside a hard rectangular silicon box with limited tracks per tile. Classical routers lay wires one by one, accidentally walling off a later wire behind a copper traffic jam, and then spend hours ripping wires back up and retrying. A contractive cellular field lets **copper congestion push back gently *before* tracks fill completely**, guiding nets to flow around dense choke points like downhill water.

- **Walls $\mathcal{B}_{\text{walls}}$:**
  - Hard die perimeter, macro blockages (SRAM/PLL keep-out zones), per-layer track capacity $c_{u,l}^{\max}$, via-stack limits, and DRC minimum-spacing / electromigration ceilings. Every tile has a non-negative residual track headroom $h_e = c_e^{\max} - u_e \ge 0$.
- **Irreversible Ratchet $\mathcal{Q}_{\text{ratchet}}$:**
  - Netlist completion count (`unrouted nets` strictly shrinks as pins lock into routes), coupled with wirelength/timing slack clock (cannot detour indefinitely just to keep routes sparse). Note: like Hex, incremental routing is naturally monotone unless an explicit rip-up budget resets it.
- **Symmetry $G_{\text{gauge}}$:**
  - $D_4$ planar symmetry (on isotropic PCB layers) or $\mathbb{Z}_2 \times \mathbb{Z}_2$ horizontal/vertical reflection (on Manhattan H/V-preferred silicon metal layers), **plus net-label permutation equivariance** (every net obeys the same local congestion law).
- **Causal Stencil $\mathcal{E}_{\text{stencil}}$:**
  - **3D Manhattan lattice** `(x, y, layer)`: preferred-direction ray gather along each metal layer (horizontal on `M1/M3`, vertical on `M2/M4`, just like chess rook rays!), vertical via coupling (`layer ± 1`), plus a **net-specific bounding-box gradient** pointing from source pin to sink pin.
- **Fake Ledges:**
  - **Greedy short-path blockage ("cutting off the last corridor"):** Routing a short, locally clean net right across the mouth of a narrow channel between two SRAM macros — immediately dropping that channel's residual capacity below the number of unrouted nets that *must* pass through it later (an exact analogue of a Hex/K+P fake ledge!).
- **First Tiny Prototype:**
  - A **`16 × 16 × 2` toy Manhattan global router** with 20–30 random 2-pin nets and 2–3 internal macro blockages. Compare sequential greedy Dijkstra (with zero back-pressure) vs a `~500`-parameter contractive congestion-backpressure field guiding next-net expansion step-by-step (strict 0-tree, single pass — no multi-pass negotiated rip-up loop). Track overflow violations and total wirelength.
- **Hardest Failure Mode:**
  - **High-dimensional cross-net identity collision:** In Hex there are only 2 colors. On a chip there are $10^5$ distinct nets sharing one grid. If the stalk compresses all nets into a single anonymous congestion scalar, it cannot tell *which* remaining nets are trapped behind a given choke point — causing it to protect an uncrowded corner while starving a critical bus. You need per-net **anonymous demand-flux projection** (how many unrouted net bounding boxes straddle each cut edge) without exploding channel count $C$.

---

### Target Space 4 — Multi-Agent Warehouse / Traffic Aisle Deadlock Avoidance
*(Decentralized U-trap avoidance with zero central tree planner)*

**Plain-English intuition:** Dozens of delivery robots zipping through narrow warehouse aisles regularly tie themselves into **head-on knots** or back into dead-end bays — the exact multi-body version of `downhill_water`'s U-traps! Centralized planners (`CBS`, `PIBT` + lookahead) compute giant conflict trees that lag or shatter whenever a pallet falls or a robot slows down. A tiny **decentralized polar/aisle homeostat** on each robot, exchanging only 6-float local pressure messages over short-range radio/IR with immediate neighbors, can push pressure backward out of crowded aisles so traffic flows like fluid around jams.

- **Walls $\mathcal{B}_{\text{walls}}$:**
  - Shelving rack AABBs, robot collision footprints + braking stopping distance, one-way chute boundaries, and dead-end loading bays (zero-exit cul-de-sacs).
- **Irreversible Ratchet $\mathcal{Q}_{\text{ratchet}}$:**
  - Delivery SLA / task timer + onboard battery amp-hour clock (stopping forever in a passing bay loses, exactly like `downhill_water`!). Plus task-completion count monotonic per mission wave.
- **Symmetry $G_{\text{gauge}}$:**
  - Agent-index permutation invariance (every robot runs the **exact same** 300–500-parameter local genome) $\times$ discrete lattice symmetry $D_4$ (or continuous ego-centric $SO(2)$ for open-floor robots) — *with* an explicit tiny $\mathbb{Z}_2$-breaking **chirality bias** (e.g., right-hand passing preference) so symmetric head-on stalemates break cleanly instead of oscillating!
- **Causal Stencil $\mathcal{E}_{\text{stencil}}$:**
  - Aisle-graph neighbor gather (`N/S/E/W` + line-of-sight corridor ray up to `L` tiles, like chess rook rays so an oncoming robot 8 tiles down a 1-wide aisle pushes pressure immediately) + local V2V broadcast of each neighbor's 6-channel stress/flow stalk.
- **Fake Ledges:**
  - **The 1-wide aisle commitment trap:** Entering an empty 1-lane aisle that looks completely clear locally while another robot approaches from the far end with zero passing bays in between — once both commit, neither can reverse if a third robot enters behind them (classic mutual U-trap / circular gridlock!).
- **First Tiny Prototype:**
  - A **`12 × 12` warehouse grid** with 8–16 robots, narrow 1-wide aisles, and dead-end picking bays. Zero central conflict tree: each robot runs an identical `~400`-parameter `6-tick` contractive field exchanging its local tile vector with neighbors inside line-of-sight. Benchmark throughput, zero-collision rate, and deadlock rate against greedy A*, `ORCA`/APF, and a `[AUX]` centralized Conflict-Based Search yardstick.
- **Hardest Failure Mode:**
  - **Symmetric livelock / dancing-in-the-hallway deadlock:** Even with exact equivariance, two identical robots meeting head-on with zero memory or chirality can perform perfectly symmetric left-right mirror dodges forever. `branch 08`'s persistent `H_lat` hysteresis channel (plus a weak deterministic passing-side bias) is essential — and in **4-way cyclic intersections**, purely symmetric local pressure can lock into an unbreakable 4-robot pinwheel unless Hodge **curl/priority** forces one direction to yield.

---

### Target Space 5 — Limit-Order-Book Liquidity & Margin-Cliff Risk Basins
*(Liquidation walls, inventory-decay clocks, toxic-flow curl)*

**Plain-English intuition:** An automated market-maker or risk engine lives inside a constantly shifting corridor of price, inventory, and collateral. When you hold too much inventory near a sharp **liquidation wall** (where a single price twitch wipes out margin), a standard spreadsheet model looks calm right up until liquidity vanishes and the position falls off a cliff. Viewing the order book + margin ledger as a bounded 2D pressure lattice lets **illiquidity and liquidation walls push back *before* the account hits the edge**.

- **Walls $\mathcal{B}_{\text{walls}}$:**
  - Hard account margin/liquidation boundary ($M(q, p) \le M_{\text{maint}}$), position/inventory hard caps ($|q| \le q_{\max}$), exchange price-band circuit breakers, and zero-depth order-book cliffs (where crossing a thin price level jumps straight into slippage).
- **Irreversible Ratchet $\mathcal{Q}_{\text{ratchet}}$:**
  - **Time-to-close / funding-settlement / expiry clock** (`t → T_close`, plus cumulative realized fees/slippage) — holding safe cash forever earns zero spread and loses to decay/funding costs, while chasing spread recklessly hits the margin cliff.
- **Symmetry $G_{\text{gauge}}$:**
  - **Exact $\mathbb{Z}_2$ buy/sell (long/short) gauge symmetry:** Negating inventory ($q \mapsto -q$), flipping order-book sides (`bid ↔ ask`), and negating price-return sign leaves the physics of liquidity risk identical (zero parameter duplication between long squeezes and short squeezes — unless modeling structural skew explicitly as a separate asymmetry channel).
- **Causal Stencil $\mathcal{E}_{\text{stencil}}$:**
  - **1D/2D price-offset × inventory-grid sheaf** centered at mid-price and current inventory:
    - `[self level, adjacent depth ticks, cumulative-impact ray stencil]` (a thin air-pocket 4 ticks away transmits crash risk inward like an X-ray!),
    - *plus* a signed **order-flow curl observable** measuring cancel/refill spoofing loops (high local swirl = toxic flow where quoted depth is illusory!).
- **Fake Ledges:**
  - **Liquidity mirage / adverse-selection pocket:** Stepping into a seemingly attractive tight bid-ask spread that rests on fragile, rapidly canceling resting orders just above a steep margin cliff (fills look "calm" at $t$, then depth evaporates at $t+1$ and inventory can only be dumped across a wide vacuum).
- **First Tiny Prototype:**
  - A **synthetic Avellaneda-Stoikov–style LOB simulator** with regime-switching depth vacuums, spoofing cancel loops, and hard liquidation cliffs. Train a tiny `~350`-parameter $\mathbb{Z}_2$-symmetric contractive field to output only `bid_skew / ask_skew / pull_flag` (0-tree, single-step reactive quote policy) and measure ruin probability vs Sharpe/inventory variance against classic Avellaneda-Stoikov and a static inventory-penalty rule.
- **Hardest Failure Mode:**
  - **Adversarial non-stationarity & *unsealed* jump exits:** Real markets are *partially* sealed at best! Overnight macro shocks, exchange outages, and flash-crash **price gaps** teleport straight *past* intermediate order-book levels without touching them — violating continuous wall back-pressure (Axiom A1). That means bounded-coherence fields are far better suited to **real-time micro-inventory / margin-buffer throttling** than predicting exogenous macro jumps.

---

### Target Space 6 — Type-Checked / Constraint-Sealed Symbolic Synthesis
*(Plus the Critical Diagnostic Anti-Example: Why Open-World Free-Form LLM Text Fails Bounded Coherence)*

**Plain-English intuition:** Putting "symbolic code/proof synthesis" right next to "free-form chatbot text" is the sharpest possible test of our framework. When you write a **formal proof in Lean/Coq** or a **strictly typed AST / SQL query / circuit netlist**, every legal rewrite is checked instantaneously by a compiler/kernel. The walls are real steel. When a chatbot writes **open-ended English prose**, there is no steel wall anywhere — a paragraph can sound smooth, confident, and "locally coherent" all the way off a hallucination cliff.

- **Walls $\mathcal{B}_{\text{walls}}$ (Type-Checked / Proof Synthesis):**
  - Exact grammar / AST validity, static type-checker / borrow-checker / SMT constraint invariants, closed goal-obligation stack (unproved subgoals = open boundary drains), and hard step/AST-size budget. Every illegal or ill-typed term bounces back immediately as an **exact structural wall**.
- **Irreversible Ratchet $\mathcal{Q}_{\text{ratchet}}$:**
  - Remaining unproven obligation depth / AST-hole count (shrinks monotonically toward `0` closed goals) paired with a hard derivation-step budget (cannot rewrite `x = x` in safe circles forever).
- **Symmetry $G_{\text{gauge}}$:**
  - **$\alpha$-equivalence** (renaming bound variables leaves structure identical), commutative/associative operand permutation invariance, and exact **isomorphism of identical subgoal contexts**.
- **Causal Stencil $\mathcal{E}_{\text{stencil}}$:**
  - **AST / proof-DAG message passing** over `(self node, parent, children, type-constraint/binding edges)` — binder-to-use edges act just like chess sliding rays, teleporting type mismatches instantaneously from a deep leaf back to the root signature!
- **Fake Ledges:**
  - **Uninhabitable intermediate subgoal:** Applying a valid, type-correct lemma (e.g., weakening an inequality or specializing a variable) that reduces the current syntactic mess right now — yet silently produces a false/unprovable subgoal (`0 = 1`) whose refutation only surfaces 4 tactics later.
- **First Tiny Prototype:**
  - A **tiny typed $\lambda$-calculus / propositional logic inhabitation arena** (or 15-rule algebraic simplifier to normal form) with hard AST depth $\le 10$ and an exact verifier oracle. Run a `< 600`-parameter equivariant DAG contractive field choosing the next single rewrite/tactic with **zero beam/tree search**, trained via `branch 07` Dream-Forge adversarial mining on "looks simpler now, dead-ends later" subgoals. Measure pass rate vs random legal rewrites and greedy AST-shrinking heuristics.
- **Hardest Failure Mode:**
  - **Undecidability & $\mathsf{PSPACE}$/exponential parity depth:** Unlike `K+P vs K`, general type-checked synthesis has **no finite local relaxation that detects arbitrary unprovability**. Two terms can differ by a single quantifier swap or hash/arithmetic constraint that looks completely smooth until the very last unification step — meaning a fixed-$K$ local field hits the exact hard ceiling formalized in [`04_is_there_true_emergence_and_why.md`](./04_is_there_true_emergence_and_why.md).

---

### Diagnostic Anti-Example: Why Open-World Free-Form LLM Text Generation Fails Bounded Coherence

This is the single most important boundary to draw cleanly — because pretending bounded coherence applies to *everything* would destroy the scientific credibility of the paradigm.

| Axiom | Bounded Coherence Space (e.g., Chess, Go, Drone, Type-Checked AST) | Open-World Free-Form LLM Text Generation | Failure Mechanism |
| :--- | :--- | :--- | :--- |
| **A1 — Sealed Walls $\mathcal{B}_{\text{walls}}$** | Crisp binary/physical wall: illegal move, suction cliff, `type error`, `margin <= 0`. Dead ends *reflect* back-pressure. | **Unsealed & fuzzy.** Next-token space is an open semantic manifold (`50k–200k` tokens). Almost every syntactically plausible continuation is "legal." | **Hallucination fake ledges emit zero back-pressure.** A fabricated citation, subtle logical flip, or confident falsehood feels *maximally smooth* locally — there is no wall to push backward! |
| **A2 — Irreversible Ratchet $\mathcal{Q}_{\text{ratchet}}$** | Objective external progress clock (`pieces/pawns`, `49 plies`, `620 A·s`, `open proof holes`). | Token position advances, but **semantic progress is undefined** (you can fluently stall, hedge, or loop forever inside plausible prose). | No objective Aubin kernel $C_\infty$ exists without an external ground-truth verifier (code compiler, math kernel, unit tests, human/tool feedback). |
| **A3 — Symmetry $G_{\text{gauge}}$** | Exact low-dimensional group ($\mathbb{Z}_2$, $D_4$, $SO(2)$, permutation). | No clean exact group symmetry over natural-language pragmatics, idioms, world facts, or cultural context. | Cannot fold the parameter space down to `300–700` shared weights; memorizing open-world facts demands huge parameter capacity (`10^9–10^{12}`). |
| **A4 — Causal Stencil $\mathcal{E}_{\text{stencil}}$** | Sparse fixed-physics graph (rays, Moore, polar ring, Kirchhoff edges). | Arbitrary long-range semantic coreference across millions of tokens (`O(N^2)` dynamic attention). | Fixed local stencils cannot fetch an arbitrary fact mentioned 12,000 tokens earlier without dynamic content-based attention. |
| **A5 — Contractive Settling $\Phi_\theta$** | Converges to a calm equilibrium $\rho < 1$ inside $K=4\text{–}6$ ticks. | Creative/open discourse deliberately *diverges* and branches across rich hypotheses; forced contraction yields bland, repetitive clichés. | Mode collapse / repetitive safe platitudes (the linguistic twin of hovering forever inside `K+R vs K`). |

**The sharp engineering corollary:** Do **not** try to replace an LLM with a 684-parameter cellular automaton. Instead, the *only* place bounded coherence connects naturally to LLMs is **at the sealed perimeter** — wrapping a generator inside a **hard verifier cage** (type-checker, Lean kernel, unit tests, formal schema, or physical simulator) where Axiom A1 and Axiom A2 are restored externally!
