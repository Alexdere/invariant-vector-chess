# Where We Are — Surface Map, Deep Anatomy & Empirical Scoreboard

> **Read this whenever you want to step back and see the whole board at once.**  
> Companion vault: **[`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md)** (`parked_and_pinned_ledger.json`) holds every pinned next step (`PIN-01..08`) and every parked scoped wall (`PARK-01..09`) — **nothing is ever deleted**, and no wall is assumed to hold outside the exact conditions where we hit it.

> **Core Focus Reminder:** The heart of this repository is **Strict No-Tree Intelligence (`[CORE · 0-TREE]`)** — tiny equivariant cellular fields (`312–700` parameters) that stay coherent and viable inside sealed walls **without branching future move trees**. Every multi-ply search, selective hybrid, classical alpha-beta, rollout baseline, and associative-memory augmentation carries an explicit Regime Stamp in [`REGIME_AND_PROVENANCE_LEDGER.md`](./REGIME_AND_PROVENANCE_LEDGER.md).

---

## Part I — Surface-Level Map (Explain It to Ourselves in 2 Minutes)

If you strip away all jargon and look at what we actually built from `v0` to `v3.0`, there are **five distinct layers** sitting cleanly in one verified monorepo:

| Layer | Where It Lives | Regime Stamp | What It Actually Is (Plain English) |
|---|---|---|---|
| **1. Origin & Bug Autopsy** | [`versions/v0_original_google_doc/`](./versions/v0_original_google_doc/README.md) | `ARCHIVE` | The verbatim Google Doc draft plus [`WHY_WE_CHANGED_IT.md`](./versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md), documenting the inverted pairwise loss (`train_nca_all4.py:236-239`), 5 LaTeX-mangled JS lines, 662/664 dead CPU weights, `MAX_BOARDS=2048` cap, and smuggled human priors (`VALS`, `centerBias`). |
| **2. Zero-Prior Core Organism** | [`versions/v1_invariant_vector_core/`](./versions/v1_invariant_vector_core/README.md) | `[CORE · 0-TREE]` *(+2p aux)* | The repaired **684-parameter** (`912` B64 chars, **`8,233 B`** `js13k` zip) $\mathbb{Z}_2$-equivariant cellular field. Starts flat (`g_0 = 0.825` for every piece), runs 6 contractive ticks, discovers `P < N < B < R < Q` with `0` tree plies. |
| **3. Ten Isolated Lab Branches** | [`branches/01..10/`](./branches/README.md) | Mixed (all stamped) | `01` Master precedent & 3,865 ECO · `02` C++20/Node UCI + Lichess Bot · `03` Lossless `#q=` URL codec + WebAudio · `04` Hodge-curl `2→4` hybrid · `05` $7\times 7$ Hex · `06` 700p `NoTree-v2` temporal/dual-leak + Blunder Shadow · `07` Aubin $C_\infty$ + Dream Forge + honest Elo · `08` 500 Hz STM32H743 drone (`downhill_water`) · `09` $7\times 7$ Go two-eye immortality · `10` Eidola `CVE/1` Bazaar chips + Hermione `0-Tree` structural introns. |
| **4. Math, Gaps & Emergence Proofs** | [`exploring_related_math/`](./exploring_related_math/README.md) | `[EXPLORATORY ALGEBRA]` | Formalized conjectures, Tug-of-War $\infty$-Laplacian PDE framing, 6 open laptop-scale gaps, 6 deterministic Python probes (`test_conjectures.py` Exp 1–3; `test_hidden_algebra_lattice.py` H1–H3), 10-brick literature audit, and 4-pillar emergence analysis. |
| **5. Native Eidola Flagship App** | [`app/invariant_eidola_workstation.html`](./app/invariant_eidola_workstation.html) | `[HOST / BRIDGE · EIDOLA INTEROP]` | Standalone offline **`188.6 KB`** Native Eidola Workstation (`v3.0`) + optional companion server ([`app/eidola_chess_server.mjs`](./app/eidola_chess_server.mjs)) connecting live **Stockfish 16 NNUE** + `/mcp`. Runs all **8 variants** side-by-side in **1–4 tiled / overlapping / superposed windows**, with live `t=0..12` thinking scrubbers, real play/arena, Hub menu, Law-8 Notepad, and SVG/PNG snapshot export. |

### The Two-Sentence Mental Picture
- A **normal chess engine** acts like a **hyper-fast calculator**: humans tell it piece values, and it unrolls millions of branching future boards.
- Our **core organism** acts like a **sealed shallow pond** (64 cells, 6 local pulses, firm walls): it does not unroll futures — it simply reads whether the present ripple tension looks calm, pinched, or torn.

---

## Part II — Deep Structural Anatomy: *"A Strange Thing in a Stranger Hat Inside Even More Strangeness"*

You asked candidly whether this whole stack has become **"a quite novel and strange thing in a stranger hat inside even more strangeness."**  
Short answer: **yes — and we can see exactly *why* once we separate the three concentric shells.**

```mermaid
flowchart TD
  subgraph OUTER["Shell 3 — Outer Strangeness: Native Eidola CVE/1 Room [HOST / BRIDGE]"]
    direction TB
    EID["CVE/1 Merkle Hashing (25/25 exact) · Law 7 (zero frame holonomy) · Law 8 (graphHash ◇ still)"]
    SF["Stockfish 16 NNUE (Window 2) used as a differential microscope, NOT an imitated teacher"]
    subgraph MIDDLE["Shell 2 — The Stranger Hat: Gauge, Curl & Non-Neural Scars"]
      direction TB
      QCODEC["Quotient #q= Orbits (branch 03): Z2-collapsed lossless BigInt (20.4 chars, 3.63× vs FEN)"]
      HODGE["Discrete Hodge-Helmholtz (v1 / branch 04): grad φ ⊕ curl Ψ ⊕ harmonic h"]
      HERM["Hermione Introns (branch 10): 1,312 B Bloom-additive (+0.6) motif scars, 0 tree plies"]
      subgraph INNER["Shell 1 — The Inner Creature: Bounded Contractive Survival Tissue [CORE · 0-TREE]"]
        CORE["312–700 params · flat g₀ = 0.825 · exact Z2/D4 · ρ ≈ 0.16 · sealed walls · 0 tree plies"]
      end
    end
  end
  INNER --> MIDDLE --> OUTER
```

### Shell 1 — The Inner Creature (*"A Strange Thing"*): `[CORE · 0-TREE]` Contractive Elliptic Survival Tissue
- **What it is:** A tiny (`312–700` parameter) zero-prior equivariant operator evolved to stay contractive ($\rho \approx 0.16 < 1$) and alive inside bounded Dirichlet/reflective walls, sitting algebraically next to adversarial **Tug-of-War $\infty$-Laplacian games** ($\Delta_\infty u = 0$).
- **Why it feels strange:** Almost all modern AI buys capability by *growing* parameters and depth (millions/billions of weights or millions of search nodes). This inner creature **replaces temporal branching depth with spatial elliptic relaxation** and spontaneously discovers `P < N < B < R < Q` (`v1`), `42.2%` Master opening overlap (`branch 01`), Go `E(2-eye) < E(1-eye) < E(0-eye)` (`branch 09`), a **`4.88×` fast-wire / slow-sink timescale split** (`ch2 = 0.0859` vs `ch3 = 0.4194` in `branch 06`), and **`70.0%` shear-alley / `27.1%` U-trap escape** in a blind 500 Hz urban-canyon drone (`branch 08`).

### Shell 2 — The Middle Layer (*"In a Stranger Hat"*): Quotient Gauge + Hodge 1-Cochain Curl + Hermione Non-Neural Scars
Instead of putting a transformer or standard alpha-beta hat on top of that tiny creature, we dressed it in three unusual geometric/associative hats:
1. **Combinatorial $\mathbb{Z}_2$ Quotient Orbits (`#q=`, `branch 03`):** Mirrors both color frames into one canonical `BigInt` rank (`20.39` chars avg, `115.1`–`116.6` bits, `3.63×` smaller than FEN-4).
2. **Discrete Hodge-Helmholtz Attack-Graph Decomposition (`v1` & `branch 04`):** Splits attacks into a downhill slope ($\nabla\phi$: `98.7%` of `K+R`), trapped harmonic walls ($\mathbf{h}$: `17.7%` of closed French pawn chains), and rotational tactical **curl** ($\nabla\times\Psi$: `20.4%` in Scholar's Mate, `25.7%` in startpos).
3. **Hermione Bloom-Additive (`+0.6`) Structural Motif Introns (`branch 10`):** Non-neural `1,312 B` episodic scars keyed by shift-invariant local motif hashes (`Clerk` + `Cortex`). With **`0` tree plies**, they hit **`18/18` (`100%`)** flank-shift trap transfer where exact Zobrist hashing hits **`0/18` (`0%`)** — while honestly triggering **`18/18` (`100%`) phantom scars** when a distant slider blocker changes global truth (`PARK-04`).

### Shell 3 — The Outer Shell (*"Inside Even More Strangeness"*): Native Eidola `CVE/1` Merkle + Law-7/Law-8 Spatial Room
The flagship app ([`app/invariant_eidola_workstation.html`](./app/invariant_eidola_workstation.html)) doesn't merely theme itself after [`Alexdere/eidola-unified_ag`](https://github.com/Alexdere/eidola-unified_ag) — it shares a **mathematical symmetry** with the creature inside:
- **`CVE/1` Canonical Merkle Hashing (`25/25` golden vectors exact)** guarantees bit-identical determinism inside pure `js/sandbox-1` closures and `.eidola-recipe.html` Bazaar chips.
- **Eidola Law 7 (zero frame holonomy around closed loops)** is the exact mathematical dual of **Hodge tactical curl** on the attack graph.
- **Eidola Law 8 (gauge invariance — layout, overlapping windows, overlays, tick scrubbers, and `localStorage["eidola/keys/1"]` leave `graphHash` `◇ still`)** mirrors the chess engine's own $\mathbb{Z}_2$ gauge invariance (`|E(+1) - E(-1)| = 0.000e+0`).
- **Stockfish 16 NNUE sits in Window 2** not as a teacher to imitate or distill, but as an orthogonal `EXPTIME` differential microscope placed directly beside a `684 B` `0-Tree` field.

### Candid Novelty Verdict (Anti-Hype Audit)
- **What is NOT novel (`0/10` individual bricks):** As documented in [`exploring_related_math/generalizations/03_what_we_borrow_verbatim.md`](./exploring_related_math/generalizations/03_what_we_borrow_verbatim.md), every individual brick — NCAs, contractive fixed-point networks, group equivariance, CMA-ES, Hodge-Helmholtz graph decompositions, Aubin viability kernels, Peres-Sheffield Tug-of-War $\infty$-Laplacian games, Kanerva/Bloom associative memory, content-addressed Merkle DAGs, and combinatorial state ranking — already exists in the literature. And a `684 B` `0-Tree` engine (`+221.4` Elo) **does not beat** deep search (`MicroAB-D3` `+797.5`, Stockfish `3500+`) on sharp multi-move parity locks.
- **What IS genuinely novel and strange:**
  1. **The 4-Pillar Minimal Emergence Coupling** (`Boundedness + Contraction + Zero-Prior Equivariance + Adversarial Viability Selection` operating simultaneously at `312–700 B`; pull any pillar and emergence breaks — see [`04_is_there_true_emergence_and_why.md`](./exploring_related_math/generalizations/04_is_there_true_emergence_and_why.md)).
  2. **Zero-Tree Structural Scar Tissue** (`0-Tree` cellular field + non-neural shift-invariant Bloom-additive Hermione introns).
  3. **Gauge-Consistent Hosting** (`Z2` field inside a `CVE/1` Law-8 room with live Stockfish differential overlays).
  4. **Executable Scoped-Wall Epistemology** — keeping every negative result, initialization caveat (`λ_0 = 0.255`), and yardstick gap live, measured, and regression-tested inside `verify_monorepo.mjs` instead of sweeping failures under the rug.

---

## Part III — Complete Empirical Scoreboard: What Worked vs. What Hit a Scoped Wall

*All numbers verified directly from on-disk JSON artifacts on `main` (`v3.0-native-eidola-workstation`).*

### A. What Worked (Verified Wins)

| Domain / Branch | Regime Stamp | Verified Metric (On-Disk JSON) | Why It Matters |
|---|---|---|---|
| **v1 Zero-Prior Chess Core** (`versions/v1_invariant_vector_core/`) | `[CORE · 0-TREE]` | `684p`, flat `g_0=0.825` → **`P<N<B<R<Q`** (`0.561→1.096` Gen-70), `leak=0.2633`, `ρ=0.1627`, `Z2 err=0`, **`8,233 B`** zip | Emergent piece hierarchy & center focus with zero human priors or tree search. |
| **v1 Discrete Hodge-Helmholtz** (`results_spectral_hodge.json`) | `[CORE · 0-TREE]` | Exact `b1_b2_max_abs=0`, `grad·sol=4.8e-15`; `K+R` `98.7%` grad, closed pawn chain `17.7%` harmonic, Scholar's `20.4%` curl | Clean geometric readout of slope vs. fortress vs. tactical swirl. |
| **01 · Master Precedent** (`champion_precedent_study.json`) | `[CORE + DATA]` | **`42.2%`** (19/45) of 1-ply `0-Tree` moves appear in real OTB Master games (`44.4%` opening); `9` ECO lines incl. `C80` Open Ruy Lopez | Tiny zero-prior field independently enters classical human opening theory. |
| **02 · Native UCI & Lichess Bot** | `[CORE + AUX]` | C++20 UCI (`2.05 ms` 1p, `6.20 ms` 2p) + Node UCI + Bot NDJSON (`--self-test` PASS) | Ready to speak standard chess protocols and compete cleanly. |
| **03 · Quotient `#q=` Codec & Audio** (`deluxe_budget.json`) | `[CORE + GAUGE]` | `115.1` bits mean (vs `421.7` FEN-4 = **`3.66×`**), lossless `100/100`, WebAudio synth, **`11,543 B`** Deluxe zip | Full WebGPU+CPU chess + sound + shareable URLs still `1,769 B` under `js13k` cap. |
| **04 · Hodge-Curl `2→4` Hybrid** (`tactical_suite_bench.json`) | `[HYBRID 2→4]` | **`20/24 (83.3%)`** solved at `158.7` nodes vs `22/24 (91.7%)` brute 3-ply at `883.3` nodes (**`−82.03%` nodes**) | Proof that field geometry cleanly gates selective extensions (outside core `0-Tree`). |
| **05 · `7×7` Hex Organism** (`hex_metrics.json`) | `[CORE · 0-TREE]` | `509p`, `Z2 err=0`, `leak=0.2735`, `ρ=0.2698`, **`79.5%`** 1p / **`86.0%`** 2p vs Random (`200` games each) | Same bounded cellular principle transfers directly across graph topologies. |
| **06 · `NoTree-v2` Dual-Leak & Blunder Shadow** (`notree_v2_metrics.json`, `blunder_shadow_study.json`) | `[CORE · 0-TREE]` | `700p`, **`4.88×` leak split** (`ch2=0.0859` vs `ch3=0.4194`), **`98–2–0`** vs Random, trauma `T−5..T` **`d=+0.49..+0.73`** (`z=+4.23..+6.31`), `tissue_tear T−1` **`d=+0.58`** | Evolved heterogeneous timescale channels + strong early blunder shadow `5` plies before collapse. |
| **07 · Dream Forge `K+P` Scaling** (`viability_scaling_metrics.json`) | `[CORE · 0-TREE]` | Cut `K+P` fake ledges across all 3 sizes: Tiny `23.0→15.75%`, Base `14.75→12.25%`, Wide **`28.5→15.75%` (`−44.7%`)**; viability match up to `95.25%` | Adversarial dreaming directly repairs boundary cliffs without adding tree depth. |
| **08 · `downhill_water` Drone** (`downhill_metrics.json`) | `[CORE · 0-TREE]` | `312` floats (`1,248 B`), **`34.0%`** escaped across 200 canyons (**`27.1%` U-traps, `70.0%` shear-alleys**) vs PID `14.5%` (`0%` U-trap), APF `10.0%` (`1.4%`), MPPI-16 `2.5%` (`0%`); STM32H743 **`371.9/660 µs`**, **`3,516/42,000 B` RAM** | Pure `0-Tree` polar field escapes wind-shear & U-trap geometries where 16-rollout MPPI fails inside 1/3 MCU budget. |
| **09 · `7×7` Go Two-Eye Immortality** (`go_metrics.json`) | `[CORE · 0-TREE]` | `509p`, `Z2=0, D4=0`, Gen-49 `leak=0.2183` *(Gen-59 README snapshot `0.2426`)*, matched 8B+8W/2-lib **`2-eye < 1-eye < 0-eye`** (`Δ=−0.0092 / −0.0181`), **`200–0`** vs Gen-0, **`199–1`** vs Random | Spontaneous topological eye distinction ($\beta_1 \ge 2$) at matched stone & liberty count. |
| **10 · Eidola Bridge & Hermione Introns** (`intron_benchmark_results.json`) | `[HOST]` + `[CORE + MEM]` | **`25/25` `CVE/1`** exact, 2 Bazaar recipes, `/mcp` bridge; Test A seen `18/18` both, Test B **flank-shifted: Zobrist `0/18` vs Hermione `18/18` (`100%`)**, `19.22 KB` total | Shift-invariant structural memory generalizes traps with `0` tree plies and `0` neural weights. |
| **Math Probes `Exp 1–3` & `H1–H3` + `PARK-09` Sweep** | `[EXPLORATORY ALGEBRA]` | `Exp 1`: interior `repo_leaky` bowl; `Exp 2`: `0%→100%` deadlock cure; `Exp 3`: discrete stiffening; `H1–H3`; **`PARK-09` 60-run sweep**: `λ_0 ∈ [0.04, 0.46]` collapses to init-independent band (`K=6`: `r=+0.037`, std `0.0126`, `λ*(6)≈0.50` vs `λ*(12)≈0.36`) | Proved finite-horizon telegraphy bands are real attractors, not `0.255` init artifacts. |
| **v3.0 Native Eidola Workstation** (`app/`) | `[HOST / BRIDGE]` | `188.6 KB` offline HTML, `8` variants, `1–4` tiled/overlap/superpose windows, live Stockfish 16 UCI + `/mcp`, Law 8 `graphHash ◇ still` verified in browser | Single research cockpit uniting every build, metric, API, and visual diff. |
| **v3.3 `notree_core` + `NoTree-Bench` (`PIN-05/06`, `ConnectX`)** | `[CORE · 0-TREE]` + `[CORE+MEM]` | Runtime firewall (`contracts.mjs`), **`V3` `K+R` `97.5%`** mate (`39/40` vs `5%` baseline, `0` plies), **`M1` Introns** phantom scars **`100%→11.1%`** (`94.4%` shift), **`ConnectX` `61 B`** (`100%` JS / `99%` Python vs Random, `39.0%` vs `AB-D4`), `24` `CVE/1` receipts | Generalized multi-domain `0-Tree` core + first Kaggle-ready submission + solved `PIN-05`/`PIN-06`/`PARK-09`. |

### B. What Hit a Scoped Wall (Preserved — Never Deleted!)

Every wall below is **strictly scoped to the exact conditions where we observed it**. Full provenance, live code paths, and unpark triggers live in [`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md).

| ID | What Hit a Wall | Measured Result | Exact Scope Where It Happened *(Do NOT Extrapolate Outside This)* | Next Bridge / Status |
|---|---|---|---|---|
| **[`PARK-01`](./PARKED_AND_PINNED.md#park-01)** | `wall_backpressure` early blunder signal | Null: `d = −0.10..−0.18`, `\|z\| ≤ 1.55` across `T−5..T` (`blunder_shadow_study.json`) | Open/semi-open `8×8` self-play where `ch3` threat dominates before edge reflections return | Test on closed fortresses / `20×20` rooms |
| **[`PARK-02`](./PARKED_AND_PINNED.md#park-02)** | Continuous CSD (`ρ ↑ 1` before collapse) | Reversed: `d = −0.44..−0.63` (`z = −3.77..−5.49`) — discrete **spectral stiffening** | Discrete degree-pinching graphs (`deg → 0`), NOT smooth continuous fold bifurcations | Keep `ρ ↓` trap detector; test `ρ ↑` on continuous hover |
| **[`PARK-03`](./PARKED_AND_PINNED.md#park-03)** | Pure $C_\infty$ viability as win driver | `K+R vs K`: **`0.0%` FL, `100%` safe, yet `0.0%` mate conversion** (`viability_scaling_metrics.json`) | Memoryless `0-Tree` field on cyclic equi-viable plateaus | **BRIDGED (`v3.3`):** [`PIN-05`](./PARKED_AND_PINNED.md#pin-05) hit **`97.5%` (`39/40`)** mate with `0` plies (`v3_kr_hysteresis.mjs`) |
| **[`PARK-04`](./PARKED_AND_PINNED.md#park-04)** | Un-gated local motif introns | Test C: **`18/18` (`100%`) false-alarm phantom scars** on non-local blockers | Local-only motif hashes with zero ray-occupancy bit against long-range sliders | **BRIDGED (`v3.3`):** [`PIN-06`](./PARKED_AND_PINNED.md#pin-06) cut Test C **`100%→11.1%`** (`m1_gated_introns.mjs`) |
| **[`PARK-05`](./PARKED_AND_PINNED.md#park-05)** | `100`-gen multi-penalty `NoTree-v2` vs `140`-gen `v1` | `8–66–26` (`41%` score, `−63` Elo) vs `v1-1Ply` (`notree_v2_metrics.json`); `Go` `55–145` vs `Local-Contact` | Unequal compute (`100` vs `140` gens) + simultaneous multi-penalty CMA-ES selection | Run **[`PIN-07`](./PARKED_AND_PINNED.md#pin-07)** (matched budget + curriculum) |
| **[`PARK-06`](./PARKED_AND_PINNED.md#park-06)** | Fixed `K=6` pure local `3×3` diffusion | `8×8: 0.01256`, `20×20` rec: `4.83e-5 < ε_q`, `48×48: 0.0` (fixed 3-row `16×16+`: `0.0`) | Nearest-neighbor `3×3` stencil at `K=6`, slider X-rays disabled, `int8` floor `0.01181` | Test `ch2` fast wires in **[`PIN-07`](./PARKED_AND_PINNED.md#pin-07)** |
| **[`PARK-07`](./PARKED_AND_PINNED.md#park-07)** | Additive conjugate avg `½((1+i)ⁿ+(1-i)ⁿ)` | Exact **`0.0` area** collapse at `n=2, 6, ...` (`H3`) | Linear superposition when norm/area growth is wanted (unlike multiplicative `±45°`) | Unpark for nodal ring/shell masks |
| **[`PARK-08`](./PARKED_AND_PINNED.md#park-08)** | Whole-board `board_trauma` for King safety | Castling lowered `ch3` `6/6` & `king_perturb_l2` `5/6`, yet `board_trauma` dropped **`1/6`** (`O-O-O` raised `f8` `2/2`) | Scalar global sum across 64 squares evaluating a local topology shift | Decompose King-local `ch3` vs global `ch0..2` |
| **[`PARK-09`](./PARKED_AND_PINNED.md#park-09)** | `λ ≈ 0.25` as unqualified universal constant | Chess `0.2633`, Hex `0.2735`, Go `0.2183/0.2426` all initialized at **`λ_0 = 0.255`** | Claiming init-independence without randomized `λ_0` sweeps | **TESTED (`v3.3`):** 60-run sweep confirms init-independence (`K=6 r=+0.037`) & horizon shift (`λ*(6)≈0.50 → λ*(12)≈0.36`) |

*Honest Calibration Anchor (`branch 07` + `ConnectX`):* On classical full-game chess (`Random-Legal = 0` Bradley-Terry Elo): `v1-NoTree-1Ply = +221.4` · `v1-2Ply [AUX] = +285.5` · `MicroAB-D1 [AUX] = +489.1` · `MicroAB-D2 [AUX] = +685.3` · `MicroAB-D3 [AUX] = +797.5`. On Kaggle `ConnectX`: `61 B` `0-Tree` hits `100%` vs Random, `93.5%` pure / `100%` +wall vs Center-Heuristic, and `39.0%` (`-77.7` Elo) vs `[AUX] AB-D4`. Also see [`docs/PROVENANCE_ORGANIZATION_AND_LLM_PLAYBOOK.md`](./docs/PROVENANCE_ORGANIZATION_AND_LLM_PLAYBOOK.md) & [`llms.txt`](./llms.txt).

---

## Part IV — The Two-Sided Scientific Rule

Most research projects only guard against one mistake. We guard against **both**:
1. **Anti-Smuggling Rule ([`REGIME_AND_PROVENANCE_LEDGER.md`](./REGIME_AND_PROVENANCE_LEDGER.md)):** Never over-claim a win outside the exact mechanism that produced it (no hiding search depth, human priors, or memory tables inside a `[CORE · 0-TREE]` claim).
2. **Scoped-Wall Rule ([`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md)):** Never over-generalize a failure outside the exact boundary conditions where it failed, and **never delete working code or dormant hypotheses** — park them with provenance, exact scope, and an explicit trigger for when to open that door again.
