# NoTree-Coherent-v2 — Temporal Continuity & Wall Back-Pressure

> **CORE FOCUS — STRICT NO-TREE (0-SEARCH) MODELS:** Every primary model, evolution objective, ablation, and Blunder-Shadow observable in this branch operates with **zero branching search trees** — selecting moves purely from present field coherence, reflective wall back-pressure, and cross-turn tissue continuity. Any 2-ply comparison model (`v1-Champion-2Ply`) is explicitly tagged **`[OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]`**.

## 1. Mission & Exact 700-Parameter Extension (`W_COUNT = 700`)

Starting from the flat `v1` prior (`g = 0.825` for all 6 piece types, zero PSTs, zero `centerBias`), `NoTree-Coherent-v2` extends the `684`-parameter `v1` automaton to **`700` floats** (`700` signed `int8` bytes → **`936` Base64 chars** in [`notree_v2_metrics.json`](notree_v2_metrics.json)) to test three pure-field cures for `v1`'s limitations **without adding any search tree**:

| Slice | Count | Definition |
|---|---:|---|
| `[0..683]` | 684 | Exact `v1` layout (`W1[512]`, `B1[16]`, `W2[128]`, `B2[8]`, `G[6]` flat `0.825` at Gen 0, `U[12]`, `leak_base[682]`, `xray[683]`) |
| `[684..691]` | 8 | Per-channel leak offsets: `leak[ch] = clamp(0.01, 0.55, leak_base + 0.25 * tanh(w[684+ch]))` |
| `[692]` | 1 | `beta_mem = 0.05 + 0.65 * sigmoid(2 * w[692])` |
| `[693]` | 1 | `w_tear = 0.5 * softplus(w[693])` |
| `[694]` | 1 | `w_csd = 2.0 * softplus(w[694])` |
| `[695]` | 1 | `w_wall_ray = 0.6 * sigmoid(2 * w[695])` |
| `[696]` | 1 | `w_wall_pawn = 0.6 * sigmoid(2 * w[696])` |
| `[697]` | 1 | `w_wall_err = 0.4 * softplus(w[697])` |
| `[698]` | 1 | `w_wall_king_corner = 0.5 * sigmoid(2 * w[698])` |
| `[699]` | 1 | `w_mem_damp = 0.5 * sigmoid(2 * w[699])` |

### Core Field Equations

1. **Cross-Turn Persistent Field Memory** via exact $\mathbb{Z}_2$ rank-flip involution $\Pi_{\mathbb{Z}_2}$ ($\Pi_{\mathbb{Z}_2}^2 = I$, verified `err = 0.0000` and board-flip `diff = 0.0000`):
   - $\Pi_{\mathbb{Z}_2}$ flips rank $r \mapsto 7-r$, negates `ch0` (charge) and `ch1` (king polarity), swaps `ch2 ↔ ch3` (friendly/enemy local pressure), and preserves `ch4..ch7`.
   - Warm start:
     $$v^{(0)}_t = (1 - \beta_{\text{mem}})\,\mathrm{Seed}(B_t) + \beta_{\text{mem}}(1 - w_{\text{mem\_damp}})\,\Pi_{\mathbb{Z}_2}(v^*_{t-1})$$
   - Tissue-Tear Penalty (normalized over 64 squares):
     $$P_{\text{tear}}(m) = w_{\text{tear}}\,\frac{\lVert v^*(B+m) - v^*(B)\rVert_2}{8}$$
   - Position-Level Critical-Slowing Penalty (free from `t=0` and `t=5` during the `K=6` relaxation sweep):
     $$P_{\text{csd}}(B+m) = w_{\text{csd}}\,\rho(B+m), \qquad \rho = \frac{\lVert v^{(6)} - v^{(5)} \rVert_2}{\lVert v^{(1)} - v^{(0)} \rVert_2 + 10^{-6}}$$

2. **Reflective Wall-Impedance Back-Pressure** (replacing silent zero-padding):
   - **Off-board ray reflection (`w_wall_ray`)**: exiting forward/backward line waves reflect symmetrically back into the line with decay `0.65 * decay[s]` and inject into rank-gradient boundary taps.
   - **Locked pawn-wall reflection (`w_wall_pawn`)**: rays hitting opposing locked pawns reflect compressive back-pressure onto the ram square and immediate predecessor.
   - **Corner/rim stencil reflection (`w_wall_king_corner`)**: missing knight (`8 - kn_cnt`) and king/Moore (`8 - mo_cnt`) off-board taps reflect back into `Av`.
   - Antisymmetric wall trauma term:
     $$E_{\text{wall}} = w_{\text{wall\_err}} \sum_{sq} \sigma_{sq}\,g_{sq}\,p^{\text{wall}}_{sq}$$

3. **Dual-Regime Per-Channel Leak Vector** (`leak[0..7]`):
   - Lets crisp low-leak wire channels coexist with smooth fast-relaxing sink channels.

