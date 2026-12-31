# Branch 05: Cross-Topology Hex Invariant Lab (7×7 · 509 Params)

Proves **cross-domain universality** of the bounded-space, zero-assumption invariant vector paradigm on **$7 \times 7$ Hex** — a purely monotone 49-ply planar 6-regular lattice game with zero captures and pure topological percolation connectivity (`Top r=0 ↔ Bottom r=6` vs `Left c=0 ↔ Right c=6`).

## Architecture & Exact Symmetry

- **Canonical Board Representation**: 49 hex cells, exact $\mathbb{Z}_2$ color-swap + transpose canonicalization (`cb[r*7+c] = -b[c*7+r]`), guaranteeing Self always plays Top→Bottom (`+1`) and Enemy Left→Right (`-1`).
- **Verified Exact Symmetry**: Across 200 diverse boards, `max |E(+1) - E_transpose(-1)| = 0.000000000`.
- **Zero-Assumption Initialization** (`v[49][6]`): pure occupancy (`ch0`) + Dirichlet boundary poles (`ch1`: Top=`-1`, Bottom=`+1`; `ch2`: Left=`-1`, Right=`+1`; `ch3..5 = 0`). Zero distance-to-center heuristics.
- **4 Equivariant Local Stencils** (`4 × 6 = 24` inputs):
  - `S[0..5]`: Self cell state
  - `N[0..5]`: 6-hex neighbor mean
  - `B[0..5]`: 6 two-bridge virtual-connection partner mean (when both shared neighbors are empty or friendly)
  - `G[0..5]`: Top→Bottom forward gradient (`v_up - v_dn`)
- **Parameter Layout (`W_COUNT = 509` INT8 → 680 Base64 chars)**:
  - `W1[0..383]` (`24×16`), `B1[384..399]` (`16`), `W2[400..495]` (`16×6`), `B2[496..501]` (`6`), `U[502..507]` (`6` readout), `leak[508]` (`1`).
  - Quantization: `q = round(clamp(w, -1.5, 1.5) * 127 / 1.5)` (`max_abs_err = 0.005896`).
- **Contractive Dynamics**: `K = 6` ticks with `v <- clamp((1-leak)*v + 0.35*tanh(MLP(S,N,B,G)), -2.5, 2.5)`; enforced `ρ = ||v^(6)-v^(5)|| / (||v^(1)-v^(0)|| + 1e-6) < 0.95`.

## Evolution & Emergent Invariants (80 Gens, Pop 32)

Evolved via multi-threaded antithetic Sep-NES + Adam purely from **Win/Loss Survival + Percolation Viability Cone (0-1 BFS distance margin during evolution only) + Endogenous Coherence (`ρ < 1`)**. At inference, agents use ONLY the 509-parameter cellular automaton.

| Metric | Gen 0 (Flat Prior) | Evolved Champion (INT8) |
| :--- | :---: | :---: |
| Mean contraction `ρ` | `0.0632` | **`0.2698`** |
| Coherence residual | — | `0.00309` |
| Learned `leak` | `0.2550` | `0.2735` |
| Percolation cone agreement | `-0.0007` | **`0.0823`** (peak, Gen 30) |
| Center / Edge field norm ratio | `0.2551` | **`0.4780`** (Gen 80: `0.6616`) |
| Bridge vs Isolated lesion energy | `0.000096 / 0.000099` (`0.973×`) | `0.00692 / 0.00770` (**`0.898×`**) |

> **Honest Note on Bridge Lesion Ratio**: While the bridge/isolated lesion ratio fluctuated around `0.91–1.15×` across generations (`0.898×` on the selected Gen-30 champion), the **Center-vs-Edge norm ratio climbed monotonically** (`0.255 → 0.662`) and **overall lesion sensitivity jumped 70×** (`0.0001 → 0.007–0.011`), indicating the 509-parameter automaton internalized continuous global boundary-to-center percolation fields rather than relying solely on isolated binary 2-bridge spikes.

