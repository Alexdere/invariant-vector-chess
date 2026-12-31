# Invariant-Vector-NCA 1.0 — UCI Engine & Lichess Bot Bridge

Native C++20 and zero-build Node.js 22 UCI chess engine embedding the **684-parameter Zero-Assumption Coherent $\mathbb{Z}_2$ Invariant Vector Automaton** (`CHAMPION_B64`), paired with a zero-dependency **Lichess Bot API NDJSON streaming daemon**.

## Files

| File | Description |
| --- | --- |
| `uci_coherent_engine.cpp` | Self-contained, portable C++20 UCI engine (AVX2+FMA fast path with portable scalar fallback, zero external deps). |
| `uci_invariant_engine.mjs` | Zero-build Node.js 22 UCI engine. Proxies to `./uci_coherent_engine` (or `$UCI_NATIVE_BIN`) when present; falls back to the exact 684-param JS CPU NCA (or force with `--js-only`). |
| `lichess_bot_bridge.mjs` | Zero-dependency Node.js 22 Lichess Bot API NDJSON streaming daemon with `--self-test` in-process mock server. |
| `test_uci.mjs` | Automated compile, warning, Perft, tactical mate, latency, genome-swap, parity, and bridge self-test suite. |

## Build (Optional — Native Speed)

```bash
g++ -std=c++20 -O3 -march=native -Wall -Wextra uci_coherent_engine.cpp -o uci_coherent_engine
```

No compiler is required to run `node uci_invariant_engine.mjs` directly on Windows, macOS, or Linux.

> Note: Keep compiled binaries out of git commits (or compile to `/tmp`).

## UCI Protocol & Options

`uci` identifies:

- `id name Invariant-Vector-NCA 1.0`
- `id author Alexdere`

| Option | Type | Default | Range / Values | Effect |
| --- | --- | --- | --- | --- |
| `Mode` | `combo` | `2ply` | `1ply`, `2ply`, `3ply-selective` | Search mode (3-ply selective extends top-6 moves + checks/captures). |
| `Ticks` | `spin` | `6` | `1`..`12` | Automaton settling iterations $K$. |
| `GenomeB64` | `string` | `<CHAMPION_B64>` | 912-char Base64 (684 INT8 bytes) | Live-swap automaton weights without recompiling. |
| `RepetitionPenalty` | `spin` | `40` | `0`..`500` | Centipawn penalty applied on repeated Zobrist positions. |

### Telemetry & Custom Commands

During `go`, the engine emits standard UCI `info depth ... seldepth ... nodes ... time ... nps ... score cp/mate ... pv ...` lines plus:

```text
info string trauma=2.3724 rho=0.1602 coh=0.0029 mode=2ply ticks=6
```

Interactive extensions:

- `d` — ASCII board plus live 8×8 **Trauma**, **Curl**, and **Coherence Residual** maps.
- `eval` — Full scalar telemetry (`trauma`, `cp`, `rho`, `coh`, `spatial_var`, `center_norm`, `corner_norm`, `leak`, `xray`, `g=[P,N,B,R,Q,K]`).
- `perft <d>` — Divide + total node count and elapsed milliseconds.

## GUI Setup

### CuteChess

1. **Tools → Settings → Engines → Add**
2. **Command**: `/path/to/uci_coherent_engine` (or `node` with **Arguments**: `/path/to/uci_invariant_engine.mjs`)
3. **Protocol**: `UCI`
4. Configure `Mode` (`1ply` / `2ply` / `3ply-selective`), `Ticks`, `GenomeB64`, or `RepetitionPenalty` in **Engine Options**.

### En Croissant

1. **Engines → Add New → Local Engine**
2. Select `/path/to/uci_coherent_engine` (or a wrapper script invoking `node /path/to/uci_invariant_engine.mjs`).
3. Keep default UCI protocol; optionally duplicate the engine entry with different `Mode` / `GenomeB64` values to analyze multiple evolved genomes side by side.

### fastchess Elo Calibration Matches

Example color-balanced gauntlet comparing `3ply-selective` vs `2ply` vs `1ply` (or against a reference engine):

