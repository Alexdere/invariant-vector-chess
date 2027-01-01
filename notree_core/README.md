# `notree-core` & `NoTree-Bench` — Framework Blueprint

> **Regime:** `[CORE · 0-TREE]` — Framework Blueprint & Benchmark Architecture *(hybrids and yardsticks strictly quarantined outside the core interface)*

This directory defines the **generalized, strict `0-Tree` runtime contract** turning the four existing bespoke prototypes (`v1` Chess, `branch 05` Hex, `branch 09` Go, `branch 08` `downhill_water` drone) into **one reusable adapter + swappable-operator architecture** with a runtime-enforced anti-smuggling firewall and a reproducible Pareto benchmark suite (**`NoTree-Bench`**).

---

## 1. Architecture — Hard Firewall Between `0-Tree` Core and Hybrids

```mermaid
flowchart LR
  subgraph ADAPTER["1. DomainAdapter (Rules / Physics Only)"]
    A1["canonicalize(state) — Z2 / D4 / SO(2)"]
    A2["buildStencil(state) — rays / bridges / walls B"]
    A3["ratchetState(state) — clock π(x)"]
    A4["immediateCandidates(state) — 1-step ONLY"]
  end

  subgraph FW["2. AntiSmugglingFirewall (contracts.mjs)"]
    F1["Asserts regime ∈ {CORE_0TREE, CORE_MEM_0TREE}"]
    F2["Strips any recursive step() handle"]
    F3["Enforces rho < 1 contraction telemetry"]
    F4["Emits treePlies: 0 + CVE/1 receipt"]
  end

  subgraph CORE["3. Swappable FieldOperators (0-Tree)"]
    V1["V1-Homogeneous (684p baseline, λ≈0.26)"]
    V2["V2-MultiScale (dual leak ch2/ch3, PIN-07)"]
    V3["V3-Hysteresis (0-Tree visit funnel, PIN-05)"]
    V4["V4-AdaptiveK (relax until ||Δv|| < ε)"]
    V5["V5-DecomposedReadout (pocket max vs sum, PARK-08)"]
    M1["M1-GatedIntrons (+ray-gated memory, PIN-06)"]
  end

  subgraph QUAR["Quarantined Lane (hybrids/ — NEVER in 0-Tree table)"]
    H1["H1: Field + Gated Introns + Curl 2→4 Spike (PIN-08)"]
    Y1["Yardsticks: MicroAB D1..D3, MPPI-16, Stockfish 16"]
  end

  ADAPTER --> FW --> CORE
  ADAPTER -. "separate harness only" .-> QUAR
```

### Why the Firewall Matters
Every earlier claim had to rely on discipline alone to prove `tree_plies === 0`. In [`contracts.mjs`](./contracts.mjs), `runZeroTreeDecision(adapter, operator, state)` literally **never passes a `step()` function or game-tree handle to the operator**—only the frozen array of immediate 1-step candidate projections `{ actionId, canonicalState, stencil, ratchet }`. A `0-Tree` operator *cannot* secretly look ahead 2 plies.

---

## 2. Swappable No-Tree Model Variants (Ablation Ladder)

| Variant ID | Regime Stamp | Change vs `V1` Baseline | Targets Open Item |
|---|---|---|---|
| **`V1-Homogeneous`** | `[CORE · 0-TREE]` | Single leak `λ`, fixed `K=6` ticks (`684p` Chess / `509p` Hex & Go) | Verified baseline |
| **`V2-MultiScale`** | `[CORE · 0-TREE]` | Per-channel leaks (`ch2` low-leak fast wire `~0.08` + `ch3` fast sink `~0.42`), **2-stage curriculum** (survival first, homeostasis annealed) | [`PIN-07`](../PARKED_AND_PINNED.md) / `PARK-05`, `PARK-06` |
| **`V3-Hysteresis`** | `[CORE · 0-TREE]` | Adds decaying visit hysteresis + coarse ratchet funnel to break cyclic safe plateaus (`K+R vs K`) | [`PIN-05`](../PARKED_AND_PINNED.md) / `PARK-03` |
| **`V4-AdaptiveK`** | `[CORE · 0-TREE]` | Relaxes until `‖v^(t) - v^(t-1)‖₂ < ε` (capped at `K_max`): fast on calm states, deeper *spatial* relaxation on tense ones | Generalization + `PARK-06` |
| **`V5-DecomposedReadout`** | `[CORE · 0-TREE]` | Splits local pocket max-norm (e.g., King `ch3`) from global flux sum so castling/local safety isn't drowned by 64-square averaging | [`PARK-08`](../PARKED_AND_PINNED.md) |
| **`M1-GatedIntrons`** | `[CORE + ASSOCIATIVE MEMORY · 0-TREE]` | Adds ray-transmission / Hodge-curl bit to Hermione Bloom keys to cut `18/18` non-local blocker phantom scars while keeping `18/18` flank-shift transfer | [`PIN-06`](../PARKED_AND_PINNED.md) / `PARK-04` |
| **`H1-CompressionTriLayer`** | `[HYBRID · NON-0-TREE]` *(quarantined)* | `684B Field + M1 Gated Introns + Curl 2→4 Spike` (`<= 13,312 B`), reporting exact **marginal Elo-per-KB** per layer | [`PIN-08`](../PARKED_AND_PINNED.md) |

