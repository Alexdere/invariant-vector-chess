# Quotient URL Codec, Living WebAudio Synth & `js13k` Deluxe Lab

Self-contained zero-dependency branch combining:
1. **`quotient_url_codec.mjs`** — Exact `BigInt` combinatorial quotient-stratum chess URL codec (Node.js 22 + modern browsers).
2. **`living_sonification_lab.html`** — Standalone interactive Invariant Vector NCA Chess workbench with 5 live vector-field overlays, `#q=` URL hash sync, 4 verified masterpiece replays, and a zero-sample procedural WebAudio synthesizer + live oscilloscope.
3. **`js13k_deluxe_build.py`** — Builder emitting `dist/js13k_deluxe.html`, `dist/js13k_deluxe.zip` (**11,543 bytes**, strictly `<= 13,312`), and `dist/deluxe_budget.json`, packing the full legal chess engine, WebGPU SRAM shader + bit-exact CPU 684p NCA, embedded Coherent Champion genome, 4 overlays, WebAudio Curl/Lesion synth, and cross-compatible `#q=` quotient URL sharing.
4. **`test_quotient_url.mjs`** — Automated verification suite (100/100 lossless round-trips, cross-compatibility across all 3 codec implementations, $\mathbb{Z}_2$ mirror canonicalization, 4 masterpiece checkmate proofs, `perft(1..3)`, `node:vm` syntax checks, template-corruption checks, and `js13k` zip limit assertion).

---

## 1. Quotient-Stratum Combinatorial URL Codec (`quotient_url_codec.mjs`)

Encodes any legal 4-field or 6-field FEN into a **100% self-delimiting** URL-safe Base64url token (no `=`, `+`, `/`, and zero length-prefix byte):

| Field | Bit Width | Description |
| :--- | :--- | :--- |
| Turn | `1` | `0` = White, `1` = Black |
| Castling | `1` or `5` | `0` if none; else `1` + 4-bit `(castling - 1)` in `0..14`. Active castling fixes home King/Rook squares for `0` placement bits! |
| Stratum Header | `1 + ceil(log2(wRad * bRad))` | Prefix-free `no_promo` vs `promo` valid material-count table conditioned on castling-fixed rook counts (`fwR`, `fbR` in `{0,1,2}`) |
| Placement | `ceil(log2(placeRadix))` | Exact `BigInt` multinomial ranking via `comb(n, k)`: white pawns on 48 interior squares (`ranks 2..7`), black pawns on remaining `48 - wP` interior squares, unfixed Kings, then R/N/B/Q via sequential `comb(empty, count)` |
| Conditional EP | `0` or `ceil(log2(k + 1))` | `0` bits when no structural double-pawn-push EP candidate exists; else index into valid structural EP files |

### $\mathbb{Z}_2$ Horizontal File-Mirror Canonicalization

- **Default (`canonicalMirror: false`)**: **Exact lossless** round-trip `decodeQuotientURLToFEN(encodeFENToQuotientURL(fen4)) === fen4`. Shared URLs never surprise users with a flipped board.
- **Optional (`canonicalMirror: true`)**: When `castling === 0`, `ep === -1`, and no pawn-only EP candidate exists (so encoder & decoder agree strictly from pawns + turn + castling before non-pawn pieces are placed), reflects the board horizontally (`f -> 7 - f`) so the White King lies on queenside files `{a,b,c,d}` — a fixed-point-free involution saving **exactly 1.00 bit/position** on eligible positions. Calling `decodeQuotientURLToFEN(token, { canonicalMirror: true })` returns the canonical $\mathbb{Z}_2$ orbit representative (either `fen4` or `mirrorFENHorizontal(fen4)`).
- **Optional (`strictEpCapture: true`)**: Requires an adjacent enemy pawn on the EP landing rank to preserve the EP square, saving EP bits on non-capturable double pushes.

### Exported API

- `encodeFENToQuotientURL(fen, options)` -> URL-safe Base64url string
- `decodeQuotientURLToFEN(token, options)` -> canonical 4-field FEN (`board turn castling ep`)
- `bitStatsForFEN(fen, options)` -> `{ fen4Chars, fen4Bits, tokenChars, exactBits, theoreticalBits, ratioVsFen4, turnBits, castlingBits, stratumHeaderBits, placementBits, epBits, noPromo, z2Eligible, z2Applied, epCandidates, epCaptureCandidates, epCaptureBitsSaved, token, fen4 }`
- `normalizeFEN4(fen)`, `mirrorFENHorizontal(fen)`, `canonicalizeFENZ2(fen)`

