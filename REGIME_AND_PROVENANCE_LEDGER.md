# Regime, Provenance & Anti-Smuggling Ledger

> **Why this file exists:** Good exploration lets ideas roam freely—associative memory, algebraic geometry, content-addressed runtimes, and even hybrid compression candidates. Good *science* never blurs which mechanism produced a win. Every folder in this monorepo carries one explicit **Regime Stamp** below so nothing is smuggled and nobody fools themselves.

---

## 1. The 6 Explicit Regime Stamps

| Stamp | Exact Meaning | Allowed Inside | Disallowed / What Counts as Smuggling |
|---|---|---|---|
| **`[CORE · 0-TREE]`** | Pure single-horizon cellular/elliptic vector relaxation (`0` forward lookahead tree plies beyond scoring each legal immediate action's resulting state). | Local update rules, equivariance (`Z2` / `D4`), bounded boundary laws, evolved zero-prior parameters. | Multi-ply recursion, alpha-beta, rollout sampling, hand-coded piece values (`P=1, Q=9`), `centerBias`, or hiding lookahead inside move scoring. |
| **`[CORE + ASSOCIATIVE MEMORY · 0-TREE]`** | Strict `0-Tree` cellular field augmented with explicit non-neural episodic/structural memory (e.g., Hermione-style `Clerk` + `Cortex` Introns). | Local motif feature hashing, Bloom additive bonuses, unit-norm Hebbian reinforcement, explicit memory byte accounting. | Calling a memorized position/outcome table a "pure zero-prior field win," or failing to report exact false-alarm failure rates on non-local blockers. |
| **`[HOST / BRIDGE · EIDOLA INTEROP]`** | Packaging, canonical hashing, visualization, and RPC/MCP transport allowing `0-Tree` units to run inside [`Alexdere/eidola-unified_ag`](https://github.com/Alexdere/eidola-unified_ag) (`v0.6-base_ag` / `v4_ag`). | `CVE/1` canonical encoding, `CORE/1` `unit/1` Merkle closures, `.eidola-recipe.html`, `eidola-explain/1`, `/eidola/eval` + `/mcp`. | Changing evaluation semantics inside the wrapper, importing `eval`/ambient globals into `js/sandbox-1`, or claiming host plumbing adds game intelligence. |
| **`[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]`** | Field-guided selective micro-search or field+memory+search hybrids (e.g., `branch 04` Hodge-curl `2→4` tactical spike). | Selective branching gated by intrinsic field observables (curl, trauma, tissue tear), explicit node-count comparisons. | Presenting hybrid tactical scores as `0-Tree` field wins. **Note:** see the *Compression-Frontier Principle* below—hybrids are valid future optimization targets once labeled cleanly! |
| **`[AUXILIARY YARDSTICK · CLASSICAL / ROLLOUT]`** | Standard search, rollout, or classical control baselines kept strictly outside the core thesis to calibrate strength honestly. | `MicroClassicalAB D1..D3`, `Full 3-Ply Brute`, `Rollout-MPPI-16`, `PID`, `APF`. | Blending yardstick code into the core engine or omitting weak-vs-strong Elo gaps (`v1` `+221` vs `MicroAB-D3` `+798`). |
| **`[EXPLORATORY ALGEBRA · EXACT vs MEASURED vs SPECULATIVE]`** | Mathematical conjectures, lattice identities, and cross-domain analogies. | Proven theorems, reproducible Python probes, zero-prior empirical observables, and explicitly tagged `[ANALOGY — NOT CLAIMED AS PROOF]` hypotheses. | Presenting poetic analogies (e.g., 2D area ratios vs. 3D gravity) as derivations, or citing cherry-picked runs without initialization caveats (like `λ_0 = 0.255`). |

### The Compression-Frontier Principle (Why Hybrids Are Allowed — Later, Honestly)
If the **best compressed intelligence per kilobyte** (`<= 13,312 B` `js13k` or STM32H743 embedded budgets) turns out to be a **hybrid**—for example, a tiny `0-Tree` cellular field (`~700 B`) triggering a surgical `2→4`-ply curl spike (`branch 04`) backed by `~1.3 KB` Hermione structural introns (`branch 10`)—that is completely legitimate *future optimization and iteration work*. Keeping **`[CORE · 0-TREE]`** cleanly separated right now is the discipline that lets us measure **exact marginal attribution**:
- What does the *pure bounded field* earn by itself?
- What does *associative structural memory* add without adding a single tree ply?
- What does *selective branching* add—and at what node/byte cost?

---

## 2. Master Audit Table (`v0` → `v1` → `branches/01..10` → `exploring_related_math/`)

| Path | Regime Stamp | Tree Plies | Human Priors | Footprint / Params | What Would Count as Smuggling |
|---|---|---|---|---|---|
| `versions/v0_original_google_doc/` | **Archive (Defective Baseline)** | `1–2` (broken) | Heavy (`VALS`, `centerBias`, `structuralHealth()`) | 664p (662 unused on CPU) | Claiming `v0` discovered piece values from zero priors, or hiding the inverted loss sign in `train_nca_all4.py:236-239`. |
| `versions/v1_invariant_vector_core/` | **`[CORE · 0-TREE]`** *(1p)* + **`[AUX]`** *(2p)* | `0` (1p) / `1` (2p) | None (`g_0 = 0.825` flat, exact `Z2`) | 684p (`912` B64 / `8,233 B` zip) | Reporting 2-ply match scores without labeling them 2-ply, or omitting `λ_0 = 0.255` initialization. |
| `branches/01_precedent_and_novelty_explorer/` | **`[CORE · 0-TREE]`** *(1p)* + **`[HOST/DATA]`** | `0` (1p) / `1` (2p) | Read-only external ECO/PGNs/Lichess APIs | 3,865 ECO + Polyglot reader | Treating external opening databases as engine-internal knowledge during zero-prior evaluation. |
| `branches/02_uci_and_lichess_bot_bridge/` | **`[CORE · 0-TREE]`** *(1p)* + **`[AUX]`** *(2p/3p)* | `0` (1p) / `1–2` (2p/3p) | None inside evaluator; UCI/NDJSON transport | C++20 native + Node 22 | Mixing `3ply-selective` latency/tactics into `1ply` `0-Tree` claims. |
| `branches/03_quotient_url_and_living_audio_lab/` | **`[CORE · 0-TREE]`** *(1p)* + **`[HOST / GAUGE]`** | `0` (1p) / `1` (2p) | Exact chess legality rules (codec); WebAudio synth | `20.4` chars avg / `11,543 B` zip | Counting exact combinatorial `BigInt` state coding as neural/field compression. |
| `branches/04_hodge_laplacian_and_pn_hybrid_lab/` | **`[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]`** | `2→4` selective | None in field; explicit alpha-beta/PN-style extension | Hodge curl + selective search | Labeling `20/24 (83.3%)` tactical score as a pure `0-Tree` result. |
| `branches/05_cross_topology_hex_invariant_lab/` | **`[CORE · 0-TREE]`** *(1p)* + **`[AUX]`** *(2p)* | `0` (1p) / `1` (2p) | Hex adjacency & win boundary only | 509p (`7×7` Hex) | Attributing Hex `86.0%` 2p vs Random to `1p` `0-Tree` (`79.5%`). |
| `branches/06_temporal_continuity_and_wall_backpressure/` | **`[CORE · 0-TREE]`** *(+2p aux)* | `0` (`NoTree-v2`) | None (`Z2`, persistent carry, reflective wall) | 700p (`4.88×` dual-leak split) | Hiding `8–66–26` loss vs 140-gen `v1` or claiming `wall_backpressure` was significant (`|z|≤1.55`). |
| `branches/07_viability_kernel_and_dream_forge/` | **`[CORE · 0-TREE]`** *(C∞ + Dream)* + **`[AUXILIARY YARDSTICK]`** *(AB)* | `0` (field) / `D1–D3` (AB) | Exact retrograde `K+P`/`K+R` `C∞` oracle in training | Tiny/Base/Wide + `MicroAB` | Hiding `K+R` `0.0%` conversion or omitting `MicroAB` Elo (`489–798` vs `v1` `221`). |
| `branches/08_downhill_water_wind_shear_control/` | **`[CORE · 0-TREE]`** *(drone)* + **`[AUXILIARY YARDSTICK]`** *(MPPI/PID/APF)* | `0` (field) / `16` (MPPI) | Physical airframe/wind/suction dynamics | `312` floats (`6.5 KB` RAM) | Reporting STM32H743 `1/3` PASS as a full board-level flight-certification pass. |
| `branches/09_go_topological_eye_immortality/` | **`[CORE · 0-TREE]`** *(+2p aux)* | `0` (1p) / `1` (2p) | Tromp-Taylor legality only (`Z2` + `D4`) | 509p (`7×7` Go) | Mixing Gen-59 README `0.2426` leak with on-disk Gen-49 `go_metrics.json` `0.2183` without noting the snapshot difference. |
| `branches/10_eidola_bridge_and_bazaar_chips/` | **`[HOST / BRIDGE · EIDOLA INTEROP]`** + **`[CORE + ASSOCIATIVE MEMORY · 0-TREE]`** | `0` (both recipes & Hermione introns) | `CVE/1` + `workspace/1` host schema; structural motif extractor + explicit `Clerk` outcome ledger in benchmark | `684p` pure `js/sandbox-1` chips + `~1.3 KB`/intron | Calling Hermione `Clerk`-taught trap avoidance "zero-prior field intelligence," or hiding false-alarm phantom scars on non-local blockers. |
| `exploring_related_math/01..02` + `generalizations/` | **`[EXPLORATORY ALGEBRA]`** | N/A | Literature provenance (`10/10` borrowed bricks) | 3 pure-Python probes | Claiming `0.255` init proves a universal physics constant, or claiming individual bricks were newly invented. |
| `exploring_related_math/03_hidden_algebra_lattice_scaling_and_rotation.md` | **`[EXPLORATORY ALGEBRA]`** | N/A | Exact math vs. zero-prior `v1` flux measurements vs. analogies | 3 pure-Python probes (`H1–H3`) | Treating `(k+3)^{-2}` 2D area ratio as a proof of 3D Newtonian gravity, or treating `Hidden_Algebra_Depth.txt` analogies as theorems. |
| `app/` + `index.html` (`v3.0`) | **`[HOST / BRIDGE · EIDOLA INTEROP]`** (hosts all 8 labeled variants) | Per-window badge (`0`, `2→4`, `2`, `tree`) | `CVE/1` + `workspace/1` + Law 8 gauge split; Lichess Bot token stays strictly in `localStorage["eidola/keys/1"]` | `188.6 KB` standalone HTML + Stockfish 16 companion daemon (`/usr/games/stockfish`) | Hiding a window's regime stamp when comparing `0-Tree` beside Stockfish 16, or committing the Stockfish/native ELF binary into git. |
| `WHERE_WE_ARE.md` + `PARKED_AND_PINNED.md` + `parked_and_pinned_ledger.json` (`v3.1`) | **Atlas & Zero-Deletion Vault** | Audits all stamps | Cross-checks all cited metrics against on-disk JSONs; links every wall to exact boundary scope & live files | `PIN-01..08` + `PARK-01..09` | Deleting a parked mechanism or generalizing a scoped wall outside its tested boundary conditions. |

---

## 3. Verification Contract for New Claims
Every new experiment or branch added going forward must state:
1. Its **Regime Stamp** on line 1 of its `README.md`.
2. Its **Exact Input Priors** (what the system was allowed to know at `t=0` and during training/teaching).
3. Its **Tree Ply Count** (`0` for strict no-tree, explicit ply/branch rule otherwise).
4. Its **Measured Failure Mode — Scoped & Parked, Never Deleted** (at least one honest case where the mechanism fails, stalls, or triggers a false alarm, logged in [`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md) with its exact boundary scope and unpark trigger).
5. Its **Reproducible Command** wired into `verify_monorepo.mjs`.
