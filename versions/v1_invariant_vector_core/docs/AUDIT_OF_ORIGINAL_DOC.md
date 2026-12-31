# Forensic Audit of Original `Chess Hobby Projects` Baseline

**Scope:** Line-by-line forensic audit of the three extracted baseline artifacts against the exported Google Doc source (`/tmp/chess_hobby_projects.md`, 2,288 lines):
- [nca_chess_v1.html](../../v0_original_google_doc/nca_chess_v1.html) (667 lines; extracted from doc lines 278–944)
- [train_nca_all4.py](../../v0_original_google_doc/train_nca_all4.py) (263 lines; extracted from doc lines 956–1218)
- [nca_chess_v2.html](../../v0_original_google_doc/nca_chess_v2.html) (1,037 lines; extracted from doc lines 1243–2279)
- [extract_from_doc.py](../../v0_original_google_doc/extract_from_doc.py) (49 lines; verified to distinguish extraction artifacts from upstream doc corruption)

Every line number below refers to the extracted file unless prefixed with `doc L`. All claims were verified directly against the files, Node.js syntax checking (`node --check`), and pure Python 3.12 stdlib execution.

---

## 1. Executive Summary

Although both HTML artifacts pass `node --check` with exit code `0`, **every one of the three baseline files contains severe silent failure modes** that break correctness, visualization, CPU execution, training direction, and the project's core **zero-assumption invariant emergence** thesis:

1. **P0 — Inverted Training Loss Sign (`train_nca_all4.py:236-239`):** Broadcasting reverses `diff_true` relative to its own comment, driving healthier positions to *higher* trauma and teaching `argmin(trauma)` to deliberately play blunders (`loss = 5.30` for a correct model vs. `0.00` for an inverted model).
2. **P0 — Doc-Origin LaTeX Corruption of JS Template Literals (`v1:594,612`, `v2:821,914,931`):** All five `$`-corrupted template expressions appear verbatim in `/tmp/chess_hobby_projects.md`. Critically, `ctx.fillStyle = \`rgb(${R|0},$G|0,${B|0})\`` passes `node --check` but produces an invalid CSS color string that Canvas 2D silently ignores, **erasing the entire board and NCA heatmap**.
3. **P0 — CPU Fallback Ignores 662/664 Weights (`v2:484-512`) & 664/664 Weights (`v1:448-470`):** Non-WebGPU browsers silently skip all cellular ticks and evolve a 2-scalar attack-count heuristic while pretending to evolve a 664-parameter neural genome.
4. **P0 — Silent Move Dropping & Optimistic Truncation at `MAX_BOARDS = 2048` (`v1:560-571`, `v2:884-893`):** Sharp open middlegames saturate 2,048 2-ply boards; remaining candidates are either evaluated over an incomplete subset of opponent replies (biasing `argmin` *toward* truncated moves!) or dropped entirely (`sp.len === 0`).
5. **P1 — Missing Asymmetric Pawn Cone & Train/Play Orientation Mismatch (`v1:307-317`, `v2:355-365,623,672-678`):** Prose claims a pawn-asymmetric stencil, but code implements knights-only. Furthermore, `v2` rank-flips White boards during training (`evaluateLesionBatch2D`) but omits rank-flipping during self-play (`playFastClash`).
6. **P1 — Smuggled Human Priors Violate Zero-Assumption Emergence:** Hardcoded piece values (`VALS`), `centerBias`, dominant `-relSide * pieceVal(ap) * 1.15`, hardcoded King/Sink/hanging penalties, static `structuralHealth()` / `teacher_score()` heuristics, and 20-ply game truncation reduce the supposed emergent attractor to a noisy imitation of a classical material+PST evaluation.

---

## 2. LaTeX-Mangled Template Literals & Extraction Artifact Analysis

Cross-referencing the extracted files against `/tmp/chess_hobby_projects.md` cleanly separates **upstream Google Doc LaTeX math-parsing corruption** from **local extraction script slicing**.

### 2.1 Upstream Google Doc Corruption (Present Verbatim in `/tmp/chess_hobby_projects.md`)

Whenever two `${...}` template interpolations appeared on the same line, the Gemini/Google Docs Markdown pipeline treated the span between paired `$` signs as inline LaTeX math—stripping braces and, on prose-containing spans, collapsing whitespace:

