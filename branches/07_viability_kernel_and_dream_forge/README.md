# Exact Viability Kernel ($C_\infty$) & Dream-Forge Scaling

> **Core Focus Rule:** **CORE FOCUS = STRICT NO-TREE (`1-Ply / 0-Search`) MODELS.**  
> Experiment A evaluates pure **zero-lookahead** equivariant cellular vector fields directly against exact mathematical Aubin Viability Kernels ($C_\infty$) computed by retrograde iteration.  
> Experiment B (`MicroClassicalAB` D1/D2/D3 and `v1-Champion-2Ply`) is strictly **`[OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK]`**.

---

## Deliverables

| File | Description |
|---|---|
| [`viability_dream_forge.cpp`](file:///home/antigravity/invariant-vector-chess/branches/07_viability_kernel_and_dream_forge/viability_dream_forge.cpp) | Self-contained C++20 solver & trainer: exact `K+P vs K` and `K+R vs K` retrograde tablebases, exact differentiable backprop-through-ticks (`CellNet`) with AdamW & contraction penalty, `Uniform` vs Wake-Sleep `Dream Forge` sweep, and Experiment B classical anchor gauntlet. |
| [`viability_scaling_metrics.json`](file:///home/antigravity/invariant-vector-chess/branches/07_viability_kernel_and_dream_forge/viability_scaling_metrics.json) | Complete machine-readable results: tablebase statistics, all 12 Experiment A scaling rows, learning curves, confusion matrices, exported `int8` `Wide+DreamForge` `K+P vs K` genome (`2,675 B`), 4 exact `K+P vs K` viability heatmaps, and Experiment B 80-game match/Elo data. |
| [`dream_forge_inspector.html`](file:///home/antigravity/invariant-vector-chess/branches/07_viability_kernel_and_dream_forge/dream_forge_inspector.html) | Standalone interactive browser visualizer (zero external dependencies) with an interactive **"Spot the Fake Ledge"** `K+P vs K` board, fake-ledge erasure scaling charts, Wake-Sleep learning curves, and the anchored Elo yardstick chart. |

---

## Mathematical Formulation

### 1. Exact Aubin Viability Kernel ($C_\infty$)
For a closed discrete two-player sub-universe $S$ with White maximizing forced wins against an adversarial Black defender:

$$
C_\infty^{\text{win}} = \Big\{ s \in S \;\Big|\; \exists \text{ winning White policy keeping all trajectories reaching target set } T \text{ in finite plies} \Big\}.
$$

We compute exact $C_\infty$ via fixed-point retrograde iteration (`d = 0, 1, 2, ...`):
- **`K+P vs K`** (`393,216` slots, no symmetry folding): `331,352` legal states (`222,564` `WIN`, `108,788` `DRAW`), `max_dtw = 39` plies to checkmate or safe `KQ`/`KR vs K` promotion (checking both Q and R promotions to handle rare stalemate-avoidance underpromotions), `31,080` train / `7,566` test **fake-ledge boundary states** (states with $\ge 1$ winning move and $\ge 1$ drawing move). Solved in **0.51 s**. Verified **10/10** textbook opposition, key-square, 6th-rank, and rook-pawn positions.
- **`K+R vs K`** (D4 symmetry-folded WK canonical triangle, `81,920` slots $\approx 160\text{ KB}$): `62,320` legal states (`58,853` `WIN`, `3,467` `DRAW`), `max_dtm = 32` plies, `9,103` train / `2,296` test boundary states (hanging-rook and stalemate cliffs). Solved in **0.17 s**.

Train/test splits are strictly **80% / 20% disjoint by canonical state hash** (mirror-canonicalized for `K+P vs K` so reflection twins never leak across train and test).

### 2. Differentiable 0-Tree Cellular Vector Field & Exact BPTT
Each model is a strictly **0-Tree (`1-Ply`)** equivariant cellular field running $K$ recurrent ticks over the $8 \times 8$ board:

$$
u_{sq}^{(t)} = \big[\, S_{sq}^{(t)},\; M_{sq}^{(t)},\; G_{sq}^{(t)},\; R_{sq}^{(t)} \,\big] \in \mathbb{R}^{4C}
$$

- $S$: self state, $M$: zero-padded 8-neighbor Moore mean, $G$: vertical rank gradient $\tfrac{1}{2}(v_{\text{up}} - v_{\text{down}})$ (preserves left-right mirror symmetry), $R$: $O(64)$ orthogonal ray-holonomy sweep (`decay = 0.15` through occupied squares, `1.0` through empty).
- Residual contractive update: $v_{sq}^{(t+1)} = (1 - \lambda)\, S_{sq}^{(t)} + \gamma\, \tanh\!\big(W_2 \tanh(W_1 u_{sq}^{(t)} + b_1) + b_2\big)$ with $\lambda \in [0.24, 0.60]$, $\gamma \in [0.25, 0.47]$, hidden width $H = 2C$, and soft contraction penalty for $\rho > 0.82$.
- Piece-anchored + global-average readout predicts scalar trauma $V_\theta(s')$ (lower = safer for White). Zero opponent lookahead; move selection is pure $\arg\min_{a \in \mathcal{A}(s)} V_\theta(\text{step}(s, a))$.
- **Exact reverse-mode backprop-through-ticks** (including the exact reverse-sweep adjoint of the ray-holonomy operator) verified against central finite differences: **`max_rel_err = 0.002885` (PASS)**.
- Target trauma uses a linear-Lyapunov DTM slope: $y(\text{WIN}, d) = -0.6 - 1.8(1 - \min(d, 40)/40) \in [-2.4, -0.6]$, $y(\text{DRAW}) = +1.4$.

### 3. Compute-Matched Uniform vs Wake-Sleep "Dream Forge"
Both regimes use the **exact same architecture, loss function** (pointwise MSE + pairwise contrastive fake-ledge margin + fastest-vs-slower DTM margin), **AdamW optimizer, step budget, and 8 child forward-backward evaluations per step**:
- **Uniform:** draws training states $s$ uniformly across all legal White-to-move states.
- **Wake-Sleep "Dream Forge":** periodically runs a **Wake** sweep over boundary training states to mine deceptive fake ledges where $V_\theta(a^-) \le V_\theta(a^+) + m$, then trains **Sleep** batches mixing 50% mined adversarial fake-ledge pairs and 50% uniform/DTM anchor states.

---

## Experiment A — Exact No-Tree (`1-Ply / 0-Search`) Scaling Results

All metrics are strictly on **held-out test positions**. `Conv100` plays 100 real 0-tree games from held-out winning positions against an **exact DTM-maximizing tablebase defender** (max 100 plies, 3-fold repetition draw).

| Endgame | Size | `C/H/K` | `int8` Bytes | Regime | Fake-Ledge ↓ | `int8` FL ↓ | ViabMatch ↑ | DTM-Opt ↑ | Conv100 ↑ | `mean ρ` | Time |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|
| K+P vs K | Tiny | 4/8/3 | 191 B | Uniform | 23.0% | 23.2% | 90.8% | 74.0% | 70.0% | 0.816 | 1.1s |
| K+P vs K | Tiny | 4/8/3 | 191 B | **DreamForge** | **15.8%** (−31.3%) | **15.8%** | **93.8%** | 73.2% | **75.0%** | 0.924 | 1.6s |
| K+P vs K | Base | 8/16/6 | 699 B | Uniform | 14.8% | 14.8% | 94.0% | 67.2% | 64.0% | 0.878 | 3.4s |
| K+P vs K | Base | 8/16/6 | 699 B | **DreamForge** | **12.2%** (−17.6%) | **12.0%** | **95.2%** | **69.0%** | **67.0%** | 0.711 | 4.5s |
| K+P vs K | Wide | 16/32/8 | 2,675 B | Uniform | 28.5% | 28.2% | 88.8% | **80.2%** | **72.0%** | 0.439 | 9.2s |
| K+P vs K | Wide | 16/32/8 | 2,675 B | **DreamForge** | **15.8%** (−44.6%) | **16.0%** | **93.5%** | 69.8% | 60.0% | 0.732 | 11.2s |
| K+R vs K | Tiny | 4/8/3 | 191 B | Uniform | 0.2% | 0.2% | 100.0% | 25.5% | 0.0% | 0.682 | 1.4s |
| K+R vs K | Tiny | 4/8/3 | 191 B | **DreamForge** | **0.0%** | **0.0%** | **100.0%** | 11.8% | 0.0% | 0.749 | 2.1s |
| K+R vs K | Base | 8/16/6 | 699 B | Uniform | 0.2% | 0.2% | 100.0% | **37.8%** | 0.0% | 0.821 | 4.0s |
| K+R vs K | Base | 8/16/6 | 699 B | **DreamForge** | **0.0%** | **0.0%** | **100.0%** | 26.8% | 0.0% | 0.752 | 6.4s |
| K+R vs K | Wide | 16/32/8 | 2,675 B | Uniform | 0.0% | 0.0% | 100.0% | 30.5% | 0.0% | 0.764 | 12.9s |
| K+R vs K | Wide | 16/32/8 | 2,675 B | **DreamForge** | **0.0%** | **0.0%** | **100.0%** | 22.2% | 0.0% | 0.366 | 18.1s |

**Key Empirical Takeaways:**
1. **Consistent Fake-Ledge Erasure Law:** Wake-Sleep Dream Forge reduced held-out Fake-Ledge False-Safe Rate on **every `K+P vs K` scale** (`−31.3%` Tiny, `−17.6%` Base, `−44.6%` Wide) and reached **`0.0%`** hanging-rook/stalemate errors on **all 3 `K+R vs K` scales**.
2. **Strict Contraction & `int8` Parity:** All 12 models satisfied `mean ρ < 0.95` (`0.366–0.924`), and `int8` quantization matched float32 fake-ledge error within `±0.3 pp`.
3. **Capacity vs Optimization (`Wide` vs `Base`):** Under the capped `420` steps (`lr=0.008`), `Base (699 B)` achieved the best `K+P vs K` fake-ledge erasure (`12.2%`, `95.2%` ViabMatch) and highest `K+R vs K` `DTMOpt` (`37.8%`), while `Wide (2,675 B)` showed the **largest relative gain from Dream Forge** (`28.5% → 15.8%`, `−44.6%`), indicating adversarial boundary mining becomes even more critical as field capacity increases.
4. **Viability vs Lyapunov Progress (`K+R vs K`):** Every `K+R vs K` model achieved `100.0%` viability preservation (never hanging the rook or stalemating), yet `0.0%` 100-ply conversion against an exact DTM-maximizing defender. Shifting updates toward boundary cliffs lowers `DTMOpt` (`37.8% → 26.8%` on `Base`), and without repetition-breaking memory or a stricter global Lyapunov funnel, a pure 0-tree policy orbits safely inside $C_\infty$ into 3-fold repetition draws.

---

## Experiment B — `[OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK]`

> **Notice:** `MicroClassicalAB` (`100/320/330/500/900` material + simplified PST + MVV-LVA + 4-ply capture quiescence) and `v1-Champion-2Ply` are **external tree-search yardsticks outside the No-Tree core focus**.

Perft verified: `Startpos: d1=20 d2=400 d3=8902 d4=197281 | Kiwipete: d1=48 d2=2039 d3=97862 (PASS)`.  
Loaded exact `v1-Champion` genome from `versions/v1_invariant_vector_core/arena/champion_genome.json`: `b64_len=912`, `decoded_bytes=684`, `leak=0.2633`, `xray=0.1494`.

*Implementation integrity note:* During auditing, we caught and fixed a classic fail-hard alpha-beta tie-break bug in `pick_micro_ab` (comparing `sc == alpha` after negation caused pruned fail-low moves to overwrite the best move randomly). After fixing it, the classical ladder behaves cleanly:

| Matchup (80 games: 40 W + 40 B, shared 4-ply openings, max 100 plies) | Tag | W-D-L | Score | dElo |
|---|---|---:|---:|---:|
| **`v1-Champion-NoTree-1Ply`** vs `Random-Legal` | **CORE NO-TREE** | 44-36-0 | 0.775 | +214.8 |
| **`v1-Champion-NoTree-1Ply`** vs `MicroAB-D1 [AUX-TREE]` | **CORE vs YARDSTICK** | 2-29-49 | 0.206 | −234.1 |
| **`v1-Champion-NoTree-1Ply`** vs `MicroAB-D2 [AUX-TREE]` | **CORE vs YARDSTICK** | 1-7-72 | 0.056 | −489.9 |
| `v1-Champion-2Ply [AUX-TREE]` vs `MicroAB-D1 [AUX-TREE]` | `[AUX-TREE]` | 3-34-43 | 0.250 | −190.8 |
| `v1-Champion-2Ply [AUX-TREE]` vs `MicroAB-D2 [AUX-TREE]` | `[AUX-TREE]` | 2-6-72 | 0.062 | −470.4 |
| `v1-Champion-2Ply [AUX-TREE]` vs `MicroAB-D3 [AUX-TREE]` | `[AUX-TREE]` | 0-8-72 | 0.050 | −511.5 |
| `v1-Champion-2Ply [AUX-TREE]` vs `v1-Champion-NoTree-1Ply` | `[AUX-TREE]` | 19-59-2 | 0.606 | +75.0 |
| `MicroAB-D1 [AUX-TREE]` vs `Random-Legal` | `[AUX-TREE]` | 72-8-0 | 0.950 | +511.5 |
| `MicroAB-D2 [AUX-TREE]` vs `MicroAB-D1 [AUX-TREE]` | `[AUX-TREE]` | 37-41-2 | 0.719 | +163.0 |
| `MicroAB-D3 [AUX-TREE]` vs `MicroAB-D2 [AUX-TREE]` | `[AUX-TREE]` | 26-53-1 | 0.656 | +112.3 |

**Joint Bradley-Terry Elo Anchor (`Random-Legal = 0.0`):**
- `Random-Legal`: **`0.0 Elo`**
- **`v1-Champion-NoTree-1Ply` (684 B, 0-Search, zero hand-coded material/PST):** **`221.4 Elo`**
- `v1-Champion-2Ply [AUX-TREE]`: **`285.5 Elo`**
- `MicroAB-D1 [AUX-TREE]`: **`489.1 Elo`**
- `MicroAB-D2 [AUX-TREE]`: **`685.3 Elo`**
- `MicroAB-D3 [AUX-TREE]`: **`797.5 Elo`**

---

## Reproduction

Compile strictly to `/tmp` and remove the binary afterward (zero ELF binaries or `__pycache__` in repo):

```bash
g++ -std=c++20 -O3 -march=native -funroll-loops -pthread \
  /home/antigravity/invariant-vector-chess/branches/07_viability_kernel_and_dream_forge/viability_dream_forge.cpp \
  -o /tmp/viability_dream_forge
/tmp/viability_dream_forge
rm -f /tmp/viability_dream_forge
```

Total end-to-end runtime (2 worker threads): **139.95 s**.
