# Invariant Vector Chess — Zero-Assumption Cellular Chess, Precedent Explorer, UCI/Bot Bridge, Living Audio & Hex Lab

An open research monorepo exploring **chess as homeostasis of a canonical $\mathbb{Z}_2$-equivariant cellular vector field** on a bounded-yet-infinite quotient space — preserved with full provenance from the original `Chess Hobby Projects` brainstorming doc (`v0`) through the repaired **684-parameter zero-assumption core (`v1`)** and **5 isolated branch ecosystems**.

Start here: **[PROVENANCE.md](./PROVENANCE.md)** · **[Why We Changed `v0` → `v1`](./versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md)** · **[Branches Index](./branches/README.md)**

---

## Repository Map

| Path | Git Ref | What's Inside | Key Verified Metric |
|---|---|---|---|
| [`versions/v0_original_google_doc/`](./versions/v0_original_google_doc/README.md) | `v0.0-original-doc` | Verbatim original HTML/PyTorch drafts + full Google Doc export + [WHY_WE_CHANGED_IT.md](./versions/v0_original_google_doc/WHY_WE_CHANGED_IT.md) | Caught inverted loss sign (`train_nca_all4.py:236-239`), 5 LaTeX JS corruptions, 662/664 dead CPU weights |
| [`versions/v1_invariant_vector_core/`](./versions/v1_invariant_vector_core/README.md) | `v1.0-invariant-core` | 684p Canonical Invariant Vector Automaton, C++20 140-gen arena, Spectral-Hodge proofs, quotient codec, WebGPU/CPU app, `js13k` zip | Flat `g=0.825` → **`P<N<B<R<Q`**, `204–196–0` (0 losses), `ρ=0.163`, **`8,233 / 13,312 B`** zip |
| [`branches/01_precedent_and_novelty_explorer/`](./branches/01_precedent_and_novelty_explorer/README.md) | `branch/01-precedent-explorer` | CC0 ECO (`3,865` openings), `18` masterpieces, Polyglot `.bin`, live Lichess OTB Masters & 7-piece Syzygy APIs, optional `LICHESS_API_TOKEN`, browser explorer | Zero-assumption Champion plays **`42.2%` (`1ply`)** of moves in real OTB Master games, incl. 4 textbook moves in `C80` Ruy Lopez |
| [`branches/02_uci_and_lichess_bot_bridge/`](./branches/02_uci_and_lichess_bot_bridge/README.md) | `branch/02-uci-lichess-bot` | Native C++20 UCI engine + zero-build Node.js UCI wrapper (CuteChess, En Croissant, Arena) + Lichess Bot NDJSON bridge (`--self-test`) | `perft(4)=197,281` (`25 ms`), **`2.23 ms`** `1ply`, **`10.31 ms`** `2ply`, solves M1/M2, mock-Lichess E2E PASS |
| [`branches/03_quotient_url_and_living_audio_lab/`](./branches/03_quotient_url_and_living_audio_lab/README.md) | `branch/03-quotient-url-audio` | Lossless `BigInt` `#q=` URL codec, zero-sample WebAudio Hodge-curl/lesion synth, 4 masterpiece replays, `js13k` Deluxe build | **100/100** lossless (`20.39 chars`, `3.63×` vs FEN), **`11,543 / 13,312 B`** Deluxe zip with synth + URL codec |
| [`branches/04_hodge_laplacian_and_pn_hybrid_lab/`](./branches/04_hodge_laplacian_and_pn_hybrid_lab/README.md) | `branch/04-hodge-tactical-hybrid` | Exact discrete Hodge decomposition + **Curl-Triggered Selective Horizon Extension** (2→4 ply) + 24-position tactical SVG microscope | **`20/24` (`83.3%`)** vs `16/24` (`2ply`), saving **`82.03%`** of nodes (`5.5×` faster) vs Full 3-Ply Brute |
| [`branches/05_cross_topology_hex_invariant_lab/`](./branches/05_cross_topology_hex_invariant_lab/README.md) | `branch/05-cross-topology-hex` | 509p zero-assumption $7\times 7$ Hex cellular organism, 80-gen C++20 evolution, 200-game tournament, playable Hex lab | Converges to same band (`leak=0.274` vs Chess `0.263`, `ρ=0.270`), **`86.0%` (`+315 Elo`)** vs random |