### Measured Compression (100-FEN Verification Suite)

Across startpos, Kiwipete, openings, en-passant positions, sharp midgames, endgames, multi-promotion positions, all 16 castling flag combinations (`0..15`), and seeded legal walks:

| Metric | Value |
| :--- | :--- |
| Exact lossless round-trips | **100 / 100** |
| Cross-compatible tokens (module / lab HTML / `js13k` Deluxe) | **100 / 100** |
| Mean exact bits | **116.57 bits** (min `29`, max `155`) |
| Stratum header / Placement / EP mean | `18.45` / `92.30` / `0.86` bits |
| Mean URL token length | **20.39 chars** (min `6`, max `27`) |
| Mean FEN-4 length | `52.93` chars (`423.4` bits) |
| Savings vs FEN-4 | **3.63× smaller** (`72.5%` bit reduction, `61.5%` URL char reduction) |
| Savings vs 265-bit mailbox | **2.27× smaller** (`56.0%` bit reduction) |
| $\mathbb{Z}_2$ mirror canonicalization (`13` eligible) | **1.00 bit/position saved** (`13` bits total) |

---

## 2. Living WebAudio Synthesizer (`living_sonification_lab.html`)

Zero-sample polyphonic WebAudio synthesis driven live by the 684-parameter NCA field observables, using smooth `setTargetAtTime` / `linearRampToValueAtTime` ramps to eliminate audio clicks:

| Field Observable | WebAudio Parameter Mapping |
| :--- | :--- |
| **Hodge Potential / Trauma Balance** | 3-voice warm chord drone root voicing (mapped to Pentatonic / Dorian / Lydian scale) & subtle `StereoPannerNode` pan |
| **Tactical Curl Energy** ($\|\nabla\times\Psi\|$) | FM modulation index (`fmMod -> fmGain -> carrier.frequency`) & beating suspended-interval voice (pins/forks audibly hum with tension) |
| **Lesion Spike** ($\Delta E$ on capture/check/click) | Resonant membrane sine pitch-drop + band-pass filtered white-noise transient burst scaled by emergent piece charge $g_{|p|}$, plus check bell chime |
| **Coherence Contraction** ($\rho$) | Master low-pass filter cutoff settle & `DelayNode` feedback tail |

Includes Mute/Unmute toggle, Volume slider, Scale selector (`Pentatonic`, `Dorian`, `Lydian`), live `AnalyserNode` oscilloscope waveform, and observables readout strip (`Trauma`, `Mean Curl`, `Max Curl`, `Rho ρ`, `Lesion ΔE`).

### Verified Public-Domain Masterpiece Replays

All 4 bundled games are parsed via legal move generation and verified to reach exact checkmate in `test_quotient_url.mjs`:
- **Morphy — Opera Game (Paris, 1858)** (33 plies, White mates)
- **Anderssen — Immortal Game (London, 1851)** (45 plies, White mates)
- **Légal's Mate (Paris, ~1750)** (13 plies, White mates)
- **Fool's Mate** (4 plies, Black mates)

Supports Play / Pause / Prev / Next / Speed selector / Scrub slider so you can hear and watch tactical curl spike during sacrifices.

---

## 3. `js13k` Deluxe Byte Budget (`dist/deluxe_budget.json`)

| Item | Bytes | Notes |
| :--- | ---: | :--- |
| `js13k` Hard Limit | `13,312` | 13 KiB zipped (`ZIP_DEFLATED`, level 9) |
| Baseline v1 `js13k` zip | `8,233` | Previous headroom: `5,079` bytes |
| `dist/js13k_deluxe.html` (raw) | `27,350` | Self-contained HTML + CSS + JS + WGSL + genome |
| `dist/js13k_deluxe.html` (gzip) | `11,443` | Standalone gzip level 9 |
| **`dist/js13k_deluxe.zip`** | **`11,543`** | **86.71% used · `1,769` bytes remaining headroom** |
| Deluxe feature delta (zipped) | `+3,310` | Adds WebAudio synth + cross-compatible BigInt `#q=` URL codec |
| Embedded `CHAMPION_B64` | `912` raw / `711` gz | 684-byte INT8 Coherent Champion genome |

---

## 4. Build & Verify

```bash
cd /home/antigravity/invariant-vector-chess/branches/03_quotient_url_and_living_audio_lab
python3 js13k_deluxe_build.py
node test_quotient_url.mjs
```

No external packages required (Python 3.12 stdlib + Node.js v22.23.5).
