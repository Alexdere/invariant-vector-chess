# Dual-Licensing Policy — Open Source (`AGPL-3.0-or-later`) & Commercial License

This repository (`invariant-vector-chess`) is offered under a **dual-licensing model** maintained by **Alexdere** (`https://github.com/Alexdere`).

---

## 1. Open-Source & Non-Commercial License (Free) — `AGPL-3.0-or-later`

By default, all original code, weights, schemas, scripts, benchmarks, and documentation in this repository are licensed under the **GNU Affero General Public License, Version 3 or (at your option) any later version** (`SPDX-License-Identifier: AGPL-3.0-or-later`).

See the binding full license text in [`LICENSE`](./LICENSE).

In plain terms, under `AGPL-3.0-or-later`:
- You are **free** to use, study, modify, benchmark, fork, and redistribute this work (including for academic research, personal study, and non-commercial projects).
- **Strong copyleft (including network use / SaaS):** Any modified version, derivative work, or network-accessible service built on top of this code must also be distributed/made available in complete corresponding source form under `AGPL-3.0-or-later`.
- You must preserve all copyright notices, [`NOTICE`](./NOTICE), provenance references, and license notices.

*(Note: Individual third-party data files or referenced specifications—such as CC0 ECO opening datasets in `branches/01_precedent_and_novelty_explorer/data/`—retain their own upstream licenses where explicitly noted.)*

---

## 2. Commercial / Proprietary License Option

If you want to integrate, embed, redistribute, or operate this framework, its code, its evolved parameter weights, or its tooling inside a **closed-source, proprietary, or commercial product/service** without the source-disclosure obligations of `AGPL-3.0-or-later`, a **separate commercial license** is available directly from the author.

- **Rights holder:** Alexdere
- **Contact:** Via GitHub profile [`https://github.com/Alexdere`](https://github.com/Alexdere) (open an issue/discussion labeled `commercial-license` or contact through linked profile channels).

No rights beyond `AGPL-3.0-or-later` are granted unless a separate written commercial license agreement is executed.

---

## 3. Public Disclosure, Priority & Defensive Prior Art

This project intentionally publishes its architecture, mathematical framing, empirical benchmarks (including negative results and scoped walls), and deterministic cryptographic manifests openly:
- [`PROVENANCE_MANIFEST.json`](./PROVENANCE_MANIFEST.json) anchors the exact sorted file inventory using Eidola's domain-separated `CVE/1` SHA-256 hash (`content_cve1_root`).
- GitHub Releases archive milestone tags permanently and trigger optional **Zenodo DOI minting** ([`.zenodo.json`](./.zenodo.json)), **RFC-3161 trusted timestamps** (`.tsr`), and **OpenTimestamps Bitcoin-anchored proofs** (`.ots`) via [`.github/workflows/provenance-release.yml`](./.github/workflows/provenance-release.yml).

Open timestamped publication serves as **verifiable authorship lineage and defensive prior art**.

---

*Disclaimer: This document summarizes the repository's dual-licensing policy for clarity and is not legal advice. For open-source usage, [`LICENSE`](./LICENSE) is the legally binding text.*