---

## Core Scientific Highlights
1. **Piece Hierarchy Emerges Without Priors:** Initializing all pieces equal (`g = 0.825`), survival + coherence alone drives strictly monotonic `P < N < B < R < Q` in both intrinsic charges (`1.00 : 1.14 : 1.44 : 1.61 : 1.95` at Gen 70; `1.00 : 1.44 : 1.63 : 2.22 : 2.33` at Gen 140) and counterfactual single-piece lesions (`+0.707 → +1.337`).
2. **Spontaneous Intersection with Human Grandmaster Theory:** Without seeing a single human game, the Champion enters named ECO openings (`B00`, `C00`, `C10`, `C20`, `C25`, `A40`, `A13`, `A04`, `C80`) and plays **4 consecutive textbook Master moves in the Open Ruy Lopez (`C80`)** matching Caruana–Carlsen (2020) and Carlsen–Nakamura (2025) before deviating on `7...Nxf2[TN]`.
3. **Cross-Topology Universality (Chess ↔ Hex):** Moving from $8\times 8$ non-Euclidean ray holonomy (Chess, 684p) to a $7\times 7$ planar 6-regular percolation lattice (Hex, 509p), evolution converges to nearly the exact same contractive leak constant (`0.263` vs `0.274`), exact `0.0` $\mathbb{Z}_2$ symmetry error, and strong `+85` to `+127` Elo 2-ply amplification.
4. **Radical Footprint Density:** The entire game, WebGPU `@workgroup_size(8,8,1)` shader, bit-exact CPU 684p NCA, Champion genome, procedural WebAudio synth, and lossless combinatorial `#q=` URL codec fit inside **`11,543` bytes zipped** (`86.7%` of the `js13kGames` limit).

---

## Quickstart & Full Verification

Run the unified monorepo gate (requires only **Node.js 22**, **Python 3.12 stdlib**, and **`g++ 13+`** for native C++20 tests):

```bash
node verify_monorepo.mjs
```

### Play & Explore Directly in Your Browser (Zero Build, Offline-Ready)
- **Precedent & Theoretical Novelty Explorer:** open `branches/01_precedent_and_novelty_explorer/precedent_explorer_app.html`
- **Living WebAudio Sonification & `#q=` URL Lab:** open `branches/03_quotient_url_and_living_audio_lab/living_sonification_lab.html`
- **Hodge-Curl Tactical Microscope (24 Suites):** open `branches/04_hodge_laplacian_and_pn_hybrid_lab/hodge_tactical_inspector.html`
- **Cross-Topology $7\times 7$ Hex Organism Lab:** open `branches/05_cross_topology_hex_invariant_lab/hex_invariant_lab.html`
- **Core `v1` WebGPU/CPU Engine:** open `versions/v1_invariant_vector_core/dist/invariant_nca_chess.html`

### Plug Into Chess GUIs or Lichess
```bash
# Zero-build UCI engine (En Croissant, CuteChess, Arena, LucasChess)
node branches/02_uci_and_lichess_bot_bridge/uci_invariant_engine.mjs

# Native C++20 UCI engine (~10ms 2-ply)
g++ -std=c++20 -O3 -march=native branches/02_uci_and_lichess_bot_bridge/uci_coherent_engine.cpp -o branches/02_uci_and_lichess_bot_bridge/uci_coherent_engine

# Live Lichess Bot (requires BOT account token)
LICHESS_BOT_TOKEN=lip_xxx node branches/02_uci_and_lichess_bot_bridge/lichess_bot_bridge.mjs --mode 2ply
```

### Check Precedent for Any Position / PGN / Polyglot Book
```bash
node branches/01_precedent_and_novelty_explorer/precedent_cli.mjs \
  --moves "e4 e5 Nf3 d6" \
  --pgn branches/01_precedent_and_novelty_explorer/data/classic_masterpieces.pgn \
  --offline
```

*(Note: Lichess's `explorer.lichess.ovh/masters` and `tablebase.lichess.ovh/standard` APIs work unauthenticated with CORS `*`; the 5-billion-game human pool `explorer.lichess.ovh/lichess` requires an optional `LICHESS_API_TOKEN`.)*