## 2. Verification & Evolved Parameters (100 Gens, Pop 32 Antithetic sep-NES, 2 Threads)

- **Hard Perft gate:** `Startpos: d1=20 d2=400 d3=8902 d4=197281 | Kiwipete: d1=48 d2=2039 d3=97862`
- **$\mathbb{Z}_2$ checks:** `Pi_Z2^2_err = 0.0000`, `Z2_board_flip_diff = 0.0000`
- **Quantization parity (700 signed `int8` bytes → 936 B64 chars):** `max_w_err = 0.0059`, `score_mae = 0.2833`, `score_corr = 1.0000`
- **JS engine decode parity (`node:vm`):** `max_dequant_err = 1.260e-6`
- **Validation crucible improvement (0-Tree):** Gen 0 `-0.736` → Gen 100 `-0.507` (48-crucible checkpoint check: `-0.9087`, final selected)
- **Diagnostics:** `mean_rho = 0.1610`, `coh_res = 0.0008`, `wall_bp = 0.4791`, `local_curl = 0.1760`, `ctr/crn = 0.8777`
- **Evolved physical gains:**
  - `leak_base = 0.2633`, `xray = 0.4159`
  - **`leak_vec[0..7] = [0.2927, 0.1808, 0.0859, 0.4194, 0.2927, 0.3042, 0.2456, 0.3431]`** — spontaneous **4.9× timescale bifurcation** between `ch2` (friendly local pressure: crisp low-leak wire `0.0859`) and `ch3` (enemy local pressure: fast global sink `0.4194`)!
  - `beta_mem = 0.0877` (shrunk from Gen 0 `0.375`), `w_mem_damp = 0.2062`
  - `w_tear = 0.5907`, `w_csd = 1.4220`
  - `w_wall_ray = 0.1679`, `w_wall_pawn = 0.1979`, `w_wall_err = 0.1697`, `w_wall_king_corner = 0.0994`
- **Emergent piece charges (from flat `g = 0.825`):**
  - `P = 0.2477 (1.00x)`, `N = 1.1772 (4.75x)`, `B = 0.9044 (3.65x)`, `R = 0.9356 (3.78x)`, `Q = 0.7535 (3.04x)`, `K = 0.9434 (3.81x)`

## 3. Color-Balanced 100-Game-Per-Pairing Ablation Tournament (50W + 50B, max 120 plies)

| Agent A | Agent B | Scope | W-D-L | Score | 95% Wilson CI | Elo Δ | Mob Δ |
|---|---|---|---:|---:|---:|---:|---:|
| `NoTree-v2-Full` | `NoTree-v2-NoMemory` | Core 0-Tree | `4-86-10` | `0.470` | `[0.375, 0.567]` | `-20.9` | `-0.462` |
| `NoTree-v2-Full` | `NoTree-v2-NoWallReflect` | Core 0-Tree | `14-74-12` | `0.510` | `[0.413, 0.606]` | `+7.0` | `-0.211` |
| `NoTree-v2-Full` | `NoTree-v1-Champion-1Ply` | Core 0-Tree | `8-66-26` | `0.410` | `[0.319, 0.508]` | `-63.2` | `-1.519` |
| `NoTree-v2-Full` | `Pure-Mobility-0Tree` | Core 0-Tree | `37-60-3` | `0.670` | `[0.573, 0.754]` | **`+123.0`** | `+2.218` |
| `NoTree-v2-Full` | `Random-Legal` | Core 0-Tree | `98-2-0` | **`0.990`** | `[0.946, 0.998]` | **`+798.3`** | `+4.045` |
| `NoTree-v2-NoMemory` | `NoTree-v1-Champion-1Ply` | Core 0-Tree | `3-69-28` | `0.375` | `[0.286, 0.473]` | `-88.7` | `-1.902` |
| `NoTree-v2-NoWallReflect` | `NoTree-v1-Champion-1Ply` | Core 0-Tree | `8-67-25` | `0.415` | `[0.323, 0.513]` | `-59.6` | `-1.660` |
| `NoTree-v1-Champion-1Ply` | `Pure-Mobility-0Tree` | Core 0-Tree | `30-69-1` | `0.645` | `[0.547, 0.732]` | `+103.7` | `+2.028` |
| `NoTree-v1-Champion-1Ply` | `Random-Legal` | Core 0-Tree | `62-38-0` | `0.810` | `[0.722, 0.875]` | `+251.9` | `+3.386` |
| `Pure-Mobility-0Tree` | `Random-Legal` | Core 0-Tree | `50-49-1` | `0.745` | `[0.652, 0.820]` | `+186.2` | `+2.441` |
| `NoTree-v2-Full` | `v1-Champion-2Ply` | `[OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]` | `0-51-49` | `0.255` | `[0.180, 0.348]` | `-186.2` | `-2.728` |

