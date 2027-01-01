# Provenance, Organization, Dual-Licensing & LLM Collaboration Playbook

> **Regime Stamp:** `[HOST / BRIDGE · GOVERNANCE, PROVENANCE & COLLABORATION]`  
> **Scope:** Master operational playbook for **Alexdere** and **future AI coding agents / human collaborators** across [`Alexdere/invariant-vector-chess`](https://github.com/Alexdere/invariant-vector-chess) and sibling repositories (`eidola-unified_ag`, `constraint-first-theory`, `worldbuilding_maps`, plus private companions).  
> **Companion Anchors:** [`WHERE_WE_ARE.md`](../WHERE_WE_ARE.md) · [`PARKED_AND_PINNED.md`](../PARKED_AND_PINNED.md) · [`REGIME_AND_PROVENANCE_LEDGER.md`](../REGIME_AND_PROVENANCE_LEDGER.md) · [`PROVENANCE.md`](../PROVENANCE.md) · [`COMMERCIAL_LICENSE.md`](../COMMERCIAL_LICENSE.md) · [`CONTRIBUTING.md`](../CONTRIBUTING.md) · [`notree_core/README.md`](../notree_core/README.md) · [`tools/provenance_kit/README.md`](../tools/provenance_kit/README.md).

---

## §1. Full Review of Where We Are (`v0` → `v3.3`)

### 1.1 Evolution Across Milestones (`v0` → `v3.3`)

| Milestone | Git Tag / Horizon | Core Focus & Key Deliverables |
|---|---|---|
| **`v0`** | `v0.0-original-doc` | Forensic baseline exported read-only from Google Doc **Chess Hobby Projects** (`1LQ2Kw5h-lED397mg7gewn1dC5kEK5MtLNJolnLsQUxo`) into [`versions/v0_original_google_doc/`](../versions/v0_original_google_doc/README.md) + [`WHY_WE_CHANGED_IT.md`](../versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md) (documenting inverted ranking loss `train_nca_all4.py:236-239`, 5 LaTeX-mangled JS template corruptions, 662/664 dead CPU weights, `MAX_BOARDS=2048` reply truncation, and smuggled `VALS`/`centerBias` priors). |
| **`v1`** | `v1.0-invariant-core` | Repaired **684-parameter** (`912` B64 chars, **`8,233 B`** `js13k` zip) strict `0-Tree` $\mathbb{Z}_2$-equivariant cellular core in [`versions/v1_invariant_vector_core/`](../versions/v1_invariant_vector_core/README.md), Perft-verified C++20/Node engine, exact discrete Hodge-Helmholtz spectral analysis, and lossless quotient codec. |
| **`v2.0`** | `v2.0-notree-frontiers` | Isolated branches `01–09` (`branches/`), extending pure `0-Tree` bounded coherence across Chess (`NoTree-v2`), `7×7` Hex, `7×7` Tromp-Taylor Go, Aubin $C_\infty$ Dream Forge, and `500 Hz` drone control, plus [`GUIDE_FOR_HUMANS.md`](../GUIDE_FOR_HUMANS.md). |
| **`v2.1`** | `v2.1-math-and-generalizations` | [`exploring_related_math/`](../exploring_related_math/README.md): 5 formal conjectures, pure-Python probes `Exp 1–3`, Tug-of-War $\infty$-Laplacian PDE framing, 6 open gaps, 10-brick literature audit, and 4-pillar emergence analysis. |
| **`v2.2`** | `v2.2-eidola-and-hidden-algebra` | [`REGIME_AND_PROVENANCE_LEDGER.md`](../REGIME_AND_PROVENANCE_LEDGER.md), [`branches/10_eidola_bridge_and_bazaar_chips/`](../branches/10_eidola_bridge_and_bazaar_chips/README.md) (`25/25` `CVE/1` exact, Bazaar chips, `/mcp`, Hermione `0-Tree` introns), and `03_hidden_algebra_lattice_scaling_and_rotation.md` (`H1–H3`). |
| **`v3.0`** | `v3.0-native-eidola-workstation` | Flagship **`188.6 KB`** offline [`app/invariant_eidola_workstation.html`](../app/invariant_eidola_workstation.html) + [`app/eidola_chess_server.mjs`](../app/eidola_chess_server.mjs) (live Stockfish 16 UCI + `/mcp`, 8 labeled variants, 1–4 tiled/overlap/diff windows, Law 8 `graphHash ◇ still`). |
| **`v3.1`** | `v3.1-where-we-are-and-parked-atlas` | Master synthesis [`WHERE_WE_ARE.md`](../WHERE_WE_ARE.md) + zero-deletion vault [`PARKED_AND_PINNED.md`](../PARKED_AND_PINNED.md) & [`parked_and_pinned_ledger.json`](../parked_and_pinned_ledger.json) (`PIN-01..08`, `PARK-01..09`) verified by `verify_monorepo.mjs`. |
| **`v3.2`** | `v3.2.0` | Account-wide dual-licensing & cryptographic priority stack (`AGPL-3.0-or-later`, `COMMERCIAL_LICENSE.md`, `CONTRIBUTING.md`, `CITATION.cff` + 4 minted Zenodo DOIs, `CVE/1` `PROVENANCE_MANIFEST.json`, `.tsr`/`.ots` workflow, [`tools/provenance_kit/`](../tools/provenance_kit/README.md)) + generalized [`notree_core/`](../notree_core/README.md) contract & firewall. |
| **`v3.3`** | `v3.3.0` | Live [`notree_core/`](../notree_core/README.md) + `NoTree-Bench` (`24` `CVE/1` receipts), `PIN-05` `K+R` `97.5%` mate, `PIN-06` `11.1%` phantom scars, `PARK-09` 60-run `λ_0` sweep, `61 B` Kaggle ConnectX agent (`99%` Python / `100%` JS vs Random), `12/12` full-stack GitHub repos, Google Drive Master Vault (`drive_vault_sync.mjs`), `release_and_split.mjs`, `note_intake.mjs`, `DOCUMENTS_INVENTORY_LEDGER.json`, and root [`llms.txt`](../llms.txt). |

### 1.2 Verified Scientific Wins (`312–700` Params, `0` Tree Plies)

Every core claim uses **strictly `0` lookahead tree plies** beyond evaluating the relaxed field of each immediate legal action (`notree_core/contracts.mjs` enforces `treePlies === 0`):

| Domain | Artifact / Branch | Regime Stamp | Verified On-Disk Result |
|---|---|---|---|
| **Chess `8×8` (`v1`)** | [`versions/v1_invariant_vector_core/`](../versions/v1_invariant_vector_core/README.md) | `[CORE · 0-TREE]` | **`684p`** (`8,233 B` `js13k` zip), flat `g_0 = 0.825` → emergent **`P < N < B < R < Q`** (`0.561→1.096`), `leak = 0.2633`, `ρ = 0.1627`, `Z2 err = 0.000e+0`, `+221.4` BT Elo vs `Random=0`. |
| **Chess Hodge & Precedent** | `v1` + `branch 01` + `branch 03` | `[CORE]` + `[HOST/GAUGE]` | Exact Hodge (`b1/b2 = 0`): `K+R` `98.7%` grad, closed French `17.7%` harmonic, Scholar's `20.4%` curl; **`42.2%`** (`19/45`) 1p moves match OTB Masters (`9` ECO); `#q=` `115.1` bits (`3.66×` vs FEN-4, `11,543 B` Deluxe zip). |
| **Chess `NoTree-v2` & Dream Forge** | `branch 06` + `branch 07` | `[CORE · 0-TREE]` | `700p` **`4.88×` dual-leak split** (`ch2 = 0.0859` vs `ch3 = 0.4194`), `98–2–0` vs Random, Blunder Shadow `T−5..T` **`d = +0.49..+0.73`** (`z = +4.23..+6.31`), `tissue_tear T−1` `d = +0.58`; Dream Forge cuts `K+P` fake ledges across all 3 sizes (Wide **`28.5% → 15.75%`**, `−44.7%`). |
| **Chess Hermione Introns** | `branch 10` (`hermione_structural_introns.mjs`) | `[CORE + ASSOCIATIVE MEMORY · 0-TREE]` | `1,312 B`/intron Bloom-additive (`+0.6`) motif scars: **Test B flank-shift `18/18` (`100%`)** vs Zobrist **`0/18` (`0%`)**, `0` tree plies, `0` neural weights. |
| **Chess Tactical Hybrid** *(Yardstick)* | `branch 04` | `[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]` | Hodge-curl-gated selective `2→4` ply extension: **`20/24 (83.3%)`** at `158.7` nodes vs brute 3-ply `22/24` at `883.3` nodes (**`−82.03%` nodes**). |
| **Hex `7×7`** | `branch 05` (`hex_metrics.json`) | `[CORE · 0-TREE]` | **`509p`**, `Z2 err = 0`, `leak = 0.2735`, `ρ = 0.2698`, **`79.5%`** 1p / **`86.0%`** 2p vs Random (`200` games). |
| **Go `7×7`** | `branch 09` (`go_metrics.json`) | `[CORE · 0-TREE]` | **`509p`**, `Z2 = 0`, `D4 = 0`, on-disk Gen-49 `leak = 0.2183` *(README Gen-59 snapshot `0.2426`)*, matched 8B+8W/2-lib **`E(2-eye) < E(1-eye) < E(0-eye)`** (`Δ = −0.0092 / −0.0181`), **`200–0`** vs Gen-0, **`199–1`** vs Random. |
| **Drone `500 Hz` (`downhill_water`)** | `branch 08` (`downhill_metrics.json`) | `[CORE · 0-TREE]` | **`312` floats (`1,248 B`)**, on-disk `downhill_metrics.json`: **`34.0%`** escaped across 200 canyons (**`27.1%` U-traps, `70.0%` shear-alleys**) vs PID `14.5%` (`0%`), APF `10.0%` (`1.4%`), MPPI-16 `2.5%` (`0%`); STM32H743 **`371.9/660 µs`**, **`3,516/42,000 B`** RAM *(branch README logs a `62.5%` run snapshot)*. |

### 1.3 Parked Scoped Walls (`PARK-01..09`) — Zero Deletion, Strictly Scoped

Every negative or caveat-bearing result stays live in [`PARKED_AND_PINNED.md`](../PARKED_AND_PINNED.md) and [`parked_and_pinned_ledger.json`](../parked_and_pinned_ledger.json) alongside pinned next steps `PIN-01..08`:

- **`PARK-01` (`wall_backpressure` null):** `d = −0.10..−0.18` on open/semi-open `8×8` self-play where `ch3` dominates before edge reflections return *(revisit in closed fortresses / `20×20` rooms)*.
- **`PARK-02` (Discrete Spectral Stiffening vs Continuous CSD):** `ρ_csd` reversed (`d = −0.44..−0.63`, `z = −3.77..−5.49`) because degree-pinching shrinks the Dirichlet domain (`0.8931 → 0.2171 = (1−λ)^5`). Keep `ρ ↓` trap detector; test `ρ ↑` only on smooth continuous manifolds.
- **`PARK-03` (Safety ≠ Progress on `K+R vs K`):** `100%` viability survival and `0.0%` fake ledges, yet `0.0%` mate conversion on cyclic equi-viable plateaus *(bridge: `PIN-05` `0-Tree` decaying hysteresis)*.
- **`PARK-04` (Un-Gated Hermione Phantom Scars):** Test C triggered `18/18` (`100%`) false alarms (`cos = 0.9587`) when distant slider blockers changed global truth *(bridge: `PIN-06` ray/curl gating)*.
- **`PARK-05` (`100`-Gen Multi-Penalty `NoTree-v2` Deficit):** `8–66–26` (`−63` Elo) vs 140-gen `v1` under unequal compute and simultaneous auxiliary penalties *(bridge: `PIN-07` compute-matched `140` gens + curriculum)*.
- **`PARK-06` (Fixed `K=6` `3×3` Stencil Horizon Wall):** Reaches `8×8` (`0.01256 > int8` floor `0.01181`) but drops to `4.83e-5` on `20×20` and `0.0` on `48×48` when X-rays are off *(bridge: `PIN-07` `ch2 = 0.0859` fast wires)*.
- **`PARK-07` (Additive Conjugate Rotation Collapse):** `½((1+i)ⁿ + (1−i)ⁿ)` hits exact `0.0` area at `n ≡ 2 (mod 4)` *(repurpose for periodic nodal ring masks; use multiplicative `±45°` for growth)*.
- **`PARK-08` (Global `board_trauma` Masks King Safety):** Castling cut King `ch3` `6/6`, yet whole-board sum dropped only `1/6` *(decompose King-local `ch3` max-norm vs global `ch0..2` flux)*.
- **`PARK-09` (`λ ≈ 0.25` Shared-Init Caveat):** Chess (`0.2633`), Hex (`0.2735`), and Go (`0.2183/0.2426`) all initialized at `λ_0 = 0.255` *(run uniform `λ_0 ∈ [0.02, 0.48]` sweeps alongside `Exp 1` interior Pareto bowl)*.

### 1.4 The 5-Layer Priority & Provenance Stack Protecting the Account

1. **Layer 1 — Copyleft + Commercial Dual-License Triangle:** [`LICENSE`](../LICENSE) (`AGPL-3.0-or-later`), [`COMMERCIAL_LICENSE.md`](../COMMERCIAL_LICENSE.md), [`NOTICE`](../NOTICE), and [`CONTRIBUTING.md`](../CONTRIBUTING.md) (inbound contribution grant).
2. **Layer 2 — Archival Citation & 4 Live Minted Zenodo DOIs:** [`CITATION.cff`](../CITATION.cff) (CFF 1.2.0) + [`.zenodo.json`](../.zenodo.json) across Alexdere's 4 Zenodo-connected repositories:
   - `Alexdere/invariant-vector-chess` (`v3.2.0`): **`10.5281/zenodo.25868185`**
   - `Alexdere/eidola-unified_ag` (`v0.6.1`): **`10.5281/zenodo.25868370`**
   - `Alexdere/constraint-first-theory` (`v0.2.1`): **`10.5281/zenodo.25868395`**
   - `Alexdere/worldbuilding_maps` (`v0.1.0`): **`10.5281/zenodo.25868399`**
3. **Layer 3 — Deterministic `CVE/1` Repository Manifest:** [`PROVENANCE_MANIFEST.json`](../PROVENANCE_MANIFEST.json) (`schema: "provenance-manifest/1"`) built via [`tools/provenance_kit/cve1_hash.mjs`](../tools/provenance_kit/cve1_hash.mjs) (`sha256("graphmap/cve1\0" || encodeCVE1(files))`) over every tracked file sorted strictly by raw UTF-8 byte sequence (`Buffer.compare`), enforced by [`stamp_repo.mjs`](../tools/provenance_kit/stamp_repo.mjs) `--verify` and rolled out account-wide via [`batch_github_provenance.mjs`](../tools/provenance_kit/batch_github_provenance.mjs).
4. **Layer 4 — Automated Release Timestamp Proofs:** [`.github/workflows/provenance-release.yml`](../.github/workflows/provenance-release.yml) runs on every `v*` tag push: verifies `PROVENANCE_MANIFEST.json` (`--verify` hard gate), generates `SHA256SUMS.txt`, requests an **RFC-3161 FreeTSA** receipt (`.tsq` + `.tsr`) and an **OpenTimestamps Bitcoin-anchored** proof (`.ots`), and attaches all assets to the GitHub Release (triggering Zenodo archival).
5. **Layer 5 — Dual-Cloud Google Drive Master Vault (`Alexdere_Master_Research_Vault`):** Append-only secondary mirror (`drive_vault_sync.mjs`, §4) preserving timestamped manifests, historical doc inventories back to `v0`, receipts, and rough-idea captures completely independent of GitHub/Zenodo.

---

## §2. Airtight Dual-Licensing, Re-Organization, Versioning & Future Re-Licensing

### 2.1 Why the Dual-Licensing Triangle Is Airtight

Many open-source projects adopt `AGPL-3.0-or-later` and assume they can commercialize or re-license later. **Without an inbound grant, they cannot.** Here is why all three legs of Alexdere's triangle are mandatory:

1. **[`LICENSE`](../LICENSE) (`AGPL-3.0-or-later`) — Closes the SaaS/Cloud Loophole:** Unlike `MIT` or `GPL-3.0`, `AGPL-3.0-or-later` triggers full corresponding source disclosure even if a third party wraps your engine or `0-Tree` weights behind a closed network API / SaaS / web endpoint (and Section 5 & 7 require preserving [`NOTICE`](../NOTICE)).
2. **[`COMMERCIAL_LICENSE.md`](../COMMERCIAL_LICENSE.md) — Explicit Proprietary Path:** States unambiguously that closed-source embedding, proprietary product distribution, or SaaS without `AGPL-3.0-or-later` source disclosure requires a separate written agreement with **Alexdere** (`https://github.com/Alexdere`).
3. **[`CONTRIBUTING.md`](../CONTRIBUTING.md) — Inbound Contribution Grant:** By submitting any PR, patch, or issue snippet, a contributor retains copyright to their own work *(no copyright assignment friction)* while granting Alexdere a **perpetual, irrevocable, worldwide, non-exclusive, royalty-free, sublicensable license** to use and sublicense the contribution under:
   - `AGPL-3.0-or-later` (default),
   - a commercial/proprietary license (`COMMERCIAL_LICENSE.md`), and
   - any future open-source license (`MIT`, `Apache-2.0`, etc.).

### 2.2 Versioning, Directory Restructuring & Future Re-Licensing Rules

- **Non-Retroactive Archival Law:** Commits, tags, and Zenodo DOIs already published under `AGPL-3.0-or-later` (e.g., `v3.2.0` at `10.5281/zenodo.25868185`) remain permanently available under `AGPL-3.0-or-later`. Never attempt to rewrite or delete archived releases.
- **Full Forward Flexibility:** As sole rights holder (backed by `CONTRIBUTING.md` inbound grants for any external PRs), Alexdere can at any time on **new releases, new directory restructures, or carved-out modules**:
  1. Bump versions (`v3.2.0 → v3.3.0 → v4.0.0`) or reorganize directories (e.g., moving prototypes into `notree_core/`, `adapters/`, `notree_bench/`, `hybrids/` per [`notree_core/README.md`](../notree_core/README.md)).
  2. Re-license specific extracted packages (such as `notree_core/contracts.mjs`, `tools/provenance_kit/`, or a Kaggle starter) to **`MIT`** or **`Apache-2.0`** for maximum ecosystem adoption while keeping heavyweight engines, weights, or commercial modules under `AGPL-3.0-or-later` + `COMMERCIAL_LICENSE.md`.
  3. Record every transition in an append-only **`RELEASE_LEDGER.json`** so older Zenodo snapshots and license changes have zero ambiguity.

### 2.3 CLI Reference — Current & Upcoming Sibling Tooling

#### Currently Live (`tools/provenance_kit/`)
```bash
# Stamp/refresh PROVENANCE_MANIFEST.json (run before every commit)
node tools/provenance_kit/stamp_repo.mjs [--repo <dir>]

# Byte-for-byte verification against PROVENANCE_MANIFEST.json
node tools/provenance_kit/stamp_repo.mjs --verify [--repo <dir>]

# Scaffold full dual-license + CFF + Zenodo + Actions stack into any repo
node tools/provenance_kit/stamp_repo.mjs --init --repo <dir> \
  --title "..." --description "..." --author "Alexdere" [--repo-url "..."] [--version "0.1.0"] [--force]

# Account-wide GitHub audit (read-only) & batch rollout
node tools/provenance_kit/batch_github_provenance.mjs --audit [--owner Alexdere]
node tools/provenance_kit/batch_github_provenance.mjs --apply --owner Alexdere \
  (--repos r1,r2,... | --all-unlicensed) [--version 0.1.0] [--push] [--tag v0.1.0] [--force]
```

#### Live Lifecycle CLI: [`tools/provenance_kit/release_and_split.mjs`](../tools/provenance_kit/release_and_split.mjs) *(Versioning, Re-Licensing & Split)*
```bash
# 1. Audit alignment across LICENSE, COMMERCIAL_LICENSE.md, CONTRIBUTING.md, CITATION.cff, .zenodo.json, NOTICE
node tools/provenance_kit/release_and_split.mjs --audit-license [--repo <dir>]

# 2. Bump version / re-license cleanly while appending to RELEASE_LEDGER.json
node tools/provenance_kit/release_and_split.mjs --bump --version 3.3.0 \
  [--license AGPL-3.0-or-later|MIT|Apache-2.0] [--repo <dir>]
```
- **What `--bump` updates:** `CITATION.cff` (`version`, `date-released`, `license`), `.zenodo.json` (`license`), root `package.json`/`pyproject.toml`/`NOTICE`/`LICENSE` if changing license, and appends a new immutable record `{ version, license, date, previous_cve1_root }` to `RELEASE_LEDGER.json`.
- **AI Agent Guardrail:** Never change `LICENSE` or `COMMERCIAL_LICENSE.md` automatically during routine code edits; only invoke `--bump --license ...` when explicitly instructed by Alexdere, and always keep prior `RELEASE_LEDGER.json` rows untouched.

---

## §3. The "Public Concept + Private Internal Pro" Split Pattern

### 3.1 Architecture of the Split

When publishing a paper, open benchmark starter, Kaggle kernel, or conceptual baseline **without** giving away a high-Elo proprietary engine, commercial weights, or private training pipelines, run a **two-repo cryptographic split**:

```mermaid
flowchart LR
  subgraph PRIV["Private Companion Repo (e.g. invariant-vector-chess-pro)"]
    P1["Full Pro Weights, Private Trainers & Proprietary Heuristics"]
    P2["stamp_repo.mjs -> PROVENANCE_MANIFEST.json"]
    P3["private_upstream_cve1_commitment = hashCVE1(private_files)"]
    P1 --> P2 --> P3
  end

  subgraph SPLIT["release_and_split.mjs --public-export (Allowlist Filter)"]
    S1["Copies ONLY allowlisted concept/paper/starter files"]
    S2["Strips secrets, .git history, private weights & internal benches"]
    S3["Writes PUBLIC_SPLIT_ATTESTATION.json containing commitment hash"]
  end

  subgraph PUB["Public Repo + Zenodo + Bitcoin/TSA"]
    B1["Public Concept / Paper / Kaggle Starter (AGPL or MIT)"]
    B2["PROVENANCE_MANIFEST.json + PUBLIC_SPLIT_ATTESTATION.json"]
    B3["GitHub Release vX.Y.Z -> Zenodo DOI + FreeTSA .tsr + OTS .ots"]
    B1 --> B2 --> B3
  end

  P3 --> SPLIT --> B2
```

### 3.2 Why `private_upstream_cve1_commitment` Gives Day-1 Priority Without Leaking Source

Because `hashCVE1` (`sha256("graphmap/cve1\0" || encodeCVE1(files))`) is a cryptographic collision-resistant commitment over the **exact sorted byte inventory** of the private companion repo:
1. **Zero Leakage:** The public release publishes **only** the 64-character hex commitment `private_upstream_cve1_commitment` (plus aggregate file count) inside **`PUBLIC_SPLIT_ATTESTATION.json`**. Zero private source code, filenames, or weights appear in the public bundle.
2. **Undeniable Time-Bounded Priority:** When the public release is tagged and archived by **GitHub Releases + Zenodo DOI + RFC-3161 `.tsr` + OpenTimestamps `.ots`**, that external timestamp locks in `PUBLIC_SPLIT_ATTESTATION.json` — mathematically proving the exact private repository tree existed **no later than** that timestamp.
3. **Selective Reveal Later:** If Alexdere ever needs to prove prior authorship in a dispute, license audit, or future open-sourcing, revealing the private commit/snapshot lets any verifier recompute `stamp_repo.mjs --verify` and see it matches `private_upstream_cve1_commitment` bit-for-bit.

### 3.3 Exact Operational Workflow (`--public-export`)

1. **Stamp the private companion repo first:**
   ```bash
   node tools/provenance_kit/stamp_repo.mjs --repo /path/to/private-pro-repo
   node tools/provenance_kit/stamp_repo.mjs --verify --repo /path/to/private-pro-repo
   ```
2. **Define an explicit allowlist (`split_manifest.json`) — default-deny policy:**
   JSON spec `{ "title": "...", "description": "...", "version": "1.0.0", "license": "AGPL-3.0-or-later", "include": [...], "exclude": [...] }`. Only matching files minus `exclude` are copied; `.git`, `.env*`, `node_modules`, private weights, and secrets are hard-blocked.
3. **Run `--public-export`:**
   ```bash
   node tools/provenance_kit/release_and_split.mjs \
     --public-export \
     --repo /path/to/private-pro-repo \
     --spec /path/to/private-pro-repo/split_manifest.json \
     --out /path/to/public-concept-repo
   ```
4. **Inspect `PUBLIC_SPLIT_ATTESTATION.json` generated in `--out`:**
   ```json
   {
     "schema": "public-split-attestation/1",
     "exported_at": "2027-01-01T15:30:00Z",
     "public_repo": "https://github.com/Alexdere/invariant-vector-chess",
     "public_version": "1.0.0",
     "public_license": "AGPL-3.0-or-later",
     "public_cve1_root": "<64-hex public manifest root>",
     "private_upstream_cve1_commitment": "<64-hex private manifest root>",
     "private_file_count": 214,
     "private_total_bytes": 18492011,
     "filter_policy": "allowlist-default-deny"
   }
   ```
5. **Verify & Archive:**
   - Run `node tools/provenance_kit/stamp_repo.mjs --verify --repo /path/to/public-concept-repo` and `node verify_monorepo.mjs` (if applicable).
   - Commit, tag, and push **only** `--out` to the public GitHub remote so Actions + Zenodo permanently archive the attestation.
   - Archive the private `PROVENANCE_MANIFEST.json` and private snapshot to Google Drive (`drive_vault_sync.mjs`, §4).

---

## §4. Append-Only (`No-Delete`) Rule & Dual-Cloud Google Drive Master Vault

### 4.1 How Append-Only Works Without Blocking Normal Edits

**"No-delete" never means "read-only freeze."** You and AI agents should freely refactor, improve docs, tune models, and add new branches. Append-only means **history and prior states remain traceable instead of vanishing**:

| Layer | What Happens on Edit / Refactor / New Finding | What Is Strictly Forbidden |
|---|---|---|
| **Ideas & Negative Results** | Move failing/caveated ideas to [`PARKED_AND_PINNED.md`](../PARKED_AND_PINNED.md) (`PARK-*`) with exact boundary scope and unpark trigger. | Quietly deleting failed branches, hiding caveats (`λ_0 = 0.255`), or erasing negative benchmarks. |
| **Documents & Specs** | Edit/create files normally, then append a new snapshot entry in **`DOCUMENTS_INVENTORY_LEDGER.json`** with `supersedes_sha256` pointing to the previous SHA-256 (and `previous_path` if renamed). | Overwriting ledger history or purging old entries (even `v0` docs stay indexed). |
| **Releases & Licenses** | Bump versions via `release_and_split.mjs --bump`, appending to **`RELEASE_LEDGER.json`**. | Editing past release rows or deleting published Zenodo DOIs. |
| **Google Drive Master Vault** | Upload new blobs/manifests or update via Drive file revisions + timestamped manifest copies. | Calling `gdrive mutate trash`, `empty-trash`, or deleting prior backup snapshots. |

### 4.2 `DOCUMENTS_INVENTORY_LEDGER.json` Schema & `v0` Back-Indexing

Every document in the repo (including historical exports back to [`versions/v0_original_google_doc/chess_hobby_projects_export.md`](../versions/v0_original_google_doc/chess_hobby_projects_export.md) and Google Doc `1LQ2Kw5h-lED397mg7gewn1dC5kEK5MtLNJolnLsQUxo`) is indexed in `DOCUMENTS_INVENTORY_LEDGER.json` (`schema: "documents-inventory-ledger/1"`):

- Each record tracks `{ path, sha256, bytes, cve1_hash, recorded_at, status: "active" | "superseded" | "archived", supersedes_sha256, previous_path, source_ref }`.
- When a doc is edited, the old record keeps its original `sha256` and timestamp (marked `superseded` by the new hash); nothing is ever purged from the append-only array.
- Git history (`git log --follow`) + `v0` verbatim archives can be automatically scanned to backfill earliest SHA-256 appearances into the ledger.

### 4.3 Dual-Cloud Google Drive Master Vault (`drive_vault_sync.mjs`)

**Folder Hierarchy Inside Google Drive (`Alexdere_Master_Research_Vault/`):**
```text
Alexdere_Master_Research_Vault/
├── _Master_Inventory/            # DOCUMENTS_INVENTORY_<date>.md, PLAYBOOK_AND_REVIEW_<date> (Google Doc)
├── _Inbox_Notes_and_Ideas/       # Captures from note_intake.mjs (§6)
└── <each-of-12-active-repos>/    # Per-repo subfolder holding timestamped PROVENANCE_MANIFEST_<date>_<short>.json
```

**Live `drive_vault_sync.mjs` CLI Contract (Zero Delete/Trash API Calls):**
```bash
# 1. Scan repo + single-pass git history (back to v0) -> append-only docs/inventory/DOCUMENTS_INVENTORY_LEDGER.json
node tools/provenance_kit/drive_vault_sync.mjs --inventory-docs [--repo .] [--out-dir docs/inventory]

# 2. Append-only sync via `gdrive` CLI (650ms pacing + rate-limit backoff; mkdir & upload ONLY — never trash/delete)
node tools/provenance_kit/drive_vault_sync.mjs --sync-drive \
  [--vault-name Alexdere_Master_Research_Vault] [--state-file /tmp/drive_vault_state.json] [--repo .]
```
- **Quota & Reliability Rules:** Enforces `APPEND_ONLY_POLICY = true` with an explicit command allowlist (`readonly`: `search/ls/info/url`; `mutate`: `mkdir/upload`). Polite 650ms pacing + exponential backoff `[6s, 15s, 30s, 45s]` handles Google Drive API rate limits automatically.

---

## §5. Making Repos Effortless for You, Other LLMs, and Humans

To prevent "context rot" across multi-month projects, any human researcher or fresh AI coding agent navigates this stack through **five standardized ergonomics layers**:

| Layer | File / Endpoint | Who Uses It First | What It Guarantees |
|---|---|---|---|
| **1. `llms.txt` Fast-Start Index** | [`llms.txt`](../llms.txt) (root, `< 120` lines) | Any new LLM session | Gives the core `0-Tree` thesis, Anti-Smuggling Rule, key map, verification commands, and dual-license rules in `< 2 KB`. |
| **2. Line-1 Regime Stamps** | Every folder `README.md` + [`notree_core/contracts.mjs`](../notree_core/contracts.mjs) | Both humans & LLMs | Line 1 stamps exact regime (`[CORE · 0-TREE]`, `[CORE + ASSOCIATIVE MEMORY · 0-TREE]`, `[HOST / BRIDGE · EIDOLA INTEROP]`, `[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]`, `[AUXILIARY YARDSTICK · CLASSICAL / ROLLOUT]`, `[EXPLORATORY ALGEBRA]`). `runZeroTreeDecision()` enforces `treePlies === 0` and `rho < 1` at runtime. |
| **3. Atlas, Vault & Human Guide** | [`WHERE_WE_ARE.md`](../WHERE_WE_ARE.md) + [`PARKED_AND_PINNED.md`](../PARKED_AND_PINNED.md) + [`GUIDE_FOR_HUMANS.md`](../GUIDE_FOR_HUMANS.md) | You, new collaborators, LLMs | *"When Stuck On X → Open Y"* table stops agents from repeating solved pitfalls (`PARK-01..09`) or erasing live paths (`verify_monorepo.mjs` checks every `livePaths` entry). |
| **4. `CVE/1` Deterministic Receipts** | [`notree_core/contracts.mjs`](../notree_core/contracts.mjs) (`createBenchmarkReceipt`) + [`PROVENANCE_MANIFEST.json`](../PROVENANCE_MANIFEST.json) | CI, benchmarks, reviewers | Every `NoTree-Bench` run outputs `notree-bench-receipt/1` hashing `(Score/Elo, Tree Plies, Param Bytes, RAM, Latency µs, Prior Tier, Fake-Ledge %)` under `hashCVE1`; `stamp_repo.mjs --verify` catches 1-byte drift. |
| **5. Eidola `v0.6` `/mcp` & Hermione Bag** | [`app/eidola_chess_server.mjs`](../app/eidola_chess_server.mjs) (`:4180/mcp`), [`invariant_eidola_bridge.mjs`](../branches/10_eidola_bridge_and_bazaar_chips/invariant_eidola_bridge.mjs) (`:4101/mcp`), and `eidola-unified_ag` `eidola-bridge-server_ag.mjs` (`:4100/mcp` + `/eidola/bag/*`) | MCP-capable LLMs, Eidola heads, search scripts | Live JSON-RPC 2.0 MCP tools & resources + zero-hallucination SQLite FTS5 **Clerk** + BLAKE2b 128-d/Bloom **Intron Cortex** + emergent **NTDB Towers** (`hermione_find`, `hermione_ask`, `hermione_note`, `hermione_ingest`, `hermione_dream`, `hermione_vault`). |

### 60-Second Onboarding Checklist for Any New AI Coding Agent
1. Read [`llms.txt`](../llms.txt) → [`WHERE_WE_ARE.md`](../WHERE_WE_ARE.md) → [`PARKED_AND_PINNED.md`](../PARKED_AND_PINNED.md) → [`REGIME_AND_PROVENANCE_LEDGER.md`](../REGIME_AND_PROVENANCE_LEDGER.md).
2. Check if your target touches core evaluation (`notree_core/contracts.mjs` — must stay `0` tree plies, `0` hand-coded priors) or belongs in `hybrids/` / an auxiliary yardstick.
3. Never delete a working experiment, negative result, or parked wall — update `PARKED_AND_PINNED.md` + `parked_and_pinned_ledger.json` instead.
4. Never commit Stockfish/C++ ELF binaries, `__pycache__`, secrets, or tokens (`localStorage["eidola/keys/1"]` only).
5. Before finishing any repo change, run:
   ```bash
   node tools/provenance_kit/stamp_repo.mjs
   node verify_monorepo.mjs
   ```

---

## §6. Random Notes & Notion Intake Pipeline (`note_intake.mjs`)

Raw insights rarely arrive formatted: they begin as voice-memo transcripts, phone scratchpads, copy-pasted chat fragments, or **Notion exports** cluttered with 32-hex UUID suffixes (`Hodge Curl Note 4f8c9a12b3d44e5f8a1b2c3d4e5f6a7b.md`).

### How [`note_intake.mjs`](../tools/provenance_kit/note_intake.mjs) Turns Messy Dumps Into Cryptographically Priority-Stamped Notes

```text
  Messy Inputs (Notion ZIP/dir, voice memos, .md/.txt/.csv scraps)
       │
       ▼  node tools/provenance_kit/note_intake.mjs --add | --import-notion
  1. Strip trailing 32-hex / UUIDv4 Notion suffixes while keeping original # Heading titles
  2. Write `notes_vault/entries/<YYYYMMDD>-<slug>-<shortHash>.md` with YAML frontmatter
  3. Compute `content_cve1_hash` and deduplicate exact duplicates cleanly
  4. Append to `notes_vault/NOTES_LEDGER.json` & `notes_vault/INDEX.md`
       │
       ├──► `stamp_repo.mjs` (locks notes into `PROVENANCE_MANIFEST.json`)
       ├──► `drive_vault_sync.mjs --sync-drive` -> Drive backup
       └──► `drive_vault_sync.mjs --inventory-docs` -> `DOCUMENTS_INVENTORY_LEDGER.json`
```

**Live CLI Commands:**
```bash
# Add a quick idea, scratch thought, or voice memo directly:
node tools/provenance_kit/note_intake.mjs --add \
  --title "Hodge Curl Ray Gate Idea" \
  --text "Gate Hermione introns with static post-move ray transmission..." \
  --tags "introns,0-tree" --source "manual" [--repo .]

# Ingest an entire Notion Markdown export folder (or single file):
node tools/provenance_kit/note_intake.mjs --import-notion \
  --path /path/to/notion-export-folder [--tags "notion"] [--repo .]
```

**Why This Protects Both Creativity and Priority:**
- **Zero friction to capture:** Drop messy notes as-is; never clean filenames by hand before saving.
- **Instant timestamped priority:** Even a rough 5-line conjecture receives a deterministic `CVE/1` hash, enters `NOTES_LEDGER.json`, and locks into `PROVENANCE_MANIFEST.json` on the next release.
- **Clean Notion migration:** Automatically strips trailing 32-hex / hyphenated Notion UUIDs from exported `.md`/`.txt`/`.csv` filenames while preserving full headings and folder tags.

---

## §7. Broad Menu of Next-Wave Tools & Connectors We Can Add

| Candidate Tool / Connector | What It Does | Effort | Value | Priority vs. Productivity | Recommended Timing |
|---|---|---|---|---|---|
| **1. Notion API Live Two-Way Sync** | Pulls Notion databases/pages incrementally via API (replacing manual ZIP exports) into `notes_vault/` and writes back `cve1_hash`, `zenodo_doi`, and `status` properties. | Medium | High | **Both** *(zero-friction capture + live priority timestamps)* | Right after `note_intake.mjs` stabilizes. |
| **2. Software Heritage (`SWHID`) Permanent Archiving** | Submits repo snapshots to the SWH Save Code Now API and logs intrinsic `swh:1:dir:` / `swh:1:rev:` IDs alongside Zenodo DOIs (independent third-party permanent code archive). | Low | High | **Priority** *(independent non-GitHub/non-Zenodo code proof)* | **Quick win** — wire directly into `provenance-release.yml`. |
| **3. Sigstore `cosign` Keyless OIDC Signatures** | Signs `PROVENANCE_MANIFEST.json` & release tarballs in GitHub Actions using ephemeral OIDC certs logged to immutable Rekor transparency log (`.sig` + `.bundle`). | Low | High | **Priority** *(cryptographic CI identity tied to GitHub + Rekor)* | **Quick win** alongside `.tsr` and `.ots`. |
| **4. ORCID + OSF / arXiv Preprint Packager** | Binds verified ORCID into `CITATION.cff`/`.zenodo.json` and compiles clean PDF/LaTeX/Markdown preprint bundles from `WHERE_WE_ARE.md` + `exploring_related_math/` for OSF/arXiv. | Medium | High | **Priority** *(academic citability & discoverability)* | When preparing formal paper / benchmark report (`PIN-07`/`PARK-09` solved). |
| **5. Cross-Repo Hermione Search CLI (`search_vault.mjs`)** | Queries across `invariant-vector-chess`, `eidola-unified_ag`, `constraint-first-theory`, `worldbuilding_maps`, `notes_vault/`, and `PARKED_AND_PINNED.md` via FTS5 Clerk + Intron Cortex (`/eidola/bag/find`). | Low–Med | Very High | **Productivity** *(instant recall across all repos & messy notes)* | **High-leverage multiplier** right after `note_intake.mjs`. |
| **6. Kaggle API 1-Click Submitter & Receipt Verifier** | Packages `notree_core/` + adapters (e.g., ConnectX, 64 KiB Chess), enforces regime stamps (`[CORE · 0-TREE]` vs `[HYBRID]`), submits via `kaggle` CLI, and saves signed `notree-bench-receipt/1` outputs. | Medium | Very High | **Productivity + Credibility** *(external public leaderboard proof)* | Next when starting `notree_core/adapters/` (`PIN-08` / Kaggle roadmap). |
| **7. Obsidian Local Markdown Graph Mirror** | Generates a lightweight `.obsidian/` config + symlinked/synced vault view over `docs/`, `exploring_related_math/`, `PARKED_AND_PINNED.md`, and `notes_vault/` color-coded by Regime Stamp. | Low | Medium–High | **Productivity** *(visual thought graph for Alexdere)* | Optional anytime once `notes_vault/` accumulates 20+ notes. |
| **8. Automated Public/Private Split CI Gate** | Pre-push hook + GitHub Action verifying `release_and_split.mjs --audit-license`, blocking non-allowlisted files or leaked weights/tokens, and checking `PUBLIC_SPLIT_ATTESTATION.json` validity. | Low–Med | Very High | **Priority** *(prevents accidental leaks on dual-repo setups)* | Mandatory before first real `--public-export` commercial/pro split. |

### Suggested Next Sequence
1. **Immediate Priority Hardeners (Low Effort):** Add **Software Heritage `SWHID`** + **Sigstore `cosign`** steps to `.github/workflows/provenance-release.yml` and build `release_and_split.mjs` + `drive_vault_sync.mjs`.
2. **Daily Thinking Velocity:** Build `note_intake.mjs` + **`search_vault.mjs`** over `notes_vault/` + Hermione Bag so voice memos, Notion notes, and all 4 Zenodo-backed repos search as one brain.
3. **External Proof & Splits:** Stand up the **Public/Private Split CI Gate** before launching any private Pro companion repo, and use the **Kaggle Submitter + Receipt Verifier** to publish reproducible `0-Tree` vs `Hybrid` Pareto leaderboards.
