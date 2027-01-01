# Contributing to `invariant-vector-chess`

Thank you for your interest in contributing! Every submission helps sharpen the **Bounded Coherence** framework, its strict `0-Tree` core, and its reproducible provenance suite.

---

## 1. Dual-Licensing Inbound Contribution Grant (Required for All PRs)

This repository is **dual-licensed** under GNU **`AGPL-3.0-or-later`** ([`LICENSE`](./LICENSE)) with a separate commercial/proprietary licensing option ([`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md)).

To preserve the maintainer's ability to offer both open-source and commercial licenses (and to relicense components under permissive licenses such as MIT or Apache-2.0 in the future without tracking down every past contributor), **by submitting a pull request, patch, issue snippet, or other contribution to this repository, you agree that:**

1. Your contribution is your original work (or you have the legal right to submit it under these terms).
2. You grant **Alexdere** (`https://github.com/Alexdere`) a **perpetual, irrevocable, worldwide, non-exclusive, royalty-free, sublicensable license** to use, reproduce, modify, distribute, and sublicense your contribution under:
   - GNU `AGPL-3.0-or-later` (default open-source license),
   - a separate commercial/proprietary license pursuant to [`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md), and
   - any future open-source license selected by the maintainer (e.g., `MIT` or `Apache-2.0`).
3. You retain copyright to your own contribution; this is a **non-exclusive inbound license grant** (not a copyright assignment).

If you cannot grant these rights (for example, due to employer IP policies), please note that clearly before opening a PR so we can discuss it.

---

## 2. Scientific & Regime Hygiene Rules

When contributing experiments, branches, or benchmarks, follow [`REGIME_AND_PROVENANCE_LEDGER.md`](./REGIME_AND_PROVENANCE_LEDGER.md):
1. Stamp every new module or README on line 1 with its exact regime (`[CORE · 0-TREE]`, `[CORE + ASSOCIATIVE MEMORY · 0-TREE]`, `[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]`, `[AUXILIARY YARDSTICK]`, etc.).
2. Keep strict `0-Tree` core code isolated from multi-ply search, rollouts, or hand-coded priors.
3. Log negative results and scoped walls cleanly in [`PARKED_AND_PINNED.md`](./PARKED_AND_PINNED.md) instead of deleting them.

---

## 3. Re-Stamping Provenance & Verifying Before Opening a PR

Before committing changes:
```bash
node tools/provenance_kit/stamp_repo.mjs   # refreshes PROVENANCE_MANIFEST.json
node verify_monorepo.mjs                   # runs all tests, JSON/doc/HTML checks, & manifest verify
```
