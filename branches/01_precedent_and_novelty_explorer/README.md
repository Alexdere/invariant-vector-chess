# Precedent & Novelty Explorer (`01_precedent_and_novelty_explorer`)

Connects the 684-parameter Z₂-equivariant **Invariant Vector Chess** champion (`CHAMPION_B64`) — and any FEN, move sequence, PGN archive, or Polyglot `.bin` opening book — to **5 real-world chess precedent and ground-truth sources**.

Zero npm dependencies (Node.js 22 native `fetch`, `fs`, `vm`, and Python 3.12 stdlib).

## The 5 Precedent & Truth Sources

| # | Source | Endpoint / File | Auth | Purpose |
|---|--------|-----------------|------|---------|
| 1 | **Offline CC0 ECO Opening Index** | `data/eco_openings_cc0.json` (built from `lichess-org/chess-openings` `a.tsv..e.tsv`, `CC0-1.0`) | None | Exact 4-field EPD lookup + last-known ECO ancestor (**3,865** Perft-verified openings, **0** parse errors). |
| 2 | **Local PGN & Polyglot (`.bin`) Indexer** | `--pgn <file>`, `--polyglot <file>` (includes `data/classic_masterpieces.pgn`, 18 verified games) | None | Multi-game PGN → 4-field EPD index (`[white, black, year, event, result, nextMove]`), plus standard 16-byte big-endian Polyglot reader using the **exact official 781-constant Polyglot `Random64` Zobrist table** (incl. en-passant & king-captures-rook castling quirks). |
| 3 | **Live Lichess OTB Masters API** | `https://explorer.lichess.ovh/masters` (CORS `*`) | None | ~3M historical OTB Master/GM games. Polite `>=380ms` rate-limiting, disk cache (`data/.api_cache.json`), `429` retry backoff. Requests `moves=40` to avoid false novelties from truncation, cites GM games with `https://lichess.org/{id}`, and flags **`MASTER THEORETICAL NOVELTY (TN)`**. |
| 4 | **Live 7-Piece Syzygy Tablebase** | `https://tablebase.lichess.ovh/standard` | None | Exact endgame truth whenever total pieces `<= 7` (`category`, `DTZ`, `DTM`, best move, and optimality check). Note: Lichess reports candidate move `category` from the *opponent's* perspective after the move. |
| 5 | **Lichess Billions Human/Player Explorer** | `https://explorer.lichess.ovh/lichess` & `/player` | Optional Bearer token | Enabled via `LICHESS_API_TOKEN` env var, `--token`, or UI password field (never persisted to disk/repo). Cleanly skipped when unset (zero 401 spam). |

## Files

