# Branch 04: Hodge-Laplacian & Endogenous Curl-Triggered Tactical Hybrid

Fixes the classic 1/2-ply invariant-vector organism tactical blindspot using **exact discrete Hodge-Helmholtz decomposition** combined with **endogenous curl/check/king-puncture selective horizon extension** (`2 → 4 plies` only on excited tactical candidates; calm lines remain at fast 2-ply homeostasis).

All 4 solvers evaluate positions using **strictly** the exact 684-parameter Champion genome (`CHAMPION_B64`, 912 ASCII Base64 chars, Perft-verified chess core) plus exact terminal checkmate/stalemate detection — zero external material heuristics and zero position-specific rules.

## Mathematics

On the directed interaction graph $G = (V, E, T)$ induced by a legal chess position (64 squares, canonical undirected edges `u < v`, oriented triangles `u < v < w`), define the color-signed pressure flow $F \in C^1(G)$ (direct attacks = `1.0`, pawn pushes = `0.5`, blocker-attenuated X-ray beyond 1st blocker = `0.25`):

1. **Divergence & Graph Laplacian** (Conjugate Gradient, zero-mean per connected component, residual `< 1e-8`; measured max residual **`9.84e-11`**):
   $$\Delta_0 \phi = B_1 F, \qquad F_{\mathrm{grad}} = B_1^T \phi, \qquad F_{\mathrm{sol}} = F - F_{\mathrm{grad}}$$
2. **Discrete Curl & Harmonic Residue** (CGLS over oriented triangles):
   $$\psi^* = \arg\min_\psi \|F_{\mathrm{sol}} - B_2 \psi\|_2, \qquad F_{\mathrm{curl}} = B_2 \psi^*, \qquad F_{\mathrm{harm}} = F_{\mathrm{sol}} - F_{\mathrm{curl}}$$
3. **Endogenous Excitation Trigger**: For each root legal move `m`, compute structural excitation from:
   - check delivery (`gives_check`)
   - captures / promotions
   - enemy king-zone puncture (`attacks_king_zone`)
   - X-ray pin/blockade involvement (`blockade_sq`)
   - local vertex Hodge curl energy `v_curl[from] + v_curl[to]`
   - 1-ply vs 2-ply trauma shear spike `|s2 - s1|`
   Top-`K` excited lines (modulated by root `curl_frac` and in-check state) selectively extend from 2 plies to a focused 4-ply alpha-beta tactical search with exact check-evasion and Mate-in-2 detection.

## Exact 24-Position Tactical Benchmark Results

Perft verified: `Startpos: d1=20 d2=400 d3=8902 d4=197281 | Kiwipete: d1=48 d2=2039 d3=97862`.

| Solver | Solved | Solve Rate | Mean Nodes | Mean Latency (ms) |
| :--- | :---: | :---: | :---: | :---: |
| `1-Ply Pure Field` | 14 / 24 | 58.3% | 31.5 | 1.75 |
| `2-Ply Spinal Reflex` | 16 / 24 | 66.7% | 62.2 | 3.51 |
| **`Curl-Triggered Selective Hybrid (2→4)`** | **20 / 24** | **83.3%** | **158.7** | **8.82** |
| `Full 3-Ply Brute Minimax` | 22 / 24 | 91.7% | 883.3 | 48.21 |

- **Nodes saved (`Curl-Hybrid` vs `Full-3Ply`)**: **`82.03%`** (5.5× lower latency: `8.82 ms` vs `48.21 ms`).
- **Max Laplacian CG residual**: **`9.84e-11`**.
- **Pearson `r(curl_frac, 2-ply error)`**: **`-0.1819`**.

### Key Honest Empirical Findings

1. **Huge Tactical Rescue**: On classic forcing sacrifices that completely defeat both 1-Ply and 2-Ply — including **Philidor's Smothered Queen Sac (`M2-01`: `Qg8+ Rxg8 Nf7#`)** (`114` vs `1,426` nodes), **Morphy's Back-Rank Queen Sac (`BR-01`: `Qd8+`)** (`163` vs `1,814` nodes), **Royal Knight Forks (`NF-01`, `NF-03`)**, and **Discovered Rook Check (`DA-02`)** — the hybrid jumps accuracy from **66.7% → 83.3%** while eliminating **82.0%** of brute-force 3-ply nodes.
2. **Global Curl Alone ≠ Tactical Error**: `r(curl_frac, 2-ply error) = -0.1819` because crowded Mate-in-1 positions (`M1-01`: `22.9%`, `M1-03`: `15.3%`) produce large global curl fractions yet are trivially solved at 2-ply, whereas sparse endgame sacrifices (`M2-01`: `0.6%`, `BR-01`: `5.0%`) carry low *global* curl. Combining **local curl + checks + king-puncture + shear spikes** is what enables reliable horizon gating.
3. **Remaining Misses**: Quiet tactical threats without checks/captures (`M2-02` `Qh6`, `PN-02` `Bb5`) and two positions where the evolved Champion trauma prefers immediate piece/check tension over pure material gain (`PN-03` `d3h7`, `DF-01` `c3c5`).

## Suite Breakdown (3 positions × 8 categories = 24)

| Category | 1-Ply | 2-Ply | Curl-Hybrid | Full-3Ply |
| :--- | :---: | :---: | :---: | :---: |
| Mate-in-1 | 3/3 | 3/3 | 3/3 | 3/3 |
| Mate-in-2 | 1/3 | 1/3 | 2/3 | 3/3 |
| Back-Rank | 2/3 | 2/3 | 3/3 | 3/3 |
| Knight Fork | 0/3 | 1/3 | 3/3 | 3/3 |
| Pin | 2/3 | 2/3 | 1/3 | 2/3 |
| Deflection | 1/3 | 2/3 | 2/3 | 2/3 |
| Discovered Attack | 2/3 | 2/3 | 3/3 | 3/3 |
| Hanging/Bait | 3/3 | 3/3 | 3/3 | 3/3 |

## Reproduction

```bash
python3 run_tactical_bench.py
```

Open `hodge_tactical_inspector.html` in any browser to inspect all 24 benchmark positions with live SVG Hodge Gradient flow arrows, Curl circulation triangles (`Ψ`), X-ray pin/blockade markers, and side-by-side 4-solver comparison pills.
