# `v1` — Canonical Invariant Vector Automaton Core

`v1` is the repaired, Perft-verified, zero-assumption **684-parameter $\mathbb{Z}_2$-equivariant cellular vector chess engine**, together with its Spectral-Hodge mathematical foundation, C++20 multi-threaded evolution arena, lossless combinatorial quotient codec, repaired WebGPU/CPU app, and strict `8,233`-byte `js13kGames` bundle.

See [PROVENANCE.md](./PROVENANCE.md) for the exact lineage from [`../v0_original_google_doc/`](../v0_original_google_doc/README.md).

## Key Verified Results
- **Perft Parity:** C++20 (`20 / 400 / 8,902 / 197,281`; Kiwipete `48 / 2,039 / 97,862`) & JS (`20 / 400 / 8,902`).
- **Exact $\mathbb{Z}_2$ Symmetry:** `|E(+1) - E(-1)| = 0.000e+0` (initial & mirrored tactical positions).
- **Zero-Assumption Emergence (Gen-70 Quantized INT8 Champion, from flat `g = 0.825` prior):**
  - Charges `g`: `P=0.561 (1.00×), N=0.639 (1.14×), B=0.809 (1.44×), R=0.904 (1.61×), Q=1.096 (1.95×)`
  - Counterfactual lesion `ΔE`: `P=+0.707, N=+0.832, B=+0.960, R=+1.042, Q=+1.337` (strictly monotonic `P < N < B < R < Q`)
  - Spontaneous centralization `ctr/crn`: `0.371` (Gen 0) → `0.969` (Gen 70) → `1.068` (Gen 140)
  - Fixed-point contraction: `resid(t1)=0.11172 → resid(t6)=0.00299 → resid(t10)=0.00040` (`ρ=0.1637`)
- **1,000-Game Color-Balanced Tournament (quantized champion):**
  - `Coherent-Champion-2Ply`: **204–196–0 (zero losses)** (`+85.0` vs 1-Ply, `+172.8` vs Gen-0, `+200.2` vs Pure-Mobility, `+401.9` vs Random-Legal)
  - `Coherent-Champion-1Ply` (zero search tree): `+74.1` vs Gen-0, `+143.1` vs Pure-Mobility, `+275.5` vs Random-Legal
- **Spectral-Hodge Geometry:** Sparse open-board legal degree hits `P:1.00, N:2.96, B:3.53, R:5.47, Q:8.97` (`r = 0.9971, ρ = 1.0000`); Closed French blockade peaks in harmonic cycle energy (`17.72%`); Lucena `K+R` collapses to `98.65%` bipolar gradient.
- **Lossless Quotient-Stratum Codec (`200/200` round-trips):** `115.10 b` mean (`85.05 b` endgames, `184 b` worst-case bound vs `265 b` mailbox / `421.7 b` FEN-4 ASCII); simulated move entropy `4.092 bits/ply`.
- **`js13k` Bundle:** **`8,233 / 13,312` bytes zipped** (`61.85%`, `5,079` bytes free).

## Reproduce
```bash
node versions/v1_invariant_vector_core/tests/verify_all.mjs
python3 versions/v1_invariant_vector_core/analysis/spectral_hodge_chess.py
python3 versions/v1_invariant_vector_core/compression/invariant_codec_bench.py
python3 versions/v1_invariant_vector_core/web/build_js13k.py
```
