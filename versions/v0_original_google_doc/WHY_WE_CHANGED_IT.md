# Why We Changed `v0` → `v1` (Forensic Engineering & Theory Postmortem)

The original `Chess Hobby Projects` document had a brilliant core insight — **chess as morphogenesis / homeostatic restoration of an invariant geometry under perturbation, mapped 1:1 to WebGPU `@workgroup_size(8,8,1)` shared memory**. However, a line-level forensic audit of the verbatim extracts uncovered **four P0 failures**, **two P1 mathematical flaws**, and **several smuggled human assumptions** that broke both visual execution and the zero-assumption thesis.

Below is the exact before → after rationale for every change from `v0` to `v1_invariant_vector_core`.

---

## 1. P0 — Inverted Pairwise Ranking Loss (`train_nca_all4.py:236-239`)
- **What `v0` did:**
  ```python
  diff_pred = pred_trauma.unsqueeze(1) - pred_trauma.unsqueeze(0)   # pred[i] - pred[j]
  diff_true = health_t.unsqueeze(0) - health_t.unsqueeze(1)         # health[j] - health[i]  <-- INVERTED!
  mask = (diff_true > 0.25).float()
  loss = (F.softplus(diff_pred + 0.6) * mask).sum() / (mask.sum() + 1.0)
  ```
- **Why it was fatal:** The inline comment claimed `Positive if i is healthier than j`, yet `health_t[None, :] - health_t[:, None]` computes `health[j] - health[i]`. Minimizing `softplus(pred[i] - pred[j] + 0.6)` when `j` is healthier **pushes healthy moves to higher trauma**, training `argmin(trauma)` to deliberately pick **blunders** (verified: a correct model gets loss `5.3000`, while an inverted model gets `0.0000`).
- **What `v1` did:** Replaced the broken supervised teacher loss completely with **multi-threaded C++20 zero-assumption evolution** (`arena/coherent_arena.cpp`) driven purely by endogenous coherence (`rho < 1`), acute checkmate survival, and worst-case log-mobility viability cones.

## 2. P0 — 5 Upstream LaTeX-Mangled JS Template Corruptions
- **What `v0` had (verbatim in `chess_hobby_projects_export.md`):**
  - `nca_chess_v1.html:594` (doc L871) & `v2:914` (doc L2156): `$cols[chosen.f&7]` lost `${...}` braces.
  - `nca_chess_v1.html:612` (doc L889) & `v2:931` (doc L2173): ``ctx.fillStyle = `rgb(${R|0},$G|0,${B|0})`;`` lost braces around `G|0`.
  - `nca_chess_v2.html:821` (doc L2063): `$popCountgenomesevolvedvia2DWebGPUself-play(...)` collapsed inside math mode.
- **Why it was fatal:** Both files pass `node --check`, so the bug is silent — yet Canvas 2D silently ignores `"rgb(120,$G|0,80)"`, wiping out the board squares and the entire live NCA heatmap!
- **What `v1` did:** Fixed every template string and added an automated regex hygiene gate inside `tests/verify_all.mjs` that fails CI if any `$G|0`, `$cols[`, or `$popCount` pattern reappears.

## 3. P0 — Dead CPU Fallback Ignoring Genome Weights & Ticks
- **What `v0` did:** `evalPopCPU` (`v2:484-512`) ignored **662 out of 664** weights (reading only indices `256` and `531`) and never executed cellular ticks. `evalBatchCPU` (`v1:448-470`) ignored **664/664** weights and `mode`.
- **Why it was fatal:** Any user without WebGPU saw a static material/attack heuristic disguised as a "Neural Cellular Automaton."
- **What `v1` did:** Implemented **`runNCACPU`** — a bit-exact 6-tick typed-array (`Float32Array`) execution of the full 684-parameter automaton matching the WGSL `@workgroup_size(8,8,1)` shader (verified full ↔ `js13k` parity to `8.222e-8`).

## 4. P0 — Silent Move Dropping (`MAX_BOARDS = 2048`)
- **What `v0` did:** Setup 4 pushed 2-ply replies into a fixed 2,048-board buffer (`v1:560-571`, `v2:884-893`). Once saturated, remaining candidate replies were dropped (`sp.len === 0`), biasing `argmin` toward partially evaluated moves whose punishing replies were truncated.
- **What `v1` did:** Added **dynamic batch chunking (`CHUNK_BOARDS = 2048` loop)** so Setup 4 never drops a single legal move or reply regardless of position branching factor.

## 5. P1 — Missing Pawn Stencil & Broken $\mathbb{Z}_2$ Color-Rank Equivariance
- **What `v0` did:** `WGSL_CODE` omitted asymmetric pawn attack cones (making the 4th stencil knights-only). Meanwhile `v2` rank-flipped White boards inside `evaluateLesionBatch2D` (`v2:672-678`) but **did not** flip them in `playFastClash` (`v2:623`).
- **What `v1` did:** Enforced exact **canonical $\mathbb{Z}_2$ color-rank gauge normalization (`canonicalizeBoard(b, persp)`)** everywhere (verified `|E(+1) - E(-1)| = 0.000e+0` on both initial and mirrored tactical positions) and added directed Self pawn-support and Enemy pawn-attack cones plus a local curl/shear stencil.

## 6. P1 — Smuggled Human Priors Violating Zero-Assumption Emergence
- **What `v0` did:** Hardcoded classical `VALS = [0, 1.0, 3.1, 3.25, 5.0, 9.2, 0.0]`, a `centerBias` formula, a dominant `-relSide * pieceVal(ap) * 1.15` outer readout term, and evolved against a hand-written `structuralHealth()` static evaluator on 20-ply truncated games.
- **Why we changed it:** If you hardcode `Q=9.2, P=1.0` and `centerBias` into the seed and loss, you haven't discovered chess structure — you just copied it into a shader.
- **What `v1` did:** Expanded the genome from `664 → 684` floats adding:
  - `6` learnable intrinsic piece charges `G[0..5]` initialized **all equal to `0.825` at Gen 0**.
  - `12` learnable free-energy readout weights `U[0..11]` initialized to `0.0`.
  - `2` learnable dynamical constants (`leak`, `xray`).
  - Zero `centerBias`, zero PSTs, zero hardcoded piece values.
  - Result: **`P < N < B < R < Q`** and **centralization (`0.371 → 1.068`)** emerged spontaneously from survival + coherence alone!

## 7. P2 — Missing Bounded-Space Draw Rules, Perft Gate & UI Controls
- **What `v0` did:** Lacked Zobrist hashing, threefold repetition, 50-move draw, insufficient-material detection, underpromotion UI, canvas click bounds clamping, and formal Perft checks.
- **What `v1` did:** Added full Zobrist 3-fold, 50-move, insufficient-material draws, `Q/R/B/N` promotion selector, and hard Perft verification gates in C++20 (`20 / 400 / 8,902 / 197,281`, Kiwipete `48 / 2,039 / 97,862`) and Node.js (`20 / 400 / 8,902`).

## Minor Extraction Note
`nca_chess_v1.html` in `v0` is missing its first 9 lines of HTML/CSS preamble (`<!DOCTYPE html>...<style>`) relative to the raw doc lines 269–277 because `extract_from_doc.py` sliced starting at line 278. All JS/WGSL bugs listed above are verbatim in `chess_hobby_projects_export.md`.