---

## 3. `NoTree-Bench` — 5-Track Pareto Benchmark Suite

Every run emits a canonical, hash-locked **`notree-bench-receipt/1`** JSON object (`createBenchmarkReceipt` in [`contracts.mjs`](./contracts.mjs)) graded on a **Pareto vector**, never a single scalar:

`(Score / Elo,  Tree Plies,  Param Bytes,  Runtime RAM,  Latency µs/step,  Prior Tier,  Fake-Ledge Rate)`

| Track | Domains / Tasks | Primary Metric | Baseline Anchor |
|---|---|---|---|
| **T1 · Zero-Prior Emergence** | `8×8` Chess (`K+P`/`K+R` + Master overlap), `7×7` Hex, `7×7` Go (`2-eye` separation) | BT Elo, `P<N<B<R<Q`, `E(2-eye)<E(1-eye)<E(0-eye)`, fake-ledge % | `v1` `+221.4` BT Elo; `K+R` `0%` mate |
| **T2 · Non-Convex Physical Control** | `downhill_water` 200 canyons + 2nd space (`12×12` warehouse deadlock or `SLIP` hopper) | Escape %, U-trap %, shear %, MCU `µs` & RAM | `b08` `34.0%` (`70%` shear, `27.1%` U-trap) vs `MPPI-16` `2.5%` |
| **T3 · Structural Memory (`0-Tree+Mem`)** | Seen traps, flank-shift transfer, non-local blocker precision | Transfer %, phantom false-alarm %, memory bytes | `b10` `18/18` transfer, `18/18` phantom scars |
| **T4 · Intrinsic Collapse Forensics** | `T−5..T` early warning from free field observables (`trauma`, `tissue_tear`, `ρ ↓`) | Cohen's `d` / `z`-score, AUROC | `b06` `d = +0.49..+0.73` (`z = +4.23..+6.31`) |
| **T5 · Compression Frontier** | `<= 13 KB` (`js13k`) & `<= 64 KB` efficiency tables (3 separate tabs: `0-Tree`, `0-Tree+Mem`, `Hybrid`) | Elo per KB, nodes/move, marginal attribution | `v1` `8,233 B` zip; `b04` `20/24 (-82.03% nodes)` |

---

## 4. External & Kaggle Benchmark Roadmap

| Arena | Why It Fits `0-Tree` Bounded Coherence | First Deliverable |
|---|---|---|
| **Kaggle ConnectX** | Sealed `6×7` gravity container, exact `Z2` + mirror symmetry, hard 42-ply ratchet, strict timeout | Standalone `< 1 KB` `0-Tree` notebook + public leaderboard score (separate stamped hybrid notebook) |
| **Kaggle 64 KiB Efficient Chess** | Direct cousin of our `8.2 KB` `js13k` zip; Elo-per-KB is the whole game | Side-by-side `0-Tree` vs `0-Tree+Mem` vs `Hybrid` (`<= 64 KiB`) submission |
| **Kaggle Multi-Agent Grid** *(Hungry Geese / Lux)* | Massive branching factor (`10^10–10^20`) where trees choke while `O(K·|E|)` cellular fields stay flat | Multi-agent pressure-field adapter |
| **ARC-AGI** *(spatial/topological subset)* | Bounded `≤ 30×30` grids, `D4` symmetry, enclosure (`β₁`), gravity, flood-fill | Honest scoped probe (no over-claiming full symbolic ARC) |
| **Lichess Bot Ladder** | Already wired in `branches/02_uci_and_lichess_bot_bridge/` | Continuous third-party rated games stamped `684p / 0-Tree` |

---

## 5. Planned Folder Layout

```text
notree_core/
  README.md                 # This blueprint
  contracts.mjs             # [LIVE] DomainAdapter, AntiSmugglingFirewall, CVE/1 receipt builder
  test_contracts.mjs        # [LIVE] Automated contract & firewall test suite
  operators/                # [NEXT] V1..V5 + M1 swappable 0-Tree operators
adapters/                   # [NEXT] chess.mjs, hex.mjs, go.mjs, connectx.mjs, canyon.mjs
notree_bench/               # [NEXT] Unified T1..T5 runner -> signed JSON receipts
hybrids/                    # [NEXT] Strictly quarantined [HYBRID · NON-0-TREE] benchmarks
```

---

## 6. Four Decisions to Steer Next

1. **First Kaggle target:** Start with **ConnectX** (fastest live public leaderboard feedback, tiny `6×7` adapter) or **64 KiB Chess** (reuses existing `v1` + `M1` + `b04` directly)?
2. **Primary `0-Tree` operator upgrade to build first:** **`V3-Hysteresis`** (`K+R` `0% → >80%` mate, `PIN-05`), **`M1-GatedIntrons`** (kill `18/18` phantom scars, `PIN-06`), or **`V2-MultiScale`** (curriculum + `20×20` fast wires, `PIN-07`)?
3. **Second physical control space:** **`12×12` multi-agent warehouse aisle deadlock** (great bridge to Kaggle multi-agent grids) or **`SLIP` stepping-stone hopper**?
4. **Scientific gate before external posts:** Run the **`PARK-09` randomized `λ₀ ∈ [0.02, 0.48]` sweep** across Chess/Hex/Go first so the universal leak claim is bulletproof?
