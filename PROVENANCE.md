# Full Repository Provenance & Lineage (`v0` → `v1` → `branches/*`)

Every step from the original brainstorming document to the verified zero-assumption cellular engine, open-source precedent study, UCI/Bot bridge, living WebAudio lab, Hodge-curl hybrid, and cross-topology Hex proof is preserved here with explicit folder and git-branch separation.

```text
Google Doc: "Chess Hobby Projects" (read-only export)
   │
   ▼
versions/v0_original_google_doc/   [tag: v0.0-original-doc]
   │  • Verbatim extracts: nca_chess_v1.html, train_nca_all4.py, nca_chess_v2.html
   │  • Forensic postmortem: WHY_WE_CHANGED_IT.md
   │    (inverted PyTorch loss, 5 LaTeX JS corruptions, dead CPU weights,
   │     MAX_BOARDS=2048 truncation, smuggled VALS/centerBias priors)
   ▼
versions/v1_invariant_vector_core/ [tag: v1.0-invariant-core]
   │  • 684-param Canonical Z2-Equivariant Invariant Vector Automaton
   │  • Perft-verified C++20 evolution (140 gens, flat g=0.825 prior -> P<N<B<R<Q)
   │  • Spectral-Hodge proofs, 115.1-bit lossless quotient codec, 8,233B js13k zip
   │  • Exact shared contract: CHAMPION_B64 (684 signed int8 bytes / 912 B64 chars)
   │
   ├── branches/01_precedent_and_novelty_explorer/   [branch/01-precedent-explorer]
   │     3,865 CC0 ECO openings + 18 masterpieces + Polyglot .bin + Lichess Masters/Syzygy
   │
   ├── branches/02_uci_and_lichess_bot_bridge/       [branch/02-uci-lichess-bot]
   │     Native C++20 UCI (2.2ms 1ply / 10.3ms 2ply) + Node UCI + Lichess Bot daemon
   │
   ├── branches/03_quotient_url_and_living_audio_lab/ [branch/03-quotient-url-audio]
   │     Lossless BigInt #q= URL codec (20.4 chars) + WebAudio synth + 11,543B js13k Deluxe
   │
   ├── branches/04_hodge_laplacian_and_pn_hybrid_lab/ [branch/04-hodge-tactical-hybrid]
   │     Curl-triggered selective 2→4 ply hybrid (83.3% vs 66.7%, 82.0% fewer nodes vs 3ply)
   │
   └── branches/05_cross_topology_hex_invariant_lab/ [branch/05-cross-topology-hex]
         509p zero-assumption 7×7 Hex organism (leak=0.274, ρ=0.270, 86% vs random)
```

## Provenance Rules
1. **Immutable History:** `versions/v0_original_google_doc/` and `versions/v1_invariant_vector_core/` are frozen archives.
2. **One Folder Per Branch:** Every new tool, API connector, app, or domain experiment lives in its own isolated folder under `branches/` with its own `README.md`, tests, and reproducible outputs.
3. **Single Genome Contract:** Chess branches reuse the exact 684-parameter quantized Champion (`versions/v1_invariant_vector_core/arena/champion_genome.json`), ensuring apples-to-apples comparisons across WebGPU, CPU JS, C++20 UCI, precedent studies, and tactical benchmarks.
4. **No Smuggled Priors:** Neither `v1` nor `05_cross_topology_hex_invariant_lab` uses hardcoded piece values, PSTs, `centerBias`, or human opening books during evolution.
5. **Reproducible Gates:** Run `node verify_monorepo.mjs` to validate every test suite, JSON artifact, HTML inline script, and repository cleanliness rule (zero stray binaries or `__pycache__`).