- `build_eco_index.py` — Pure Python 3.12 stdlib builder + Perft-verified (`20, 400, 8902`) chess & SAN parser. Generates `data/eco_openings_cc0.json` (758.2 KiB, 3,865 openings, 0 errors).
- `data/eco_openings_cc0.json` — Offline CC0-1.0 ECO index keyed by 4-field EPD.
- `data/classic_masterpieces.pgn` — 18 verified public-domain historical games (Morphy Opera Game 1858, Anderssen Immortal 1851, Evergreen 1852, Capablanca–Marshall 1918, Byrne–Fischer 1956, Rotlewi–Rubinstein 1907, Reti–Tartakower 1910, Kasparov–Topalov 1999, Karpov–Kasparov 1985 G16, Deep Blue–Kasparov 1997 G6, Lasker–Thomas 1912, Legal's Mate, Fool's Mate, Scholar's Mate, Paulsen–Morphy 1857, Steinitz–von Bardeleben 1895, Botvinnik–Capablanca 1938, Polish Immortal 1929).
- `precedent_engine.mjs` — Shared zero-dependency ES module (exact 684p CPU NCA, Perft-verified chess core, all 5 sources, polite HTTP client).
- `precedent_cli.mjs` — CLI tool for single-position lookups and live Champion traces.
- `run_precedent_study.mjs` — Runs `CHAMPION_B64` in both `1ply` and `2ply` modes across 9 scenarios (startpos, Black vs `e4`/`d4`/`c4`/`Nf3`, and 4 classic book positions) and saves `data/champion_precedent_study.json`.
- `data/champion_precedent_study.json` — Real empirical study results (87/87 plies queried, 0 skipped, 0 `429` retries, 56 unique live HTTP calls).
- `precedent_explorer_app.html` — Standalone zero-dependency browser app (178.4 KiB) combining the 684p board + 5-mode field heatmaps + counterfactual lesion click inspector + live 5-source precedent panel + drag-and-drop `.pgn` / `.bin` / full ECO `.json` loader + embedded real `champion_precedent_study.json` trace replayer + 383-entry curated offline ECO subset.
- `test_precedent.mjs` — Automated Node.js test suite (8 tests).

## Quickstart & CLI Examples

Rebuild the CC0 ECO index (without leaving `__pycache__`):
```bash
python3 -B build_eco_index.py
```

Query a position offline against CC0 ECO + Classic Masterpieces PGN:
```bash
node precedent_cli.mjs --moves "e4 e5 Nf3 d6" --offline --pgn data/classic_masterpieces.pgn
```

Query a 3-piece endgame with live 7-piece Syzygy truth:
```bash
node precedent_cli.mjs --fen "8/8/8/8/8/4K3/4P3/4k3 w - - 0 1"
```

Trace the Zero-Assumption Champion against live Lichess Masters:
```bash
node precedent_cli.mjs --trace-champion --mode 2ply --max-plies 8
```

Query a Polyglot `.bin` opening book (and/or optional Lichess human pool):
```bash
node precedent_cli.mjs --moves "e4 e5" --polyglot /path/to/book.bin --token "$LICHESS_API_TOKEN"
```

Re-run the empirical Champion study (uses `data/.api_cache.json` to stay polite):
```bash
node run_precedent_study.mjs
```

Run the test suite:
```bash
node test_precedent.mjs
```

## Empirical Findings (`data/champion_precedent_study.json`)

Measured directly on the C++20 Zero-Assumption Champion (`CHAMPION_B64`, 912 ASCII chars, zero opening book, zero hardcoded piece values, zero center bias) against `explorer.lichess.ovh/masters` (`moves=40`) and the offline CC0 ECO index (**87/87 plies queried, 0 skipped, 0 `429` retries, 56 total unique HTTP calls**):

| Metric | Champion `1ply` | Champion `2ply` |
|--------|-----------------|-----------------|
| Queried plies | 45 | 42 |
| Moves seen in real OTB Master games | **19 / 45 (42.22%)** | **16 / 42 (38.10%)** |
| Opening-line moves in OTB Masters (`seed <= 1`) | **44.44%** | **40.00%** |
| Mean opening ply at `MASTER THEORETICAL NOVELTY (TN)` | **4.20** | **3.80** |
| Mean book continuation plies before `TN` | **2.75** | **2.50** |
| Mean total ply at `TN` (all 9 scenarios) | **6.89** | **6.56** |
| Cited GM game entries saved | 24 | 23 |

### Named ECO Openings Entered Spontaneously
- **`1ply`**: `B00: King's Pawn Game`, `C00: French Defense`, `C00: French Defense: Queen's Knight`, `B00: Nimzowitsch Defense: French Connection`, `A40: Horwitz Defense`, `A13: English Opening: Agincourt Defense`, `A04: Zukertort Opening: Queen's Gambit Invitation`, `C80: Ruy Lopez: Open`, `C10: French Defense: Rubinstein Variation`.
- **`2ply`**: `A00: Van't Kruijs Opening`, `C20: King's Pawn Game`, `C25: Vienna Game`, `C25: Vienna Game: Max Lange Defense`, `A40: Horwitz Defense`, `A13: English Opening: Agincourt Defense`, `A04: Zukertort Opening: Queen's Gambit Invitation`, `C80: Ruy Lopez: Open`, `C10: French Defense: Rubinstein Variation`.

### Notable Real Lines & GM Citations
- **Ruy Lopez Continuation (both `1ply` & `2ply`)**: plays **4 consecutive textbook Master moves** (`5...Nxe4 6.Bxc6 dxc6 7.Nxe5`, entering `C80: Ruy Lopez: Open`) before deviating on ply 14 with `7...Nxf2[TN]`. Top cited GM game at ply 10: **Caruana, Fabiano (2835) vs Carlsen, Magnus (2863), 2020** (`https://lichess.org/91pLjvXB`).
- **Startpos (`1ply`)**: `1.e4 e6 2.Nc3 Nc6[TN]`, cited top game: **Carlsen, M. (2839) vs Nakamura, Hi (2816), 2025** (`https://lichess.org/dfYKaW8J`).
- **French Defense (`1ply`)**: `3...dxe4 4.Nxe4 Qxd4[TN]` (`C10: French Defense: Rubinstein Variation`).
- **Black vs `1.d4` (`1ply`)**: 4 consecutive Master moves (`1...e6 2.e4 Nc6 3.Nc3 Nxd4[TN]`, `A40: Horwitz Defense`).