| File & Line | Doc Line | Verbatim Corrupted Snippet | Intended Code | Runtime Impact |
| :--- | :--- | :--- | :--- | :--- |
| [nca_chess_v1.html](../../v0_original_google_doc/nca_chess_v1.html#L594) | `doc L871` | ``log(`Restored lesion via $cols[chosen.f&7]${8-(chosen.f>>3)} -> $cols[chosen.t&7]${8-(chosen.t>>3)} (trauma ${bestTrauma.toFixed(2)})`);`` | `${cols[chosen.f&7]}` and `${cols[chosen.t&7]}` | Valid JS syntax; logs literal `$cols[chosen.f&7]5 -> $cols[chosen.t&7]4` instead of algebraic coordinates. |
| [nca_chess_v1.html](../../v0_original_google_doc/nca_chess_v1.html#L612) | `doc L889` | ``ctx.fillStyle = `rgb(${R|0},$G|0,${B|0})`;`` | `${G|0}` | **Severe visual failure.** Invalid CSS color `"rgb(120,$G|0,80)"` is silently ignored by HTML Canvas 2D; all 64 squares retain the previous `fillStyle` (`#000000` initially, then `#090b10` or `#f8fafc` after drawing pieces). |
| [nca_chess_v2.html](../../v0_original_google_doc/nca_chess_v2.html#L821) | `doc L2063` | ``log(`Gen ${generation}: $popCountgenomesevolvedvia2DWebGPUself-play(${(winRateEMA*100).toFixed(1)}% vs prior).`);`` | `${popCount} genomes evolved via 2D WebGPU self-play (` | Valid JS syntax; math-mode collapses all spaces and destroys `${popCount}` interpolation. |
| [nca_chess_v2.html](../../v0_original_google_doc/nca_chess_v2.html#L914) | `doc L2156` | ``log(`Gen ${generation} healed via $cols[chosen.f&7]${8-(chosen.f>>3)}->$cols[chosen.t&7]${8-(chosen.t>>3)} (trauma ${bestTrauma.toFixed(2)})`);`` | `${cols[chosen.f&7]}` and `${cols[chosen.t&7]}` | Same garbled move-log output as `v1:594`. |
| [nca_chess_v2.html](../../v0_original_google_doc/nca_chess_v2.html#L931) | `doc L2173` | ``ctx.fillStyle = `rgb(${R|0},$G|0,${B|0})`;`` | `${G|0}` | Same total chessboard and NCA heatmap failure as `v1:612`. |

`v2:817` (`${(sigMean / W_COUNT).toFixed(3)} / ${Math.sqrt(stepNormSq).toFixed(2)}`) and `v2:989` (single `${generation}`) survived intact.

### 2.2 Local Extraction Script Artifact (NOT Upstream Doc Corruption)

In [extract_from_doc.py](../../v0_original_google_doc/extract_from_doc.py#L43):
```python
extract_range(lines, 278, 944, "nca_chess_v1.html")
```
In `/tmp/chess_hobby_projects.md`, the `v1` HTML actually begins 9 lines earlier at `doc L269` (`<!DOCTYPE html>` through `.wrap { ... }` at `doc L277`). As a result, `nca_chess_v1.html:1` starts mid-`<style>` at `canvas { border: 1px solid #2a303c; ... }`, omitting `<!DOCTYPE html>`, `<head>`, `<meta>`, `<title>`, `<style>`, `:root`, `body`, and `.wrap`. `train_nca_all4.py` (`doc L956–1218`) and `nca_chess_v2.html` (`doc L1243–2279`) were extracted with exact boundaries and no stray markdown escapes (`\_`, `\*`, `\#`).

---

## 3. Comprehensive Line-Level Bug & Discrepancy Audit

### 3.1 `nca_chess_v2.html` — CPU Fallback Discards 662/664 Parameters & Skips Cellular Ticks

In [nca_chess_v2.html](../../v0_original_google_doc/nca_chess_v2.html#L484-L512):
```javascript
function evalPopCPU(flatBoards, bCount, pCount, gOffset, persp) {
  ...
  const rayGain = 0.35 + Math.tanh(popBuffer[gOff + 16 * 16] || 0) * 0.25;
  const hangGain = 0.42 + Math.tanh(popBuffer[gOff + 528 + 3] || 0) * 0.25;
```
- **Root cause:** `evalPopCPU` does not even accept the `ticks` argument passed by `runNCA2D` at `v2:519`. It reads exactly **2** weights out of 664: `popBuffer[gOff + 256]` (`W1[16,0]`) and `popBuffer[gOff + 531]` (`W2[0,3]`). The remaining **662 weights (99.7%)** are never read.
- **Divergence:** Attack weighting also changes from WGSL's `(fA.w - fA.z) * (0.42 + centerBias * 0.25)` (`v2:418`) to `(attOpp - attOwn) * (1.0 + cb * 0.3)` (`v2:501`), and King value drops from `4.0` (`v2:288`) to `0.0` (`v2:87`).
- **Impact:** On any headless environment, Firefox/Safari configuration, or system without WebGPU, "2D WebGPU evolution" silently runs a 2-parameter linear attack heuristic and reports bogus progress across 664-byte genomes.
- **Same class in `v1`:** [nca_chess_v1.html](../../v0_original_google_doc/nca_chess_v1.html#L448-L470) `evalBatchCPU` ignores **all 664/664 weights**, ignores `mode` (Setups 1–4 return identical static scores), and uses yet a third coefficient `(0.35 + cb * 0.2)` (`v1:460`).

### 3.2 Missing Asymmetric Pawn Attack Cone & Missing Canonical Rank-Orientation Normalization

- **Pawn stencil omitted despite comments/prose:**
  - Doc prose promises *"4. Pawn Asymmetric Push: Forward-diagonal attack offsets"* (`doc L183`).
  - `v1:182` comments `[Self(8), Moore3x3(8), BlockerRays(8), KnightPawn(8)]`.
  - Actual code in `v1:307-317`, `v2:355-365`, and `train_nca_all4.py:101-104` only iterates over `kdr, kdc` (the 8 knight jumps). **Zero pawn attack/push stencil exists anywhere.**
  - Moreover, `kBoost = select(0.2, 1.15, abs(occ[nsq]) == 2)` (`v1:313`, `v2:361`) and `sliderBoost = select(0.35, 1.0, ...)` (`v1:296`, `v2:344`) allow *all* pieces to leak 20% across knight jumps and 35% along orthogonal/diagonal rays regardless of piece geometry.
- **Rank-orientation normalization missing in `WGSL_CODE` and inconsistent in `v2`:**
  - Both `v1:253` and `v2:305` compute `let relSide = f32(sign(p)) * persp;`, which flips piece polarity sign but **never flips board row `r -> 7 - r`**.
  - In `v2:672-678`, `evaluateLesionBatch2D` explicitly flips both rank and sign when `grp.persp === 1` (`flipped[(7 - r) * 8 + c] = -b[r * 8 + c]`) and calls `runNCA2D(normBoards, 3, -1.0, ...)`.
  - Yet `playFastClash` (`v2:623`) passes **un-flipped** `candBoards` with `persp = st.turn`! Thus `v2` evaluates White in an un-normalized coordinate frame while training it in a rank-flipped canonical frame. (Only `centerBias` is invariant under `r -> 7 - r`; adding any directional pawn cone without canonicalizing breaks immediately.)
- **Engine locked to Black:** `v1:520,543,568`, `v2:845,868,890`, and `train_nca_all4.py:209,220,233` hardcode `persp = -1.0` / `chess.BLACK`.

### 3.3 Silent Move Dropping & Optimistic Truncation (`MAX_BOARDS = 2048`)

In both [nca_chess_v1.html](../../v0_original_google_doc/nca_chess_v1.html#L410) (`MAX_BATCH = 2048`, `v1:560-571`) and [nca_chess_v2.html](../../v0_original_google_doc/nca_chess_v2.html#L219) (`MAX_BOARDS = 2048`, `v2:884-893`):
```javascript
for (const rep of replies) if (batchBoards.length < MAX_BOARDS) batchBoards.push(rep.nxt.b);
spanMap.push({ start, len: batchBoards.length - start, stalemate: false });
...
if (!sp.len) continue;
```
- **Failure mode A (complete drop):** In sharp middlegames with 50+ legal moves and 42+ average replies (>2,100 2-ply states), trailing candidate moves receive `sp.len === 0` and are silently discarded.
- **Failure mode B (worse — optimistic bias):** The single move whose reply list straddles index `2048` has only its first few replies scored. Because `worstCounter` takes the `max` over *evaluated* replies only, missing a punishing recapture makes the truncated move appear artificially safe and actively preferred by `argmin`!
- **Related `runNCA2D` hazard (`v2:530,543`):** `totalOutBytes = bCount * popCount * 4` has no guard against `0` before `mapAsync`.

### 3.4 Chess Rules Audit (`isSquareAttacked`, Castling, Promotion, Draws)

- **`isSquareAttacked` (`v1:63-94`, `v2:105-131`):** Pawn attack direction `pr = r + bySide` is **verified correct** for this mailbox layout (`a8=0, h1=63`): White (`+1`) moves toward smaller `r`, so a White pawn attacking row `r` sits at `r + 1`. Knight, King, Rook, Bishop, and Queen checks are accurate.
- **Castling checks (`v1:146-153`, `v2:183-190`):** Pseudo-legal generation checks the start square (`60`/`4`) and transit square (`61`,`59`/`5`,`3`), **omitting an explicit destination-square attack check** (`62`,`58`/`6`,`2`). *Important nuance:* this does **not** permit castling into check, because the post-move legality filter (`v1:169-174`, `v2:206-211`) runs `applyMove` and rejects any move where the king's new square (`62`,`58`/`6`,`2`) is attacked. However, it wastes move-application work and is fragile if refactored.
- **En passant (`v1:102`, `v2:139`):** `b[m.t + s * 8] = 0` correctly clears the captured pawn for both `s = +1` (captures toward smaller `r`, victim at `m.t + 8`) and `s = -1` (victim at `m.t - 8`). Double-push intermediate square check (`v1:123-127`, `v2:160-164`) is correct.
- **Underpromotion absent in UI (`v1:640`, `v2:958`):** Move generation emits all four promotion codes `[5,4,3,2]`, so the AI can underpromote, but the human click handler hardcodes `(!m.promo || m.promo === 5)` (auto-queen only).
- **Missing standard draw rules (both `v1` and `v2`):** No threefold repetition detection, no 50-move halfmove clock, and no insufficient-material detection (`K vs K`, `K+B vs K`, `K+N vs K`, same-color `K+B vs K+B`).
- **Canvas click bounds (`v1:636-638`, `v2:954-956`):** Clicking the 1px border produces `c = -1` or `8`, reading `state.b[sq]` out of bounds without clamping.

### 3.5 `train_nca_all4.py` — Critical Training & Parity Bugs

1. **P0 — INVERTED PAIRWISE RANKING LOSS (`train_nca_all4.py:236-239`):**
   ```python
   diff_pred = pred_trauma.unsqueeze(1) - pred_trauma.unsqueeze(0)  # pred[i] - pred[j]
   diff_true = health_t.unsqueeze(0) - health_t.unsqueeze(1)        # health[j] - health[i] !!
   mask = (diff_true > 0.25).float()
   loss = (F.softplus(diff_pred + 0.6) * mask).sum() / (mask.sum() + 1.0)
   ```
   The comment on line 237 claims `# Positive if i is healthier than j`, but in PyTorch broadcasting `[1, N] - [N, 1]` evaluates **`health[j] - health[i]`**. Whenever `j` is healthier than `i`, `mask[i, j] = 1`, and minimizing `softplus(pred[i] - pred[j] + 0.6)` drives **`pred[i] << pred[j]`** — assigning *lower* trauma to worse boards and *higher* trauma to healthier boards. Since the browser picks `argmin(trauma)`, this script trains the model to **actively seek blunders and self-mate**.
   - Numerical verification (`health = [-5.0, +5.0]`):
     - Correct model (`trauma = [+5.0, -5.0]`): `loss = 5.3000`
     - Inverted model (`trauma = [-5.0, +5.0]`): `loss = 0.0000`
2. **P1 — Unshuffled `replies[:12]` in Setup 4 (`train_nca_all4.py:218`):** Takes the first 12 opponent replies in deterministic `python-chess` move-generation order rather than shuffling or searching all replies — systematically missing sharp checks, captures, and queen threats.
3. **P1 — Ray X-ray cutoff mismatch (`train_nca_all4.py:108-116` vs. WGSL `v1:301`, `v2:349`):** WGSL breaks on `if (atten < 0.1) { break; }` (stops strictly after the 2nd blocker, since `0.25² = 0.0625 < 0.1`). PyTorch has **no break condition**, continuing to accumulate `0.0625`, `0.015625`, ... through all remaining pieces on the ray.
4. **P1 — Hidden-channel clamp mismatch (`train_nca_all4.py:150` vs. WGSL `v1:371`, `v2:413`):** PyTorch clamps all 8 channels to `[-2.5, 2.5]`; WGSL clamps `cellB` (channels 4–7) to `[-2.0, 2.0]`.
5. **P2 — `teacher_score` bugs (`train_nca_all4.py:54-73`):** Checks only *undefended* attacked pieces (`L66-67`, ignoring a Queen defended by a Rook attacked by a Pawn) and penalizes attackers on *only* the engine's own king (`L71`), never rewarding threats against the enemy king (asymmetric vs. `v2:587-588`).
6. **P2 — Dead half-genome in Setup 1 (`train_nca_all4.py:145-147`):** Zeroing `ry` and `jp` leaves 256/512 `fc1` weights permanently unused; additionally `train_nca_all4.py` trains Setups 1 & 2 with the MLP even though WGSL Setups 1 & 2 ignore the MLP entirely (`v1:323-340`, `v2:371-383`).
7. **Verified OK — Flat weight indexing (`train_nca_all4.py:166-171` vs. WGSL `v1:351-358`, `v2:394-401`):** `fc1.weight.t().reshape(-1)` yields `W1[32,16]` (`i*16+h`), `B1[16]` (`512+h`), `W2[16,8]` (`528+h*8+o`), `B2[8]` (`656+o`). Exact 664-float layout parity confirmed.

### 3.6 Additional `nca_chess_v2.html` Trainer Bugs

- **Comment/slot drift (`v2:220` vs `v2:479,740,801-802`):** Comment states `Slot 25 = Baseline Prior`; code places it at `MAX_POP - 1 = 31`.
- **Biased shuffle (`v2:651`):** `moves.sort(() => Math.random() - 0.5)` is non-uniform; should use Fisher-Yates.
- **Unshuffled 6-reply probe (`v2:659`):** `for (let r = 0; r < Math.min(reps.length, 6); r++)` evaluates only the first 6 legal replies in piece-scan order.
- **Evolution-path variance mismatch (`v2:792-794`):** `evoPathSigma` accumulates raw `gradMean` without normalizing to unit-variance expectation under the rank utility weights, biasing `evoPathSigma^2 - 1.0` negative and driving `diagSigma` prematurely toward the `0.02` floor.
- **Noisy single-opening benchmark (`v2:800-807`):** Evaluates `meanGenome` vs. `priorGenome` on **1** random 4-ply opening (2 swapped games) truncated at 22 plies with arbitrary `±0.35` threshold.
- **Misaligned `pieceVal(6)` (`v1:45,239`, `v2:87,288`, `train_nca_all4.py:13,61`):** WGSL injects `pieceVal(6) = 4.0` into `cellA[sq].x` (`±1.0`), whereas JS `VALS[6]` and `teacher_score` set King value to `0.0`.

---

## 4. Audit of Smuggled Human Assumptions

The stated scientific thesis of this project is **zero-assumption invariant emergence**: chess stability, piece utility, and tactical foresight should *emerge* from parallel cellular dynamics and survival under legal chess rules rather than being smuggled in via classical evaluation terms. The baseline violates this thesis in five concrete ways:

| Smuggled Prior | Exact Location(s) | Why It Violates Zero-Assumption Emergence |
| :--- | :--- | :--- |
| **Hardcoded classical material table `VALS = [0, 1.0, 3.1, 3.25, 5.0, 9.2, 0.0]` & `pieceVal(6) = 4.0`** | `v1:45,237-241`, `v2:87,286-290`, `train_nca_all4.py:13` | Hands the automaton century-old human piece ratios as fixed axioms before tick 0. The network can never discover piece value from lattice reach, constriction, or holonomy. |
| **Dominant linear material readout `-relSide * pieceVal(ap) * 1.15`** | `v1:378`, `v2:418`, `train_nca_all4.py:158` | Forces the final "trauma" energy to be dominated by a static material sum outside the cellular update loop. Even with an all-zero genome, the engine plays recognizable greedy-capture chess — masking whether the NCA learned anything at all! |
| **Hardcoded `centerBias` & positional membrane bonuses** | `v1:261-262,378-386`, `v2:312-313,418-423`, `train_nca_all4.py:133,158-161` | Hardcodes Manhattan distance to `(3.5, 3.5)`, King trauma multipliers (`2.6`, `0.8`, `2.4`), Sink constriction coefficient (`1.35`), and hanging-piece penalties (`0.85`, `0.48`) directly into the energy readout instead of letting the readout weights learn from outcomes. |
| **Static `structuralHealth()` / `teacher_score()` oracle** | `v2:573-590,637,658-661`, `train_nca_all4.py:54-73` | Both "self-play evolution" and offline training optimize against a hand-written material + center + hanging-piece + check heuristic. At best, the automaton can only distill that crude static teacher — it cannot surpass it or discover non-obvious invariants. |
| **20-ply / 22-ply game truncation** | `v2:603,754-755,801-802` | Terminating rollouts at 20–22 plies prevents games from ever reaching natural checkmate/stalemate/draw outcomes, forcing >95% of fitness signals to come from `structuralHealth()` rather than true chess terminal geometry. |

---

## 5. Severity-Ranked Remediation Matrix → 684-Parameter Canonical Invariant Vector Automaton

Our new architecture replaces the flawed 664-parameter baseline with a **684-parameter Canonical Invariant Vector Automaton** (`W1[32×16]=512`, `B1[16]=16`, `W2[16×8]=128`, `B2[8]=8`, `G[6]=6` learnable flat piece charges, `U[12]=12` readout weights, `leak=1`, `xray=1`; total = **684 floats**).

| Severity | Finding | Baseline Location(s) | Remediation in 684-Param Architecture |
| :--- | :--- | :--- | :--- |
| **P0** | Inverted pairwise ranking loss | `train_nca_all4.py:236-239` | Fix sign and verify with unit assertion (`correct < inverted`). Better: train/evolve primarily via **terminal game outcomes** + **endogenous coherence / contraction**, eliminating inverted heuristic supervision. |
| **P0** | Corrupted JS template literals (`$G\|0`, `$cols[...]`, `$popCount...`) | `v1:594,612`, `v2:821,914,931` | Clean-room JS generation with automated runtime checks asserting rendered pixel colors ≠ `#000000` and formatted strings contain zero literal `$` tokens. |
| **P0** | CPU fallback skips ticks & ignores 662/664 weights | `v1:448-470`, `v2:484-512` | Exact bit-comparable CPU reference simulator running all `K` ticks, identical stencil math, all **684 parameters**, and unit-tested against WGSL parity. |
| **P0** | Silent move dropping / optimistic truncation at `MAX_BOARDS=2048` | `v1:560-571`, `v2:884-893` | Chunked dispatch loop covering **100%** of `(move, reply)` pairs with zero truncation and explicit `bCount > 0` guards before buffer mapping. |
| **P1** | Missing asymmetric pawn cone | `v1:307-317`, `v2:355-365`, `py:101-104` | Replace knights-only 4th stencil with exact **Knight + Canonical Forward Pawn Cone** (or separate asymmetric pawn channel), leveraging canonical rank orientation. |
| **P1** | Missing/inconsistent canonical rank-orientation flip | `v1:253`, `v2:305,623,672-678`, `py:209` | Single canonicalizer `canonicalizeBoard(b, persp)` applied unconditionally before **both** training and inference so the active side always attacks toward decreasing row `r`. Proven $\mathbb{Z}_2$-equivariant. |
| **P1** | Smuggled `VALS`, `centerBias`, `-1.15*val`, `structuralHealth()` | `v1:45,237,378`, `v2:87,286,418,573`, `py:13,54,158` | Replace hardcoded `VALS` with **6 learnable flat-initialized piece charges `G[6]`** (`G[0..5] = 1` or small uniform prior, zero human ordering!). Replace hardcoded energy formula with **12-parameter linear/bilinear readout `U[12]`**, learnable **`leak`** damping, and learnable **`xray`** ray-holonomy attenuation. |
| **P1** | `atten < 0.1` & `cellB` clamp parity mismatches | `py:108-116,150` vs `v1:301,371`, `v2:349,413` | Unified spec constants and automated cross-backend numerical equivalence tests (max abs diff `< 1e-5` between JS CPU, Python, and WGSL). |
| **P1** | Unshuffled `replies[:12]` / `replies[:6]` & 20-ply truncation | `py:218`, `v2:659,603,754,801` | Full legal reply coverage or Fisher-Yates shuffled stratified sampling; longer self-play horizons to natural termination + multi-opening balanced benchmark suite. |
| **P2** | Missing threefold, 50-move, insufficient material, UI underpromotion, canvas click clamping | `v1`, `v2` chess core & UI | Full FIDE-compliant draw rules (Zobrist repetition history, halfmove clock, insufficient material), promotion picker dialog, and `[0, 7]` coordinate clamping. |
| **P2** | `extract_from_doc.py:43` 9-line offset; `v2:220` slot comment; `v2:651` biased shuffle; `v2:792` sigma collapse | `extract_from_doc.py:43`, `v2:220,651,792` | Documented cleanly; new clean-room implementation uses Fisher-Yates shuffling, properly normalized CSA/NES evolution paths, and verified `perft(1..3)`. |
