# Portable Provenance & Dual-Licensing Kit (`tools/provenance_kit/`)

A **zero-dependency Node.js 22** kit to stamp any GitHub repository with:
- Verbatim **`LICENSE`** (`AGPL-3.0-or-later`, recognized by GitHub & Zenodo)
- **`COMMERCIAL_LICENSE.md`** (dual-license policy: free under AGPLv3, separate license for closed-source commercial use)
- **`NOTICE`** (copyright, SPDX, original concept attribution)
- **`CITATION.cff`** (CFF 1.2.0 — activates GitHub's *"Cite this repository"* button)
- **`.zenodo.json`** (automatic **Zenodo DOI** metadata on GitHub Releases)
- **`PROVENANCE_MANIFEST.json`** (deterministic **`CVE/1` canonical SHA-256** inventory of every file)
- **`.github/workflows/provenance-release.yml`** (auto-verifies manifest, computes `SHA256SUMS.txt`, requests **RFC-3161 FreeTSA `.tsr`** and **OpenTimestamps Bitcoin-anchored `.ots`** proofs, and attaches them to GitHub Releases)

---

## 1. Apply to Any Other GitHub Repo (1 Command)

From anywhere on your machine, point `--repo` at another cloned repository:

```bash
node /path/to/invariant-vector-chess/tools/provenance_kit/stamp_repo.mjs \
  --init \
  --repo /path/to/your-other-repo \
  --title "Your Project Title" \
  --description "One-sentence summary of what the project introduces." \
  --author "Alexdere" \
  --version "0.1.0"
```

The command copies self-contained `tools/provenance_kit/{cve1_hash.mjs,stamp_repo.mjs}` into the target repo too, so it works independently afterward. Existing files are never overwritten unless you pass `--force`.

Refresh or verify at any time:

```bash
# Re-stamp after edits (run BEFORE committing)
node tools/provenance_kit/stamp_repo.mjs

# Verify every file byte-for-byte against PROVENANCE_MANIFEST.json
node tools/provenance_kit/stamp_repo.mjs --verify
```

---

## 2. One-Time Zenodo DOI Connection (2 Minutes)

Zenodo (CERN-backed) gives every GitHub Release a permanent archival snapshot and a citable **DOI** (`10.5281/zenodo.xxxxxxx`).

1. Visit **https://zenodo.org/account/settings/github/** and sign in with GitHub (`Alexdere`).
2. Flip the toggle **ON** for `invariant-vector-chess` (and any other repo you want archived).
3. **Then** push a release tag (e.g., `git tag v3.2.0 && git push origin v3.2.0`) or click **Publish release** on GitHub.
   - *Important:* Zenodo only mints DOIs for releases published **after** the toggle is turned ON.
4. Once Zenodo shows your DOI, uncomment `doi: "10.5281/zenodo.XXXXXXX"` in `CITATION.cff` and optionally add the Zenodo badge to your `README.md`.

---

## 3. What `.github/workflows/provenance-release.yml` Automates

Whenever you push a tag matching `v*`:
1. Verifies `PROVENANCE_MANIFEST.json` against the checked-out tree (`--verify` hard gate).
2. Writes `SHA256SUMS.txt` covering the manifest and license/citation files.
3. Requests an **RFC-3161 trusted timestamp** from FreeTSA (`PROVENANCE_MANIFEST.json.tsq` + `.tsr`) *(non-blocking if TSA is down)*.
4. Stamps an **OpenTimestamps Bitcoin-anchored proof** (`PROVENANCE_MANIFEST.json.ots`) *(non-blocking if network/calendar is down)*.
5. Publishes/uploads all receipts onto the GitHub Release, which also triggers Zenodo archival automatically.

---

## 4. Manual Offline Verification Commands

Verify the manifest locally:
```bash
node tools/provenance_kit/stamp_repo.mjs --verify
```

Verify an RFC-3161 FreeTSA receipt (download `cacert.pem` and `tsa.crt` from https://freetsa.org/index_en.php):
```bash
openssl ts -verify \
  -data PROVENANCE_MANIFEST.json \
  -in PROVENANCE_MANIFEST.json.tsr \
  -CAfile cacert.pem \
  -untrusted tsa.crt
```

Upgrade / verify an OpenTimestamps receipt once confirmed on Bitcoin:
```bash
ots upgrade PROVENANCE_MANIFEST.json.ots
ots verify PROVENANCE_MANIFEST.json.ots
```

---

## 5. Account-Wide GitHub Audit & Batch Rollout

Use `batch_github_provenance.mjs` (requires `gh` CLI signed in and `git`) to inspect every repository under your GitHub account or apply the full provenance stack in one shot:

```bash
# Audit every repo on your GitHub account (default mode, read-only)
node tools/provenance_kit/batch_github_provenance.mjs --owner Alexdere --audit

# Dry-run on specific repos (no push)
node tools/provenance_kit/batch_github_provenance.mjs \
  --apply --owner Alexdere --repos repo1,repo2

# Commit + push + tag v0.1.0 (triggers Actions + Zenodo DOI)
node tools/provenance_kit/batch_github_provenance.mjs \
  --apply --owner Alexdere --repos repo1,repo2 --push --tag v0.1.0

# Commit + push + tag every non-empty, non-archived unlicensed repo
node tools/provenance_kit/batch_github_provenance.mjs \
  --apply --owner Alexdere --all-unlicensed --push --tag v0.1.0
```

Existing `LICENSE` and `CONTRIBUTING.md` files are never overwritten unless `--force` is passed. New repos also receive a dual-licensing inbound contribution grant in `CONTRIBUTING.md` so future PRs preserve dual-licensing/relicensing flexibility. Empty and archived repositories are skipped automatically.

---

## 6. Lifecycle, Public/Private Splits, Notes Intake & Drive Vault

```bash
# Audit dual-license triangle consistency (LICENSE, COMMERCIAL_LICENSE, NOTICE, CONTRIBUTING, CFF, .zenodo.json)
node tools/provenance_kit/release_and_split.mjs --audit-license [--repo .]

# Bump version or switch license cleanly (appends to RELEASE_LEDGER.json)
node tools/provenance_kit/release_and_split.mjs --bump --version 3.3.0 [--license MIT] [--repo .]

# Safe Public-Concept export with private_upstream_cve1_commitment attestation
node tools/provenance_kit/release_and_split.mjs --public-export --repo /path/to/private --spec split.json --out /path/to/public

# Append-only random note / Notion export intake -> notes_vault/
node tools/provenance_kit/note_intake.mjs --add --title "Idea" --text "..." [--tags "core"]
node tools/provenance_kit/note_intake.mjs --import-notion --path /path/to/notion-export

# Strict NO-DELETE doc inventory (including v0 historical docs) & Google Drive Master Vault sync
node tools/provenance_kit/drive_vault_sync.mjs --inventory-docs [--repo .]
node tools/provenance_kit/drive_vault_sync.mjs --sync-drive [--vault-name Alexdere_Master_Research_Vault]
```