```bash
fastchess \
  -engine cmd=./uci_coherent_engine name=NCA-3ply option.Mode=3ply-selective \
  -engine cmd=./uci_coherent_engine name=NCA-2ply option.Mode=2ply \
  -engine cmd=./uci_coherent_engine name=NCA-1ply option.Mode=1ply \
  -each tc=10+0.1 \
  -rounds 100 -repeat -concurrency 4 \
  -pgnout nca_calibration.pgn
```

To test a newly evolved quantized genome against the embedded Champion:

```bash
fastchess \
  -engine cmd=./uci_coherent_engine name=Candidate "option.GenomeB64=<912_CHAR_B64>" \
  -engine cmd=./uci_coherent_engine name=Champion \
  -each tc=10+0.1 -rounds 100 -repeat -concurrency 4
```

## Lichess Bot Deployment

1. Create a **new** Lichess account (with 0 games played) and upgrade it to a BOT account via the Lichess API (`POST /api/bot/account/upgrade`).
2. Generate a Personal Access Token with the `bot:play` scope.
3. Export the token via environment variable (**never hardcode tokens in code**):

```bash
export LICHESS_BOT_TOKEN="lip_your_token_here"
node lichess_bot_bridge.mjs \
  --engine ./uci_coherent_engine \
  --mode 2ply \
  --speeds bullet,blitz,rapid,classical \
  --rated any \
  --max-games 1 \
  --announce true
```

CLI options:

- `--base-url URL` — API base URL (default: `https://lichess.org`)
- `--engine PATH` — Native binary or `.mjs` engine path (default: `./uci_invariant_engine.mjs`)
- `--js-only` — Pass `--js-only` when running the `.mjs` engine
- `--mode MODE` — `1ply | 2ply | 3ply-selective` (default: `2ply`)
- `--speeds LIST` — Comma-separated time-control speeds (default: `bullet,blitz,rapid,classical`)
- `--rated true|false|any` — Filter rated vs casual challenges (default: `any`)
- `--max-games N` — Max concurrent games (default: `1`)
- `--announce true|false` — Post live NCA telemetry (`trauma`, `rho`, `coh`, `mode`, `ticks`) in game chat on turn 1 (default: `true`)
- `--self-test` — Run an in-process ephemeral mock-Lichess NDJSON verification (no token or network needed)

## Verification & Measured Metrics

Run the full suite:

```bash
node test_uci.mjs
```

Measured results (`g++ 13.3.0`, Node.js `v22.23.5`):

- **Compile (`-std=c++20 -O3 -march=native -Wall -Wextra`)**: `0 errors, 0 warnings` (`12164.7 ms`)
- **Perft (startpos)**: `d1=20`, `d2=400`, `d3=8902`, `d4=197281` (`d4` in `25 ms`)
- **Opening search (`position startpos moves e2e4 e7e5 g1f3`, `go movetime 500`)**: `bestmove b8c6` (`info string trauma=2.3724 rho=0.1602 coh=0.0029 mode=2ply ticks=6`)
- **Mate-in-1 (`6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1`)**: `bestmove d1d8` (`score mate 1`)
- **Mate-in-2 (`2q3k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1`, `3ply-selective`)**: `bestmove e2e8` (`score mate 2`)
- **Native latency (3 benchmark positions)**:
  - `1ply`: avg **`2.23 ms`**, max `2.57 ms`
  - `2ply`: avg **`10.31 ms`**, max `13.29 ms`
  - `3ply-selective`: avg **`53.08 ms`**, max `64.37 ms`
- **`GenomeB64` swap** (`r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3`):
  - Champion: `trauma=2.252845` (`cp=-225`, `rho=0.160254`)
  - Flat Gen-0 (all zeros): `trauma=0.000001` (`cp=0`, `rho=0.103794`)
- **Pure-JS (`--js-only`) parity**:
  - JS `eval`: `trauma=2.241258` (`|Δ_cpp_js| = 0.011587`, matching the `atten < 0.06` tail vs `O(64)` ray sweep)
  - `position startpos` + `go depth 1`: legal `bestmove e2e3`
- **Lichess Bot Bridge `--self-test`**:
  - Native C++20 (`2ply`): `PASS` (`accepted=true`, `botMoves=[e7e5,b8c6,d7d5]`, `chatCount=1`)
  - Pure-JS (`1ply`, `--js-only`): `PASS` (`accepted=true`, `botMoves=[e7e6,b8c6,a8b8]`, `chatCount=1`)