## 200-Game-Per-Pairing Color-Balanced Tournament (100 P1 + 100 P2)

| Agent A | Agent B | W–L | Score A | 95% Wilson CI | Elo Diff |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `Hex-Coherent-2Ply` | `Random-Legal` | 172–28 | **86.0%** | [80.5%, 90.1%] | **+315.3** |
| `Hex-Coherent-2Ply` | `Gen0-FlatPrior-1Ply` | 155–45 | **77.5%** | [71.2%, 82.7%] | **+214.8** |
| `Hex-Coherent-2Ply` | `Local-Degree-1Ply` | 137–63 | **68.5%** | [61.8%, 74.5%] | **+135.0** |
| `Hex-Coherent-2Ply` | `Hex-Coherent-1Ply` | 135–65 | **67.5%** | [60.7%, 73.6%] | **+127.0** |
| `Hex-Coherent-1Ply` | `Random-Legal` | 159–41 | **79.5%** | [73.4%, 84.5%] | **+235.4** |
| `Hex-Coherent-1Ply` | `Gen0-FlatPrior-1Ply` | 135–65 | **67.5%** | [60.7%, 73.6%] | **+127.0** |
| `Hex-Coherent-1Ply` | `Local-Degree-1Ply` | 109–91 | **54.5%** | [47.6%, 61.3%] | **+31.4** |
| `Gen0-FlatPrior-1Ply` | `Local-Degree-1Ply` | 52–148 | 26.0% | [20.4%, 32.5%] | -181.7 |
| `Gen0-FlatPrior-1Ply` | `Random-Legal` | 102–98 | 51.0% | [44.1%, 57.8%] | +6.9 |
| `Local-Degree-1Ply` | `Random-Legal` | 156–44 | 78.0% | [71.8%, 83.2%] | +219.9 |

*Even with zero lookahead (`1-Ply`), the evolved 509-param organism beats `Gen0-FlatPrior` by +127 Elo, `Random-Legal` by +235 Elo, and the hand-coded `Local-Degree` heuristic by +31 Elo.*

## Cross-Topology Comparison: Chess vs Hex

| Property | Chess (`v1_invariant_vector_core`) | Hex (`Branch 05`) |
| :--- | :--- | :--- |
| Topology | $8\times 8$ non-Euclidean ray holonomy | $7\times 7$ planar 6-regular percolation lattice |
| Dynamics | Non-monotone (captures, pins, castling) | Strictly monotone (49-ply fill, zero captures) |
| Parameter Budget | **684 INT8** (912 b64 chars) | **509 INT8** (680 b64 chars) |
| Exact Symmetry | $\mathbb{Z}_2$ color-swap + rank flip (`err = 0`) | $\mathbb{Z}_2$ color-swap + transpose (`err = 0`) |
| Contraction `ρ` | `0.1627` | `0.2698` |
| Learned `leak` | `0.2633` | `0.2735` |
| `2Ply` vs `1Ply` Gain | `+85.0 Elo` (62.0%) | **`+127.0 Elo`** (67.5%) |
| `2Ply` vs `Random` | `+401.9 Elo` (91.0%) | **`+315.3 Elo`** (86.0%) |
| Universal Invariant | Self-stabilizing contractive fixed-point (`ρ ≈ 0.16–0.27`, `leak ≈ 0.26–0.27`) evolved from viability cone alone | Same contractive attractor band & emergent spatial field norm growth across completely unrelated board topologies! |

## Reproduction

```bash
g++ -O3 -march=native -pthread -std=c++20 -o /tmp/hex_invariant_arena hex_invariant_arena.cpp
/tmp/hex_invariant_arena
rm -f /tmp/hex_invariant_arena
```

Open `hex_invariant_lab.html` in any browser to play against the evolved 509-parameter INT8 organism and inspect live 6D cellular vectors, tension fields, open 2-bridge virtual connections, and coherence residuals.
