# `v0` — Original Google Doc Baseline Archive (Verbatim)

This folder is the **immutable forensic archive** of the original design progression exported read-only from the Google Doc **Chess Hobby Projects** (`1LQ2Kw5h-lED397mg7gewn1dC5kEK5MtLNJolnLsQUxo`).

Nothing inside `nca_chess_v1.html`, `train_nca_all4.py`, or `nca_chess_v2.html` has been fixed here — original bugs and assumptions are intentionally preserved verbatim so that every finding in [WHY_WE_CHANGED_IT.md](./WHY_WE_CHANGED_IT.md) and [`../v1_invariant_vector_core/docs/AUDIT_OF_ORIGINAL_DOC.md`](../v1_invariant_vector_core/docs/AUDIT_OF_ORIGINAL_DOC.md) is 100% reproducible.

## Contents

| File | Origin | Role |
|---|---|---|
| `chess_hobby_projects_export.md` | Verbatim Markdown export (2,288 lines) | Full 6-turn design conversation: hobby chess compression → `js13k` 13KB → WebGPU Neural Cellular Automata → homeostasis/morphogenesis under perturbation → 4 setups |
| `extract_from_doc.py` | Repo-portable extractor | Re-extracts the 3 code artifacts from `chess_hobby_projects_export.md` (relative paths) |
| `nca_chess_v1.html` | Export lines 278–944 (667 lines) | First standalone browser engine prototype (4 setups, procedural 664-param prior) |
| `train_nca_all4.py` | Export lines 956–1218 (263 lines) | Offline PyTorch lesion trainer for Setups 1–4 exporting 664-byte `int8` Base64 genomes |
| `nca_chess_v2.html` | Export lines 1243–2279 (1,037 lines) | Upgraded browser prototype adding 2D WebGPU separable CMA-ES / NES self-play evolution |

## Why Read Next?
- **[WHY_WE_CHANGED_IT.md](./WHY_WE_CHANGED_IT.md)** — plain-English + line-level summary of every P0/P1/P2 bug and smuggled assumption that motivated `v1_invariant_vector_core`.
- **[`../v1_invariant_vector_core/`](../v1_invariant_vector_core/README.md)** — the repaired, Perft-verified, zero-assumption **684-parameter Canonical Invariant Vector Automaton**.