**Honest takeaway:** `NoTree-v2-Full` dramatically dominates `Random-Legal` (`98-2-0`, `+798.3 Elo` vs `v1-1Ply`'s `62-38-0`, `+251.9 Elo`) and edges `v1-1Ply` against `Pure-Mobility-0Tree` (`37-60-3` / `+123.0 Elo` vs `30-69-1` / `+103.7 Elo`). However, head-to-head against the more mature 140-gen `NoTree-v1-Champion-1Ply`, `v2-Full` lost (`8-66-26`, `-63.2 Elo`) — driven by under-weighting `Q` (`0.7535` vs `v1`'s `1.0959`) during 32-ply evolution games, while ablations show `NoMemory` and `NoWallReflect` stay inside 95% CIs of `v2-Full` head-to-head (`47.0%` and `51.0%`), with `v2-Full` scoring `+3.5%` (`+25.5 Elo`) higher than `v2-NoMemory` when both face `v1-1Ply`.

## 4. Retrospective "Shadow of a Blunder" Study (`blunder_shadow_study.json`)

Measured across **`150` collapse trajectories** (`17` parsed public-domain masterpieces from `classic_masterpieces.pgn` out of `18` total + `56` self-play checkmates + `77` self-play queen losses from `135` mined games) vs **`150` ply-matched calm control windows**, evaluated strictly with **pure 0-tree observables** in the collapsing (victim) side's canonical frame (`T-5 → T`, memory warm-started from `max(0, T-7)`):

| Observable | `T-5` | `T-4` | `T-3` | `T-2` | `T-1` | `T` | Honest Lead-Time Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| `trauma` (Cohen's `d` / `z`) | **`+0.591`** / `+5.11` | **`+0.728`** / `+6.31` | **`+0.530`** / `+4.59` | **`+0.613`** / `+5.31` | **`+0.489`** / `+4.23` | **`+0.626`** / `+5.42` | **Strong early signal** (5 plies early) |
| `rho_csd` (Cohen's `d` / `z`) | `-0.436` / `-3.77` | **`-0.628`** / `-5.44` | **`-0.557`** / `-4.83` | **`-0.634`** / `-5.49` | **`-0.617`** / `-5.35` | **`-0.568`** / `-4.92` | **Reversed sign!** Lower (faster settling) before collapse |
| `tissue_tear` (Cohen's `d` / `z`) | `+0.201` / `+1.74` | `-0.393` / `-3.40` | **`+0.494`** / `+4.28` | `-0.654` / `-5.67` | **`+0.580`** / `+5.02` | `-0.506` / `-4.39` | **Parity-conditioned victim spike** (due to `ch2` wire leak `0.0859` vs `ch3` sink leak `0.4194`) |
| `wall_backpressure` (Cohen's `d` / `z`) | `-0.174` / `-1.51` | `-0.165` / `-1.43` | `-0.117` / `-1.02` | `-0.128` / `-1.11` | `-0.099` / `-0.85` | `-0.179` / `-1.55` | **Null / non-significant** (does not rise early) |
| `local_curl` (Cohen's `d` / `z`) | `+0.167` / `+1.45` | `-0.019` / `-0.17` | `-0.248` / `-2.15` | `+0.128` / `+1.11` | `-0.189` / `-1.64` | **`-0.401`** / `-3.47` | **No early warning**; drops only at terminal ply `T` |

*Methodological caveat:* Self-play collapses include games where `Random-Legal` played the victim side, so effect sizes reflect an upper bound relative to balanced GM play; nevertheless, `wall_backpressure` showed no lead-time even there, and `rho_csd` consistently reversed sign relative to classic critical-slowing intuition.

## 5. Files & Reproduction

- [`temporal_backpressure_arena.cpp`](temporal_backpressure_arena.cpp) — C++20/AVX2 arena, Perft gate, NES evolution, 100-game ablation tournament, and PGN/self-play Blunder-Shadow analyzer.
- [`notree_v2_metrics.json`](notree_v2_metrics.json) — evolved 700p genome (`notree_v2_b64`), leak vector, wall/memory gains, generation history, and tournament CIs/Elo.
- [`blunder_shadow_study.json`](blunder_shadow_study.json) — 150-collapse vs 150-control study statistics and 24 sample trajectories (including classic masterpieces).
- [`temporal_continuity_lab.html`](temporal_continuity_lab.html) — standalone playable **Strict No-Tree (0-Search)** browser lab embedding the 700p genome, memory-trail & wall back-pressure overlays, live `ρ(B)` gauge, and interactive `T-5 → T` Blunder-Shadow scrubber.

```bash
g++ -std=c++20 -O3 -march=native -funroll-loops -pthread \
  -o /tmp/notree_v2_arena \
  /home/antigravity/invariant-vector-chess/branches/06_temporal_continuity_and_wall_backpressure/temporal_backpressure_arena.cpp
/tmp/notree_v2_arena /home/antigravity/invariant-vector-chess/branches/06_temporal_continuity_and_wall_backpressure
rm -f /tmp/notree_v2_arena
```
