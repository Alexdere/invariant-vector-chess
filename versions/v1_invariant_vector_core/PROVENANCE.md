# Provenance Record: `v0_original_google_doc` → `v1_invariant_vector_core`

## Source Lineage
1. **Upstream Idea (`v0`):** Google Doc `Chess Hobby Projects` (`1LQ2Kw5h-lED397mg7gewn1dC5kEK5MtLNJolnLsQUxo`), archived verbatim in [`../v0_original_google_doc/`](../v0_original_google_doc/README.md).
2. **Forensic Audit:** Line-level defect discovery documented in [`docs/AUDIT_OF_ORIGINAL_DOC.md`](./docs/AUDIT_OF_ORIGINAL_DOC.md) and summarized in [`../v0_original_google_doc/WHY_WE_CHANGED_IT.md`](../v0_original_google_doc/WHY_WE_CHANGED_IT.md).
3. **Architecture Upgrade (`664 → 684` Parameters):**
   - `[0..511]` `W1[32][16]`, `[512..527]` `B1[16]`, `[528..655]` `W2[16][8]`, `[656..663]` `B2[8]` — shared local update MLP (`32 → 16 ReLU → 8 tanh*0.35`).
   - `[664..669]` `G[0..5]` — learnable intrinsic charges for `P,N,B,R,Q,K`, mapped via `0.15 + 1.35 * sigmoid(2 * G[t-1])` (initialized flat at `0.825`!).
   - `[670..681]` `U[0..11]` — learnable free-energy readout weights (initialized `0.0`).
   - `[682]` `leak` — homeostatic contraction rate `0.08 + 0.35 * sigmoid(2 * w[682])`.
   - `[683]` `xray` — blocker holonomy tunneling `0.10 + 0.40 * sigmoid(2 * w[683])`.
4. **Canonical Champion Artifact:**
   - Produced by `arena/coherent_arena.cpp` (`g++ -std=c++20 -O3 -march=native -funroll-loops -pthread`, 140 generations, pop 32 antithetic sep-CMA-ES/NES, `197.15s` on 4 cores).
   - Selected checkpoint: **Gen 70** quantized to 684 signed `int8` bytes (912 ASCII Base64 chars, `corr = 0.99995` vs float, round-trip error `4.96e-07`), stored in `arena/champion_genome.json` and embedded verbatim across `web/invariant_nca_chess.html`, `dist/js13k_invariant_chess.html`, and all downstream `branches/01..04`.
5. **Portability Adjustments for GitHub:**
   - Hardcoded VM paths replaced with script-relative paths (`Path(__file__).resolve().parent`, `import.meta.dirname`).
   - Local ELF binary `coherent_arena` and `__pycache__` excluded via root `.gitignore`.
   - All `verify_all.mjs` checks re-run after portability patching.
