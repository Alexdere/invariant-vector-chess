#!/usr/bin/env python3
"""
Hidden-Algebra Lattice Scaling & Rotation-Scaling Probes (H1, H2, H3)

Pure Python 3.12 stdlib, deterministic, zero external dependencies.
Outputs: exploring_related_math/experiments/hidden_algebra_results.json

Experiments:
  H1: Spontaneous (6+2)^2 = 36 + 24 + 4 partition on the zero-prior 684p v1
      Champion cellular relaxation field across 32 verified legal chess FENs
      (4 families x 8 positions) + matched-pair causal castling sanctuary test.
  H2: L_k = (k+3) * 2^k lattice scaling ladder, algebraic uniqueness of
      a=3 -> L=8, dual frame/tiling identities, and discrete leaky 3x3 Moore
      elliptic relaxation (lambda = 0.263262) across 6x6, 8x8, 9x9, 16x16,
      20x20, 48x48 at fixed K=6 vs scaled K=2*L_k ticks.
  H3: Discrete rotation + scaling on Gaussian integers Z[i] for (1+i), (2+i),
      (3+2i), (4+3i), and counter-rotating conjugate / alternating +-45 deg
      stabilization, Niven/unique-factorization non-alignment, vertex-vs-cell
      precession, and M = sigma*I + omega*J symmetric/skew decomposition.
"""

from __future__ import annotations

import json
import math
import time
from fractions import Fraction
from operator import mul
from pathlib import Path
from typing import Dict, List, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
GENOME_PATH = REPO_ROOT / "versions" / "v1_invariant_vector_core" / "arena" / "champion_genome.json"
OUT_PATH = Path(__file__).resolve().parent / "hidden_algebra_results.json"

# ============================================================================
# Utilities
# ============================================================================

def sigmoid(x: float) -> float:
    if x >= 0.0:
        return 1.0 / (1.0 + math.exp(-x))
    e = math.exp(x)
    return e / (1.0 + e)


def softplus(x: float) -> float:
    return x if x > 20.0 else math.log1p(math.exp(x))


def clampf(x: float, lo: float, hi: float) -> float:
    return lo if x < lo else (hi if x > hi else x)


def sq_to_alg(sq: int) -> str:
    r, c = sq >> 3, sq & 7
    return chr(ord("a") + c) + str(8 - r)


def alg_to_sq(alg: str) -> int:
    c = ord(alg[0]) - ord("a")
    r = 8 - int(alg[1])
    return r * 8 + c


def mean(vals: List[float]) -> float:
    return sum(vals) / len(vals) if vals else 0.0


def stdev(vals: List[float]) -> float:
    if len(vals) < 2:
        return 0.0
    m = mean(vals)
    return math.sqrt(sum((x - m) ** 2 for x in vals) / (len(vals) - 1))


def pearson_r(xs: List[float], ys: List[float]) -> float:
    if len(xs) < 2:
        return 0.0
    mx, my = mean(xs), mean(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    return num / (dx * dy) if dx > 0 and dy > 0 else 0.0


# ============================================================================
# Chess Parsing & Legality Verification (matches coherent_arena.cpp)
# ============================================================================

PIECE_MAP = {
    "P": 1, "N": 2, "B": 3, "R": 4, "Q": 5, "K": 6,
    "p": -1, "n": -2, "b": -3, "r": -4, "q": -5, "k": -6,
}

NDR = (-2, -2, -1, -1, 1, 1, 2, 2)
NDC = (-1, 1, -2, 2, -2, 2, -1, 1)
KDR = (-1, -1, -1, 0, 0, 1, 1, 1)
KDC = (-1, 0, 1, -1, 1, -1, 0, 1)
DR = (-1, 1, 0, 0, -1, -1, 1, 1)
DC = (0, 0, -1, 1, -1, 1, -1, 1)


def build_stencils():
    kn_nb = [[] for _ in range(64)]
    mo_nb = [[] for _ in range(64)]
    ray_nb = [[[] for _ in range(8)] for _ in range(64)]
    for sq in range(64):
        r, c = sq >> 3, sq & 7
        for i in range(8):
            nr, nc = r + NDR[i], c + NDC[i]
            if 0 <= nr < 8 and 0 <= nc < 8:
                kn_nb[sq].append(nr * 8 + nc)
            nr, nc = r + KDR[i], c + KDC[i]
            if 0 <= nr < 8 and 0 <= nc < 8:
                mo_nb[sq].append(nr * 8 + nc)
        for d in range(8):
            for k in range(1, 8):
                nr, nc = r + DR[d] * k, c + DC[d] * k
                if not (0 <= nr < 8 and 0 <= nc < 8):
                    break
                ray_nb[sq][d].append(nr * 8 + nc)
    return kn_nb, mo_nb, ray_nb


KN_NB, MO_NB, RAY_NB = build_stencils()


def parse_fen(fen: str) -> Tuple[List[int], int, str, str]:
    parts = fen.strip().split()
    board = [0] * 64
    rows = parts[0].split("/")
    if len(rows) != 8:
        raise ValueError(f"Bad FEN rows: {fen}")
    for r, row in enumerate(rows):
        c = 0
        for ch in row:
            if ch.isdigit():
                c += int(ch)
            elif ch in PIECE_MAP:
                board[r * 8 + c] = PIECE_MAP[ch]
                c += 1
            else:
                raise ValueError(f"Bad FEN char {ch!r}: {fen}")
        if c != 8:
            raise ValueError(f"Row {r} width {c} != 8: {fen}")
    stm = 1 if parts[1] == "w" else -1
    castle = parts[2]
    ep = parts[3]
    return board, stm, castle, ep


def is_attacked(board: List[int], sq: int, by_side: int) -> bool:
    r, c = sq >> 3, sq & 7
    pr = r + 1 if by_side == 1 else r - 1
    if 0 <= pr < 8:
        if c > 0 and board[pr * 8 + c - 1] == by_side:
            return True
        if c < 7 and board[pr * 8 + c + 1] == by_side:
            return True
    kn = 2 * by_side
    for nsq in KN_NB[sq]:
        if board[nsq] == kn:
            return True
    kg = 6 * by_side
    for nsq in MO_NB[sq]:
        if board[nsq] == kg:
            return True
    rk, bs, qn = 4 * by_side, 3 * by_side, 5 * by_side
    for d in range(8):
        for nsq in RAY_NB[sq][d]:
            p = board[nsq]
            if p != 0:
                if d < 4 and (p == rk or p == qn):
                    return True
                if d >= 4 and (p == bs or p == qn):
                    return True
                break
    return False


def verify_fen_legal(fen: str) -> Dict:
    board, stm, castle, ep = parse_fen(fen)
    wk = [sq for sq, p in enumerate(board) if p == 6]
    bk = [sq for sq, p in enumerate(board) if p == -6]
    assert len(wk) == 1 and len(bk) == 1, f"King count error: {fen}"
    wk_sq, bk_sq = wk[0], bk[0]
    wr, wc = wk_sq >> 3, wk_sq & 7
    br, bc = bk_sq >> 3, bk_sq & 7
    assert max(abs(wr - br), abs(wc - bc)) > 1, f"Adjacent kings: {fen}"
    for sq, p in enumerate(board):
        if abs(p) == 1:
            r = sq >> 3
            assert 1 <= r <= 6, f"Pawn on rank 1/8: {fen}"
    # Basic piece count sanity (<= 16 per side, <= 8 pawns per side)
    wp = sum(1 for p in board if p == 1)
    bp = sum(1 for p in board if p == -1)
    w_tot = sum(1 for p in board if p > 0)
    b_tot = sum(1 for p in board if p < 0)
    assert wp <= 8 and bp <= 8 and w_tot <= 16 and b_tot <= 16, f"Piece count invalid: {fen}"
    # Castling flag consistency
    if "K" in castle:
        assert board[alg_to_sq("e1")] == 6 and board[alg_to_sq("h1")] == 4, f"Bad WK castle flag: {fen}"
    if "Q" in castle:
        assert board[alg_to_sq("e1")] == 6 and board[alg_to_sq("a1")] == 4, f"Bad WQ castle flag: {fen}"
    if "k" in castle:
        assert board[alg_to_sq("e8")] == -6 and board[alg_to_sq("h8")] == -4, f"Bad BK castle flag: {fen}"
    if "q" in castle:
        assert board[alg_to_sq("e8")] == -6 and board[alg_to_sq("a8")] == -4, f"Bad BQ castle flag: {fen}"
    # Side NOT to move cannot be in check
    ntm = -stm
    ntm_ksq = wk_sq if ntm == 1 else bk_sq
    assert not is_attacked(board, ntm_ksq, stm), f"Side not to move in check: {fen}"
    return {
        "fen": fen,
        "wk": sq_to_alg(wk_sq),
        "bk": sq_to_alg(bk_sq),
        "stm": "w" if stm == 1 else "b",
        "piece_count": w_tot + b_tot,
        "stm_in_check": is_attacked(board, wk_sq if stm == 1 else bk_sq, ntm),
    }


def board_move_pieces(fen: str, moves: List[Tuple[str, str]], new_castle: str = "-") -> str:
    """Apply simple coordinate relocations on a board to build matched-pair counterfactual FENs."""
    board, stm, _, _ = parse_fen(fen)
    for src, dst in moves:
        s, d = alg_to_sq(src), alg_to_sq(dst)
        assert board[s] != 0 and board[d] == 0, f"Invalid swap {src}->{dst} in {fen}"
        board[d] = board[s]
        board[s] = 0
    rows = []
    for r in range(8):
        empty = 0
        s = ""
        inv = {v: k for k, v in PIECE_MAP.items()}
        for c in range(8):
            p = board[r * 8 + c]
            if p == 0:
                empty += 1
            else:
                if empty:
                    s += str(empty)
                    empty = 0
                s += inv[p]
        if empty:
            s += str(empty)
        rows.append(s)
    return "/".join(rows) + f" {'w' if stm == 1 else 'b'} {new_castle} - 0 1"


# ============================================================================
# Exact 684p v1 Champion Cellular Relaxation (matches eval_field_exact_trauma)
# ============================================================================

def unpack_genome(w: List[float]) -> Dict:
    assert len(w) == 684
    W1 = [[w[i * 16 + h] for h in range(16)] for i in range(32)]
    B1 = [w[512 + h] for h in range(16)]
    W2 = [[w[528 + h * 8 + o] for o in range(8)] for h in range(16)]
    B2 = [w[656 + o] for o in range(8)]
    g_type = [0.0] + [0.15 + 1.35 * sigmoid(2.0 * w[664 + t - 1]) for t in range(1, 7)]
    U = [w[670 + j] for j in range(12)]
    u_pos = [
        0.5 + softplus(U[8]),
        -(0.3 + softplus(U[9])),
        0.3 + softplus(U[10]),
        0.5 + softplus(U[11]),
    ]
    leak = 0.08 + 0.35 * sigmoid(2.0 * w[682])
    xray = 0.10 + 0.40 * sigmoid(2.0 * w[683])
    W1_t = tuple(tuple(w[i * 16 + h] for i in range(32)) for h in range(16))
    W2_t = tuple(tuple(w[528 + h * 8 + o] for h in range(16)) for o in range(8))
    return {
        "W1": W1, "W1_t": W1_t, "B1": B1, "W2": W2, "W2_t": W2_t, "B2": B2,
        "g_type": g_type, "U": U, "u_pos": u_pos,
        "leak": leak, "xray": xray,
    }


def local_deg(cb: List[int], sq: int) -> float:
    p = cb[sq]
    if p == 0:
        return 0.0
    sig = 1 if p > 0 else -1
    ap = abs(p)
    r, c = sq >> 3, sq & 7
    cnt = 0
    if ap == 1:
        d = -1 if sig > 0 else 1
        nr = r + d
        if 0 <= nr < 8:
            if cb[nr * 8 + c] == 0:
                cnt += 1
                if (sig > 0 and r == 6) or (sig < 0 and r == 1):
                    nr2 = r + 2 * d
                    if 0 <= nr2 < 8 and cb[nr2 * 8 + c] == 0:
                        cnt += 1
            if c > 0 and cb[nr * 8 + c - 1] * sig < 0:
                cnt += 1
            if c < 7 and cb[nr * 8 + c + 1] * sig < 0:
                cnt += 1
    elif ap == 2:
        for nsq in KN_NB[sq]:
            if cb[nsq] * sig <= 0:
                cnt += 1
    elif ap == 6:
        for nsq in MO_NB[sq]:
            if cb[nsq] * sig <= 0:
                cnt += 1
    else:
        d0 = 4 if ap == 3 else 0
        d1 = 4 if ap == 4 else 8
        for d in range(d0, d1):
            for nsq in RAY_NB[sq][d]:
                np = cb[nsq]
                if np == 0:
                    cnt += 1
                else:
                    if np * sig < 0:
                        cnt += 1
                    break
    return cnt * 0.125


def _prep_board_ctx(board: List[int], ug: Dict, persp: int = 1) -> Dict:
    if persp == 1:
        cb = list(board)
    else:
        cb = [0] * 64
        for r in range(8):
            for c in range(8):
                cb[r * 8 + c] = -board[(7 - r) * 8 + c]

    g_type = ug["g_type"]
    xray = ug["xray"]
    ap_arr = [abs(p) for p in cb]
    sig_arr = [1 if p > 0 else (-1 if p < 0 else 0) for p in cb]
    g_arr = [g_type[ap] if ap else 0.0 for ap in ap_arr]

    vinit = []
    for sq in range(64):
        ap = ap_arr[sq]
        if ap:
            sig = sig_arr[sq]
            ld = local_deg(cb, sq) * 0.35
            vinit.append((
                sig * g_arr[sq] * 0.5,
                -1.0 if (ap == 6 and sig > 0) else (1.0 if (ap == 6 and sig < 0) else 0.0),
                ld if sig > 0 else 0.0,
                ld if sig < 0 else 0.0,
                0.0, 0.0, 0.0, 0.0,
            ))
        else:
            vinit.append((0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0))

    a_terms = []
    r_terms = []
    for sq in range(64):
        r, c = sq >> 3, sq & 7
        at = []
        if r < 7:
            if c > 0 and cb[(r + 1) * 8 + c - 1] == 1:
                at.append(((r + 1) * 8 + c - 1, 1.1))
            if c < 7 and cb[(r + 1) * 8 + c + 1] == 1:
                at.append(((r + 1) * 8 + c + 1, 1.1))
        if r > 0:
            if c > 0 and cb[(r - 1) * 8 + c - 1] == -1:
                at.append(((r - 1) * 8 + c - 1, 1.1))
            if c < 7 and cb[(r - 1) * 8 + c + 1] == -1:
                at.append(((r - 1) * 8 + c + 1, 1.1))
        for nsq in KN_NB[sq]:
            at.append((nsq, 1.0 if ap_arr[nsq] == 2 else 0.10))
        for nsq in MO_NB[sq]:
            at.append((nsq, 0.9 if ap_arr[nsq] == 6 else 0.14))
        a_terms.append(at)

        rt = []
        for d in range(8):
            atten = 1.0
            for nsq in RAY_NB[sq][d]:
                np = ap_arr[nsq]
                boost = 1.0 if ((d < 4 and np in (4, 5)) or (d >= 4 and np in (3, 5))) else 0.22
                rt.append((nsq, atten * boost))
                if np:
                    atten *= xray
                    if atten < 0.06:
                        break
        r_terms.append(rt)

    rev_deps = [set() for _ in range(64)]
    for sq in range(64):
        rev_deps[sq].add(sq)
        r = sq >> 3
        if r > 0:
            rev_deps[sq - 8].add(sq)
        if r < 7:
            rev_deps[sq + 8].add(sq)
        for nsq, _ in a_terms[sq]:
            rev_deps[nsq].add(sq)
        for nsq, _ in r_terms[sq]:
            rev_deps[nsq].add(sq)

    return {
        "ap_arr": ap_arr,
        "sig_arr": sig_arr,
        "g_arr": g_arr,
        "vinit": vinit,
        "a_terms": a_terms,
        "r_terms": r_terms,
        "rev_deps": [tuple(s) for s in rev_deps],
    }


def _trauma_from_v(vcur: List[Tuple[float, ...]], ctx: Dict, ug: Dict) -> float:
    U = ug["U"]
    u0, u1, u2, u3 = ug["u_pos"]
    Ulin = (0.25 * U[0], 0.25 * U[1], 0.25 * U[2], 0.25 * U[3],
            0.25 * U[4], 0.25 * U[5], 0.25 * U[6], 0.25 * U[7])
    sig_arr, ap_arr, g_arr = ctx["sig_arr"], ctx["ap_arr"], ctx["g_arr"]
    trauma = 0.0
    for sq in range(64):
        f = vcur[sq]
        sig, ap, g = sig_arr[sq], ap_arr[sq], g_arr[sq]
        sq_err = sum(map(mul, Ulin, f))
        f1 = f[1]
        f8 = abs(f1) * max(0.0, f[3] - 0.8 * f[2]) if f1 < -0.15 else 0.0
        f9 = f1 * f[2] if f1 > 0.15 else 0.0
        f10 = g * max(0.0, f[3] - 0.85 * f[2]) if (sig > 0 and ap != 6) else 0.0
        f11 = -float(sig) * g
        trauma += sq_err + u0 * f8 + u1 * f9 + u2 * f10 + u3 * f11
    return trauma


def _eval_step_sq(sq: int, vcur: List[Tuple[float, ...]], ctx: Dict,
                  W1_t, B1, W2_t, B2, keep: float, tanh, _sum=sum, _map=map, _mul=mul) -> Tuple[float, ...]:
    r = sq >> 3
    S = vcur[sq]
    a0 = a1 = a2 = a3 = a4 = a5 = a6 = a7 = 0.0
    for nsq, wt in ctx["a_terms"][sq]:
        vn = vcur[nsq]
        a0 += wt * vn[0]; a1 += wt * vn[1]; a2 += wt * vn[2]; a3 += wt * vn[3]
        a4 += wt * vn[4]; a5 += wt * vn[5]; a6 += wt * vn[6]; a7 += wt * vn[7]
    A0, A1, A2, A3 = a0 * 0.22, a1 * 0.22, a2 * 0.22, a3 * 0.22
    A4, A5, A6, A7 = a4 * 0.22, a5 * 0.22, a6 * 0.22, a7 * 0.22

    r0 = r1 = r2 = r3 = r4 = r5 = r6 = r7 = 0.0
    for nsq, wt in ctx["r_terms"][sq]:
        vn = vcur[nsq]
        r0 += wt * vn[0]; r1 += wt * vn[1]; r2 += wt * vn[2]; r3 += wt * vn[3]
        r4 += wt * vn[4]; r5 += wt * vn[5]; r6 += wt * vn[6]; r7 += wt * vn[7]
    R0, R1, R2, R3 = r0 * 0.18, r1 * 0.18, r2 * 0.18, r3 * 0.18
    R4, R5, R6, R7 = r4 * 0.18, r5 * 0.18, r6 * 0.18, r7 * 0.18

    vu = vcur[sq - 8] if r > 0 else (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    vd = vcur[sq + 8] if r < 7 else (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    inp = (
        S[0], S[1], S[2], S[3], S[4], S[5], S[6], S[7],
        A0, A1, A2, A3, A4, A5, A6, A7,
        R0, R1, R2, R3, R4, R5, R6, R7,
        0.5 * (A0 + R0 - S[0]) + 0.35 * (vu[0] - vd[0]),
        0.5 * (A1 + R1 - S[1]) + 0.35 * (vu[1] - vd[1]),
        0.5 * (A2 + R2 - S[2]) + 0.35 * (vu[2] - vd[2]),
        0.5 * (A3 + R3 - S[3]) + 0.35 * (vu[3] - vd[3]),
        0.5 * (A4 + R4 - S[4]) + 0.35 * (vu[4] - vd[4]),
        0.5 * (A5 + R5 - S[5]) + 0.35 * (vu[5] - vd[5]),
        0.5 * (A6 + R6 - S[6]) + 0.35 * (vu[6] - vd[6]),
        0.5 * (A7 + R7 - S[7]) + 0.35 * (vu[7] - vd[7]),
    )

    hid = tuple((s if s > 0.0 else 0.0) for s in (B1[h] + _sum(_map(_mul, inp, W1_t[h])) for h in range(16)))
    nv = [
        -2.5 if v < -2.5 else (2.5 if v > 2.5 else v)
        for v in (keep * S[o] + 0.35 * tanh(B2[o] + _sum(_map(_mul, hid, W2_t[o]))) for o in range(8))
    ]
    ap = ctx["ap_arr"][sq]
    if ap:
        sig = ctx["sig_arr"][sq]
        if ap == 6:
            nv[1] = -1.0 if sig > 0 else 1.0
        nv[0] = 0.5 * nv[0] + 0.5 * sig * ctx["g_arr"][sq] * 0.5
    return tuple(nv)


def eval_field_with_traj(board: List[int], ug: Dict, persp: int = 1, K: int = 6):
    ctx = _prep_board_ctx(board, ug, persp)
    W1_t, B1, W2_t, B2 = ug["W1_t"], ug["B1"], ug["W2_t"], ug["B2"]
    keep = 1.0 - ug["leak"]
    tanh = math.tanh
    vcur = list(ctx["vinit"])
    traj = [vcur]
    last_diff_sq = 0.0
    for _t in range(K):
        vnxt = [_eval_step_sq(sq, vcur, ctx, W1_t, B1, W2_t, B2, keep, tanh) for sq in range(64)]
        diff_sq = 0.0
        for sq in range(64):
            a, b = vnxt[sq], vcur[sq]
            for o in range(8):
                d = a[o] - b[o]
                diff_sq += d * d
        vcur = vnxt
        traj.append(vcur)
        last_diff_sq = diff_sq
    return ctx, traj, _trauma_from_v(vcur, ctx, ug), last_diff_sq / 64.0


def eval_field_exact(
    board: List[int],
    ug: Dict,
    persp: int = 1,
    K: int = 6,
    perturb_sq: int | None = None,
    perturb_eps: float = 0.0,
    ctx: Dict | None = None,
    base_traj: List[List[Tuple[float, ...]]] | None = None,
) -> Tuple[List[Tuple[float, ...]], float, float]:
    """
    Exact Python port of coherent_arena.cpp eval_field_exact_trauma.
    Uses bit-exact dirty-square propagation when base_traj is provided.
    """
    if ctx is None:
        ctx = _prep_board_ctx(board, ug, persp)
    W1_t, B1, W2_t, B2 = ug["W1_t"], ug["B1"], ug["W2_t"], ug["B2"]
    keep = 1.0 - ug["leak"]
    tanh = math.tanh

    vcur = list(ctx["vinit"])
    if perturb_sq is not None and perturb_eps != 0.0:
        old = vcur[perturb_sq]
        vcur[perturb_sq] = (old[0] + perturb_eps, old[1], old[2], old[3], old[4], old[5], old[6], old[7])

    if base_traj is not None and perturb_sq is not None:
        dirty = set(ctx["rev_deps"][perturb_sq])
        for t in range(K):
            vnxt = list(base_traj[t + 1])
            next_dirty = set()
            for sq in dirty:
                nv = _eval_step_sq(sq, vcur, ctx, W1_t, B1, W2_t, B2, keep, tanh)
                vnxt[sq] = nv
                if nv != base_traj[t + 1][sq]:
                    next_dirty.update(ctx["rev_deps"][sq])
            vcur = vnxt
            dirty = next_dirty
        return vcur, _trauma_from_v(vcur, ctx, ug), 0.0

    last_diff_sq = 0.0
    for _t in range(K):
        vnxt = [_eval_step_sq(sq, vcur, ctx, W1_t, B1, W2_t, B2, keep, tanh) for sq in range(64)]
        diff_sq = 0.0
        for sq in range(64):
            a, b = vnxt[sq], vcur[sq]
            for o in range(8):
                d = a[o] - b[o]
                diff_sq += d * d
        vcur = vnxt
        last_diff_sq = diff_sq
    return vcur, _trauma_from_v(vcur, ctx, ug), last_diff_sq / 64.0


# ============================================================================
# Curated 32-Position Legal Chess Corpus (4 families x 8 positions)
# ============================================================================

CORPUS: List[Tuple[str, str, str]] = [
    # (a) Symmetric openings (8)
    ("sym_open", "sym_01_startpos", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),
    ("sym_open", "sym_02_1e4_e5", "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2"),
    ("sym_open", "sym_03_1d4_d5", "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq d6 0 2"),
    ("sym_open", "sym_04_1c4_c5", "rnbqkbnr/pp1ppppp/8/2p5/2P5/8/PP1PPPPP/RNBQKBNR w KQkq c6 0 2"),
    ("sym_open", "sym_05_four_knights", "r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4"),
    ("sym_open", "sym_06_italian_sym", "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4"),
    ("sym_open", "sym_07_qgd_sym", "rnbqkb1r/ppp2ppp/4pn2/3p4/3P4/4PN2/PPP2PPP/RNBQKB1R w KQkq - 2 4"),
    ("sym_open", "sym_08_english_sym", "r1bqkbnr/pp1ppppp/2n5/2p5/2P5/2N5/PP1PPPPP/R1BQKBNR w KQkq - 2 3"),

    # (b) Contested central middlegames (8)
    ("mid_center", "mid_01_ruy_closed", "r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N2/PP1P1PPP/RNBQR1K1 w - - 2 10"),
    ("mid_center", "mid_02_sicilian_najdorf", "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6"),
    ("mid_center", "mid_03_french_advance", "rnbqkb1r/pp3ppp/4pn2/2ppP3/3P4/2N5/PPP2PPP/R1BQKBNR b KQkq - 0 5"),
    ("mid_center", "mid_04_kid_locked", "rnbq1rk1/ppp1ppbp/3p1np1/8/2PPP3/2N2N2/PP2BPPP/R1BQK2R b KQ - 2 6"),
    ("mid_center", "mid_05_caro_kann_cl", "rn1qkbnr/pp2pppp/2p5/3pPb2/3P4/5N2/PPP2PPP/RNBQKB1R w KQkq - 2 5"),
    ("mid_center", "mid_06_qgd_tension", "r1bq1rk1/pp1nbppp/2p1pn2/3p2B1/2PP4/2N1PN2/PP3PPP/R2QKB1R w KQ - 2 8"),
    ("mid_center", "mid_07_grunfeld_ctr", "rnbqkb1r/ppp1pp1p/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq - 0 4"),
    ("mid_center", "mid_08_open_tension", "r1bqk2r/ppp2ppp/2n2n2/3pp3/1b1PP3/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 2 6"),

    # (c) Castled-king sanctuaries: O-O / O-O-O (8)
    ("castled", "cas_01_both_oo_quiet", "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 2 7"),
    ("castled", "cas_02_w_oo_b_ooo", "2kr1bnr/ppp2ppp/2npbq2/4p3/4P3/2NPBN2/PPP2PPP/R2Q1RK1 w - - 4 8"),
    ("castled", "cas_03_w_ooo_b_oo", "r2q1rk1/ppp1bppp/2npbn2/4p3/4P3/2NPBN2/PPP2PPP/2KR1B1R w - - 4 8"),
    ("castled", "cas_04_both_ooo", "2kr1b1r/ppp2ppp/2npbq2/4p3/4P3/2NPBQ2/PPP2PPP/2KR1B1R w - - 4 9"),
    ("castled", "cas_05_oo_fianchetto", "r1bq1rk1/pp2ppbp/2np1np1/8/3PP3/2N2NP1/PP2PPBP/R1BQ1RK1 w - - 4 8"),
    ("castled", "cas_06_oo_shield_h3", "r1bq1rk1/pp3ppp/2n1pn2/2pp4/2PP4/2N1PN1P/PP3PP1/R1BQ1RK1 b - - 0 9"),
    ("castled", "cas_07_ooo_pawn_wall", "2kr1b1r/pppq1ppp/2n1pn2/3p4/3P4/2N1PN2/PPPQ1PPP/2KR1B1R w - - 4 8"),
    ("castled", "cas_08_oo_rook_lift", "r2q1rk1/ppp2ppp/2n2n2/2bpp3/2BPP3/2N2N2/PPP2PPP/R1BQ1RK1 w - - 2 8"),

    # (d) Sparse endgames (8)
    ("endgame", "end_01_kr_vs_k", "8/8/8/4k3/8/4K3/4R3/8 w - - 0 1"),
    ("endgame", "end_02_kp_vs_k_opp", "8/4k3/8/4K3/4P3/8/8/8 b - - 0 1"),
    ("endgame", "end_03_lucena", "1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1"),
    ("endgame", "end_04_rook_4p", "8/5pkp/6p1/8/4P3/5PKP/6P1/3r3R w - - 0 1"),
    ("endgame", "end_05_opp_bishops", "8/5k2/4b3/3p4/3P4/4B3/5K2/8 w - - 0 1"),
    ("endgame", "end_06_knight_endg", "8/4k3/3n1p2/4p3/4P3/3N1P2/4K3/8 w - - 0 1"),
    ("endgame", "end_07_queen_vs_p", "8/8/8/3k4/8/4K3/4p3/4Q3 w - - 0 1"),
    ("endgame", "end_08_kq_vs_k", "8/8/8/4k3/8/4K3/8/6Q1 w - - 0 1"),
]

# Matched-pair uncastled -> castled counterfactuals (identical pawns & minor/Q pieces!)
CASTLE_PAIRS: List[Tuple[str, str, str, List[Tuple[str, str]]]] = [
    (
        "pair_oo_italian",
        "O-O",
        "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 2 7",
        [("g1", "e1"), ("f1", "h1")],
    ),
    (
        "pair_oo_fianchetto",
        "O-O",
        "r1bq1rk1/pp2ppbp/2np1np1/8/3PP3/2N2NP1/PP2PPBP/R1BQ1RK1 w - - 4 8",
        [("g1", "e1"), ("f1", "h1")],
    ),
    (
        "pair_oo_shield",
        "O-O",
        "r1bq1rk1/pp3ppp/2n1pn2/2pp4/2PP4/2N1PN1P/PP3PP1/R1BQ1RK1 b - - 0 9",
        [("g1", "e1"), ("f1", "h1")],
    ),
    (
        "pair_oo_open",
        "O-O",
        "r2q1rk1/ppp2ppp/2n2n2/2bpp3/2BPP3/2N2N2/PPP2PPP/R1BQ1RK1 w - - 2 8",
        [("g1", "e1"), ("f1", "h1")],
    ),
    (
        "pair_ooo_balanced",
        "O-O-O",
        "r2q1rk1/ppp1bppp/2npbn2/4p3/4P3/2NPBN2/PPP2PPP/2KR1B1R w - - 4 8",
        [("c1", "e1"), ("d1", "a1")],
    ),
    (
        "pair_ooo_queen_d2",
        "O-O-O",
        "2kr1b1r/pppq1ppp/2n1pn2/3p4/3P4/2N1PN2/PPPQ1PPP/2KR1B1R w - - 4 8",
        [("c1", "e1"), ("d1", "a1")],
    ),
]


# ============================================================================
# Experiment H1: Spontaneous (6+2)^2 = 36 + 24 + 4 Partition on Zero-Prior v1
# ============================================================================

def build_zone_masks() -> Dict[str, List[int]]:
    zones: Dict[str, List[int]] = {
        "center_2x2": [],
        "cruciform_3x2": [],
        "corners_3x3": [],
        "interior_6x6": [],
        "margin_rim": [],
    }
    for sq in range(64):
        r, c = sq >> 3, sq & 7  # r=0 is rank 8, r=7 is rank 1; c=0 is file a, c=7 is file h
        in_mid_r = r in (3, 4)
        in_mid_c = c in (3, 4)
        if in_mid_r and in_mid_c:
            zones["center_2x2"].append(sq)
        elif in_mid_r or in_mid_c:
            zones["cruciform_3x2"].append(sq)
        else:
            zones["corners_3x3"].append(sq)

        if 1 <= r <= 6 and 1 <= c <= 6:
            zones["interior_6x6"].append(sq)
        else:
            zones["margin_rim"].append(sq)

    assert len(zones["center_2x2"]) == 4
    assert len(zones["cruciform_3x2"]) == 24
    assert len(zones["corners_3x3"]) == 36
    assert len(zones["interior_6x6"]) == 36
    assert len(zones["margin_rim"]) == 28
    assert set(zones["center_2x2"]) | set(zones["cruciform_3x2"]) | set(zones["corners_3x3"]) == set(range(64))
    assert set(zones["interior_6x6"]) | set(zones["margin_rim"]) == set(range(64))
    return zones


def field_spatial_metrics(v: List[List[float]]) -> Dict[str, List[float]]:
    norms = [0.0] * 64
    energies = [0.0] * 64
    curl_01 = [0.0] * 64
    curl_23 = [0.0] * 64
    curl_antisym_mean = [0.0] * 64
    grad_mag = [0.0] * 64
    lap_rough = [0.0] * 64

    for sq in range(64):
        r, c = sq >> 3, sq & 7
        vec = v[sq]
        e = sum(x * x for x in vec)
        energies[sq] = e
        norms[sq] = math.sqrt(e)

        # Finite differences: central on interior, one-sided on borders
        if 0 < c < 7:
            dc = [(v[sq + 1][ch] - v[sq - 1][ch]) * 0.5 for ch in range(8)]
        elif c == 0:
            dc = [v[sq + 1][ch] - v[sq][ch] for ch in range(8)]
        else:
            dc = [v[sq][ch] - v[sq - 1][ch] for ch in range(8)]

        if 0 < r < 7:
            dr = [(v[sq + 8][ch] - v[sq - 8][ch]) * 0.5 for ch in range(8)]
        elif r == 0:
            dr = [v[sq + 8][ch] - v[sq][ch] for ch in range(8)]
        else:
            dr = [v[sq][ch] - v[sq - 8][ch] for ch in range(8)]

        grad_mag[sq] = math.sqrt(sum(dc[ch] ** 2 + dr[ch] ** 2 for ch in range(8)))
        curl_01[sq] = abs(dc[1] - dr[0])
        curl_23[sq] = abs(dc[3] - dr[2])
        # Mean antisymmetric cross-derivative across adjacent channel pairs (proxy curl energy)
        curl_antisym_mean[sq] = mean([abs(dc[j + 1] - dr[j]) for j in range(0, 8, 2)])

        # Local discrete Laplacian roughness
        nbs = MO_NB[sq]
        inv_n = 1.0 / len(nbs)
        lap_sq = 0.0
        for ch in range(8):
            nb_avg = sum(v[nsq][ch] for nsq in nbs) * inv_n
            d = vec[ch] - nb_avg
            lap_sq += d * d
        lap_rough[sq] = math.sqrt(lap_sq)

    return {
        "norm": norms,
        "energy": energies,
        "curl_01": curl_01,
        "curl_23": curl_23,
        "curl_antisym_mean": curl_antisym_mean,
        "grad_mag": grad_mag,
        "lap_rough": lap_rough,
    }


def run_h1() -> Dict:
    genome_raw = json.loads(GENOME_PATH.read_text())
    ug = unpack_genome(genome_raw["quantized_floats"])

    # Sanity-check exact unpacking parity with champion_genome.json
    leak_err = abs(ug["leak"] - genome_raw["leak"])
    xray_err = abs(ug["xray"] - genome_raw["xray"])
    g_map = {k: ug["g_type"][i + 1] for i, k in enumerate(["P", "N", "B", "R", "Q", "K"])}
    g_err = max(abs(g_map[k] - genome_raw["g_charges"][k]) for k in g_map)
    assert leak_err < 1e-5 and xray_err < 1e-5 and g_err < 1e-5, (
        f"Unpacking mismatch: leak_err={leak_err}, xray_err={xray_err}, g_err={g_err}"
    )

    zones = build_zone_masks()
    zone_names = list(zones.keys())
    metric_names = ["norm", "energy", "curl_01", "curl_23", "curl_antisym_mean", "grad_mag", "lap_rough", "perturb_l2", "perturb_abs_dtrauma", "occ_rate"]

    # Accumulators overall and per family
    overall = {z: {m: [] for m in metric_names} for z in zone_names}
    overall_ch_energy = {z: [0.0] * 8 for z in zone_names}
    overall_counts = {z: 0 for z in zone_names}
    by_family: Dict[str, Dict[str, Dict[str, List[float]]]] = {}

    # Also compute empty-square-only breakdown to separate pure board geometry from piece placement!
    empty_only = {z: {m: [] for m in ["norm", "energy", "curl_01", "curl_23", "curl_antisym_mean", "grad_mag", "perturb_l2"]} for z in zone_names}

    # Check startpos parity with champion_genome.json center_norm/corner_norm
    start_board, _, _, _ = parse_fen(CORPUS[0][2])
    start_v, start_trauma, start_res = eval_field_exact(start_board, ug, persp=1, K=6)
    start_c_norm = mean([math.sqrt(sum(x * x for x in start_v[sq])) for sq in [27, 28, 35, 36]])
    start_k_norm = mean([math.sqrt(sum(x * x for x in start_v[sq])) for sq in [0, 7, 56, 63]])

    verified_fens = []
    perturb_eps = 0.1

    for fam, name, fen in CORPUS:
        info = verify_fen_legal(fen)
        info["family"] = fam
        info["name"] = name
        verified_fens.append(info)

        board, _, _, _ = parse_fen(fen)
        ctx, traj, t0, res0 = eval_field_with_traj(board, ug, persp=1, K=6)
        v0 = traj[-1]
        sm = field_spatial_metrics(v0)

        # Perturbation sensitivity across all 64 squares (unit delta on ch0 at tick 0)
        p_l2 = [0.0] * 64
        p_dt = [0.0] * 64
        for sq in range(64):
            vp, tp, _ = eval_field_exact(board, ug, persp=1, K=6, perturb_sq=sq, perturb_eps=perturb_eps, ctx=ctx, base_traj=traj)
            dsq = 0.0
            for s2 in range(64):
                a, b = vp[s2], v0[s2]
                for ch in range(8):
                    d = a[ch] - b[ch]
                    dsq += d * d
            p_l2[sq] = math.sqrt(dsq) / perturb_eps  # normalized Jacobian column L2 norm
            p_dt[sq] = abs(tp - t0) / perturb_eps

        if fam not in by_family:
            by_family[fam] = {z: {m: [] for m in metric_names} for z in zone_names}

        for z in zone_names:
            for sq in zones[z]:
                occ = 1.0 if board[sq] != 0 else 0.0
                vals = {
                    "norm": sm["norm"][sq],
                    "energy": sm["energy"][sq],
                    "curl_01": sm["curl_01"][sq],
                    "curl_23": sm["curl_23"][sq],
                    "curl_antisym_mean": sm["curl_antisym_mean"][sq],
                    "grad_mag": sm["grad_mag"][sq],
                    "lap_rough": sm["lap_rough"][sq],
                    "perturb_l2": p_l2[sq],
                    "perturb_abs_dtrauma": p_dt[sq],
                    "occ_rate": occ,
                }
                for m, val in vals.items():
                    overall[z][m].append(val)
                    by_family[fam][z][m].append(val)
                for ch in range(8):
                    overall_ch_energy[z][ch] += v0[sq][ch] ** 2
                overall_counts[z] += 1
                if occ == 0.0:
                    for m in empty_only[z]:
                        empty_only[z][m].append(vals[m])

    # Summarize zones
    overall_summary = {}
    for z in zone_names:
        overall_summary[z] = {
            "square_count": len(zones[z]),
            "means": {m: round(mean(overall[z][m]), 6) for m in metric_names},
            "stds": {m: round(stdev(overall[z][m]), 6) for m in metric_names},
            "channel_mean_sq_energy": [round(overall_ch_energy[z][ch] / overall_counts[z], 6) for ch in range(8)],
        }

    empty_summary = {
        z: {
            "empty_obs": len(empty_only[z]["norm"]),
            "means": {m: round(mean(empty_only[z][m]), 6) for m in empty_only[z]},
        }
        for z in zone_names
    }

    family_summary = {
        fam: {
            z: {m: round(mean(by_family[fam][z][m]), 6) for m in ["norm", "energy", "curl_23", "curl_antisym_mean", "grad_mag", "perturb_l2", "occ_rate"]}
            for z in zone_names
        }
        for fam in by_family
    }

    # Matched-pair causal castling sanctuary analysis
    def king_metrics(fen: str, side: int) -> Dict:
        board, _, _, _ = parse_fen(fen)
        v, trauma, _ = eval_field_exact(board, ug, persp=side, K=6)
        ksq_real = next(sq for sq, p in enumerate(board) if p == 6 * side)
        # Map real square to perspective square
        ksq_p = ksq_real if side == 1 else (7 - (ksq_real >> 3)) * 8 + (ksq_real & 7)
        fv = v[ksq_p]
        net_threat = max(0.0, fv[3] - 0.8 * fv[2])
        f8_term = abs(fv[1]) * net_threat if fv[1] < -0.15 else 0.0
        # Perturbation sensitivity at king square
        vp, tp, _ = eval_field_exact(board, ug, persp=side, K=6, perturb_sq=ksq_p, perturb_eps=perturb_eps)
        p_norm = math.sqrt(sum((vp[s][ch] - v[s][ch]) ** 2 for s in range(64) for ch in range(8))) / perturb_eps
        # Determine zone of king square
        r, c = ksq_real >> 3, ksq_real & 7
        zone = "center_2x2" if (r in (3, 4) and c in (3, 4)) else ("cruciform_3x2" if (r in (3, 4) or c in (3, 4)) else "corners_3x3")
        return {
            "king_sq": sq_to_alg(ksq_real),
            "zone": zone,
            "v_norm": round(math.sqrt(sum(x * x for x in fv)), 6),
            "ch2_own_mob": round(fv[2], 6),
            "ch3_enemy_pressure": round(fv[3], 6),
            "net_threat_f8": round(f8_term, 6),
            "king_perturb_l2": round(p_norm, 6),
            "board_trauma": round(trauma, 6),
            "king_perturb_dtrauma": round(abs(tp - trauma) / perturb_eps, 6),
        }

    castle_pair_results = []
    for label, kind, castled_fen, revert_moves in CASTLE_PAIRS:
        uncastled_fen = board_move_pieces(castled_fen, revert_moves, new_castle="K" if kind == "O-O" else "Q")
        verify_fen_legal(castled_fen)
        verify_fen_legal(uncastled_fen)
        km_castled = king_metrics(castled_fen, 1)
        km_uncastled = king_metrics(uncastled_fen, 1)
        castle_pair_results.append({
            "pair": label,
            "kind": kind,
            "uncastled": km_uncastled,
            "castled": km_castled,
            "delta_castled_minus_uncastled": {
                "board_trauma": round(km_castled["board_trauma"] - km_uncastled["board_trauma"], 6),
                "net_threat_f8": round(km_castled["net_threat_f8"] - km_uncastled["net_threat_f8"], 6),
                "ch2_own_mob": round(km_castled["ch2_own_mob"] - km_uncastled["ch2_own_mob"], 6),
                "ch3_enemy_pressure": round(km_castled["ch3_enemy_pressure"] - km_uncastled["ch3_enemy_pressure"], 6),
                "v_norm": round(km_castled["v_norm"] - km_uncastled["v_norm"], 6),
                "king_perturb_l2": round(km_castled["king_perturb_l2"] - km_uncastled["king_perturb_l2"], 6),
            },
        })

    # Aggregate castled sanctuary vs uncastled central arm
    d_trauma_all = [x["delta_castled_minus_uncastled"]["board_trauma"] for x in castle_pair_results]
    d_threat_all = [x["delta_castled_minus_uncastled"]["net_threat_f8"] for x in castle_pair_results]
    d_ch2_all = [x["delta_castled_minus_uncastled"]["ch2_own_mob"] for x in castle_pair_results]
    d_ch3_all = [x["delta_castled_minus_uncastled"]["ch3_enemy_pressure"] for x in castle_pair_results]
    d_norm_all = [x["delta_castled_minus_uncastled"]["v_norm"] for x in castle_pair_results]
    d_sens_all = [x["delta_castled_minus_uncastled"]["king_perturb_l2"] for x in castle_pair_results]

    vac_sm = field_spatial_metrics(eval_field_exact([0] * 64, ug, persp=1, K=6)[0])

    return {
        "genome_meta": {
            "w_count": genome_raw["w_count"],
            "leak": round(ug["leak"], 6),
            "xray": round(ug["xray"], 6),
            "g_charges": {k: round(v, 6) for k, v in g_map.items()},
            "unpack_max_err": round(max(leak_err, xray_err, g_err), 9),
            "startpos_verify": {
                "python_center_norm": round(start_c_norm, 6),
                "python_corner_norm": round(start_k_norm, 6),
                "python_ratio": round(start_c_norm / start_k_norm, 6),
                "json_center_norm": genome_raw["center_norm"],
                "json_corner_norm": genome_raw["corner_norm"],
                "json_ratio": genome_raw["center_vs_corner_ratio"],
                "json_metric_scope": "diagnostic-batch mean across arena games (not startpos-only)",
                "startpos_trauma": round(start_trauma, 6),
                "startpos_coh_residual": round(start_res, 6),
            },
        },
        "pure_vacuum_empty_board": {
            z: {
                m: round(mean([vac_sm[m][sq] for sq in zones[z]]), 6)
                for m in ["norm", "grad_mag", "curl_01", "curl_23", "curl_antisym_mean", "lap_rough"]
            }
            for z in zone_names
        },
        "corpus_count": len(verified_fens),
        "corpus_verified_all_legal": True,
        "corpus_summary": {
            fam: sum(1 for x in verified_fens if x["family"] == fam)
            for fam in ["sym_open", "mid_center", "castled", "endgame"]
        },
        "zones_overall": overall_summary,
        "zones_empty_only": empty_summary,
        "zones_by_family": family_summary,
        "castling_matched_pairs": {
            "pairs": castle_pair_results,
            "aggregate_mean_delta_castled_minus_uncastled": {
                "board_trauma": round(mean(d_trauma_all), 6),
                "net_threat_f8": round(mean(d_threat_all), 6),
                "ch2_own_mob": round(mean(d_ch2_all), 6),
                "ch3_enemy_pressure": round(mean(d_ch3_all), 6),
                "v_norm": round(mean(d_norm_all), 6),
                "king_perturb_l2": round(mean(d_sens_all), 6),
                "pairs_lower_trauma_when_castled": sum(1 for d in d_trauma_all if d < 0),
                "pairs_lower_threat_f8_when_castled": sum(1 for d in d_threat_all if d < 0),
                "pairs_lower_ch3_when_castled": sum(1 for d in d_ch3_all if d < 0),
                "pairs_lower_perturb_when_castled": sum(1 for d in d_sens_all if d < 0),
                "total_pairs": len(castle_pair_results),
            },
            "split_by_kind": {
                kind: {
                    "n": sum(1 for x in castle_pair_results if x["kind"] == kind),
                    "mean_d_board_trauma": round(mean([x["delta_castled_minus_uncastled"]["board_trauma"] for x in castle_pair_results if x["kind"] == kind]), 6),
                    "mean_d_net_threat_f8": round(mean([x["delta_castled_minus_uncastled"]["net_threat_f8"] for x in castle_pair_results if x["kind"] == kind]), 6),
                    "mean_d_ch3_enemy_pressure": round(mean([x["delta_castled_minus_uncastled"]["ch3_enemy_pressure"] for x in castle_pair_results if x["kind"] == kind]), 6),
                    "mean_d_king_perturb_l2": round(mean([x["delta_castled_minus_uncastled"]["king_perturb_l2"] for x in castle_pair_results if x["kind"] == kind]), 6),
                }
                for kind in ["O-O", "O-O-O"]
            },
        },
        "verified_fens": verified_fens,
    }


# ============================================================================
# Experiment H2: L_k = (k+3) * 2^k Scaling Ladder & Fixed-Tick Horizon Wall
# ============================================================================

def moore_relax_step(u: List[List[float]], L: int, lam: float, clamp: Dict[Tuple[int, int], float]) -> List[List[float]]:
    keep = 1.0 - lam
    nxt = [[0.0] * L for _ in range(L)]
    for r in range(L):
        r0 = r - 1 if r > 0 else 0
        r1 = r + 1 if r < L - 1 else L - 1
        row_out = nxt[r]
        for c in range(L):
            key = (r, c)
            if key in clamp:
                row_out[c] = clamp[key]
                continue
            c0 = c - 1 if c > 0 else 0
            c1 = c + 1 if c < L - 1 else L - 1
            s = 0.0
            cnt = 0
            for nr in range(r0, r1 + 1):
                u_nr = u[nr]
                for nc in range(c0, c1 + 1):
                    if nr == r and nc == c:
                        continue
                    s += u_nr[nc]
                    cnt += 1
            row_out[c] = keep * u[r][c] + lam * (s / cnt)
    return nxt


def run_relax(L: int, lam: float, clamp: Dict[Tuple[int, int], float], steps: int) -> List[List[float]]:
    u = [[0.0] * L for _ in range(L)]
    for (r, c), val in clamp.items():
        u[r][c] = val
    for _ in range(steps):
        u = moore_relax_step(u, L, lam, clamp)
    return u


def make_camp_clamp(L: int, camp_depth: int, top_val: float, bot_val: float | None) -> Dict[Tuple[int, int], float]:
    clamp: Dict[Tuple[int, int], float] = {}
    for r in range(camp_depth):
        for c in range(L):
            clamp[(r, c)] = top_val
    if bot_val is not None:
        for r in range(L - camp_depth, L):
            for c in range(L):
                clamp[(r, c)] = bot_val
    return clamp


def make_center_block(L: int, c_side: int) -> List[Tuple[int, int]]:
    r0 = (L - c_side) // 2
    return [(r, c) for r in range(r0, r0 + c_side) for c in range(r0, r0 + c_side)]


def run_h2(lam: float) -> Dict:
    # 1. Algebraic uniqueness check: 3a - 1 == 2a + 2 for a in 1..20
    uniqueness_rows = []
    solutions = []
    for a in range(1, 21):
        lhs = 3 * a - 1
        rhs = 2 * a + 2
        match = (lhs == rhs)
        if match:
            solutions.append({"a": a, "L": lhs})
        if a <= 8:
            uniqueness_rows.append({"a": a, "sliding_L_3a_minus_1": lhs, "formula_L_2a_plus_2": rhs, "diff": lhs - rhs, "match": match})
    assert solutions == [{"a": 3, "L": 8}]

    # 2. L_k = (k+3) * 2^k ladder for k = 0..4
    ladder = []
    for k in range(0, 5):
        L_k = (k + 3) * (2 ** k)
        c_k = 2 ** k
        rec_ok = True if k == 0 else (L_k == 2 * ((k + 2) * (2 ** (k - 1))) + 2 ** k)
        frac = Fraction(c_k * c_k, L_k * L_k)
        expected = Fraction(1, (k + 3) ** 2)
        assert frac == expected and rec_ok
        if k >= 1:
            L_prev = (k + 2) * (2 ** (k - 1))
            bottom_up = 4 * L_prev * L_prev + 4 * L_prev * c_k + c_k * c_k
            top_down = (c_k * c_k) * ((k + 3) * (k + 3))
            assert bottom_up == top_down == L_k * L_k
            dual_ok = True
        else:
            L_prev = None
            bottom_up = L_k * L_k
            top_down = L_k * L_k
            dual_ok = True
        rule_b = 5 * (2 ** k) - 2
        rule_c = 3 if k == 0 else (2 ** k + 6)
        ladder.append({
            "k": k,
            "L_k": L_k,
            "center_side_c_k": c_k,
            "center_area": c_k * c_k,
            "total_area": L_k * L_k,
            "area_fraction_exact": f"{frac.numerator}/{frac.denominator}",
            "area_fraction_float": round(float(frac), 6),
            "corner_block_L_prev": L_prev,
            "bottom_up_area": bottom_up,
            "top_down_tiles": f"{c_k}x{c_k} tiles of {k+3}x{k+3}",
            "top_down_area": top_down,
            "dual_equiv_verified": dual_ok,
            "recurrence_verified": rec_ok,
            "alt_rule_B_2L_plus_2": rule_b,
            "alt_rule_C_2k_plus_6": rule_c,
        })

    # 3. Elliptic leaky 3x3 Moore relaxation across grid sizes
    # (label, L, camp_depth_fixed, camp_depth_recursive, center_side)
    configs = [
        ("6x6_zero_seam", 6, 3, 3, 2),
        ("8x8_k1_chess", 8, 3, 3, 2),
        ("9x9_odd_throne", 9, 3, 3, 1),
        ("16x16_pure_2pow4", 16, 3, 6, 2),
        ("20x20_k2", 20, 3, 8, 4),
        ("48x48_k3", 48, 3, 20, 8),
    ]

    # Note: for fixed camp_depth=3, opposing seam width = L - 6.
    # For recursive camps, seam width = L - 2*camp_depth (0, 2, 3, 4, 4, 8).
    # For pure 1-row boundary sources, opposing distance = L - 1.
    def probe_case(L: int, camp_depth: int, c_side: int, K: int) -> Dict:
        seam_width = L - 2 * camp_depth
        # One-sided source (top camp = +1, bottom camp = 0) -> pure cross-seam arrival amplitude
        clamp_one = make_camp_clamp(L, camp_depth, 1.0, 0.0)
        u_one = run_relax(L, lam, clamp_one, K)
        # Arrival amplitude on the free row immediately adjacent to opposing bottom camp
        opp_row = L - camp_depth - 1
        arrival_opp = mean(u_one[opp_row]) if seam_width >= 1 else None
        # Also arrival at the exact opposing boundary when bottom is FREE (Neumann) for true reach test
        clamp_free = make_camp_clamp(L, camp_depth, 1.0, None)
        u_free = run_relax(L, lam, clamp_free, K)
        arrival_opp_boundary = mean(u_free[L - 1])
        arrival_opp_camp_edge = mean(u_free[L - camp_depth])

        # Bipolar opposing sources (+1 top, -1 bottom) -> center-seam shear gradient
        clamp_bi = make_camp_clamp(L, camp_depth, 1.0, -1.0)
        u_bi = run_relax(L, lam, clamp_bi, K)
        max_shear = 0.0
        for r in range(L - 1):
            for c in range(L):
                g = abs(u_bi[r + 1][c] - u_bi[r][c])
                if g > max_shear:
                    max_shear = g
        mid_r = (L - 1) // 2
        mid_seam_grad = mean([abs(u_bi[mid_r + 1][c] - u_bi[mid_r][c]) for c in range(L)])

        # Green's weight on center block: unit impulse at (0, L//2) vs center block source clamped to +1
        center_cells = make_center_block(L, c_side)
        clamp_g: Dict[Tuple[int, int], float] = {}
        for i in range(L):
            clamp_g[(0, i)] = 0.0
            clamp_g[(L - 1, i)] = 0.0
            clamp_g[(i, 0)] = 0.0
            clamp_g[(i, L - 1)] = 0.0
        for rc in center_cells:
            clamp_g[rc] = 1.0
        u_g = run_relax(L, lam, clamp_g, K)
        # Normalized mean harmonic weight over all non-source cells & total Green mass
        center_set = set(center_cells)
        free_vals = [u_g[r][c] for r in range(L) for c in range(L) if (r, c) not in clamp_g]
        mean_green_outside = mean(free_vals) if free_vals else 0.0
        # Weight fraction on center block relative to total field integral
        tot_mass = sum(u_g[r][c] for r in range(L) for c in range(L))
        center_mass_frac = (len(center_cells) / tot_mass) if tot_mass > 0 else 0.0

        return {
            "seam_width": seam_width,
            "ticks_K": K,
            "opp_camp_edge_amp_free": arrival_opp_camp_edge,
            "opp_boundary_amp_free": arrival_opp_boundary,
            "opp_adj_amp_dirichlet": arrival_opp,
            "horizon_wall_hit": (arrival_opp_camp_edge == 0.0),
            "mid_seam_shear_grad": mid_seam_grad,
            "max_vertical_shear": max_shear,
            "green_mean_outside": mean_green_outside,
            "green_center_mass_frac": center_mass_frac,
        }

    # Note on runtime: for 48x48 at K=2*L=96, Python runs ~2304*96 = 221k cell updates (~0.25s) per solve.
    relax_results = []
    for label, L, b_fixed, b_rec, c_side in configs:
        k_scaled = 2 * L
        # Fixed 3-rank home camps (seam = L - 6)
        f_k6 = probe_case(L, b_fixed, c_side, 6)
        f_ks = probe_case(L, b_fixed, c_side, k_scaled)
        # Recursive L_{k-1} camps (on L_k grids: seam = 2^k)
        r_k6 = probe_case(L, b_rec, c_side, 6)
        r_ks = probe_case(L, b_rec, c_side, k_scaled)
        # Single-row edge Dirichlet (distance = L - 1)
        e_k6 = probe_case(L, 1, c_side, 6)
        e_ks = probe_case(L, 1, c_side, k_scaled)

        # Round nicely
        def rnd(d: Dict) -> Dict:
            return {k: (round(v, 8) if isinstance(v, float) else v) for k, v in d.items()}

        relax_results.append({
            "label": label,
            "L": L,
            "center_side": c_side,
            "fixed_3row_camp": {"camp_depth": b_fixed, "K6": rnd(f_k6), "K_2L": rnd(f_ks)},
            "recursive_camp": {"camp_depth": b_rec, "K6": rnd(r_k6), "K_2L": rnd(r_ks)},
            "edge_1row_source": {"camp_depth": 1, "K6": rnd(e_k6), "K_2L": rnd(e_ks)},
        })

    # Compute exact stationary Green's weight on center block for L_k using SOR
    stationary_green = []
    for label, L, b_fixed, b_rec, c_side in configs:
        center_cells = make_center_block(L, c_side)
        cset = set(center_cells)
        u = [[0.0] * L for _ in range(L)]
        for rc in center_cells:
            u[rc[0]][rc[1]] = 1.0
        omega = 1.6 if L <= 16 else 1.8
        iters = 0
        max_delta = 1.0
        while iters < 2000 and max_delta > 1e-8:
            max_delta = 0.0
            for r in range(1, L - 1):
                for c in range(1, L - 1):
                    if (r, c) in cset:
                        continue
                    avg = (
                        u[r - 1][c - 1] + u[r - 1][c] + u[r - 1][c + 1]
                        + u[r][c - 1] + u[r][c + 1]
                        + u[r + 1][c - 1] + u[r + 1][c] + u[r + 1][c + 1]
                    ) * 0.125
                    nv = (1.0 - omega) * u[r][c] + omega * avg
                    d = abs(nv - u[r][c])
                    if d > max_delta:
                        max_delta = d
                    u[r][c] = nv
            iters += 1
        tot_mass = sum(u[r][c] for r in range(L) for c in range(L))
        center_area_frac = len(center_cells) / (L * L)
        green_center_mass_frac = len(center_cells) / tot_mass
        mean_u_domain = tot_mass / (L * L)
        stationary_green.append({
            "label": label,
            "L": L,
            "center_side": c_side,
            "center_area_frac": round(center_area_frac, 6),
            "stationary_mean_green": round(mean_u_domain, 6),
            "stationary_center_mass_frac": round(green_center_mass_frac, 6),
            "sor_iters": iters,
            "max_residual": round(max_delta, 10),
        })

    return {
        "lambda_chess_v1": round(lam, 6),
        "uniqueness_a_1_to_20": {
            "solutions": solutions,
            "sample_a_1_to_8": uniqueness_rows,
        },
        "ladder_k_0_to_4": ladder,
        "relaxation_probes": relax_results,
        "stationary_harmonic_green": stationary_green,
    }


# ============================================================================
# Experiment H3: Discrete Rotation + Scaling on Gaussian Integers Z[i]
# ============================================================================

def run_h3() -> Dict:
    seed_3x3 = [complex(x, y) for y in (-1, 0, 1) for x in (-1, 0, 1)]
    # Adjacent pairs in the 3x3 seed (4-connected edges, length = 1)
    adj_edges = []
    for i, p in enumerate(seed_3x3):
        for j, q in enumerate(seed_3x3):
            if i < j and abs(p - q) == 1.0:
                adj_edges.append((i, j))
    assert len(adj_edges) == 12

    def check_rational_pi_fraction(a: int, b: int, max_n: int = 200) -> Dict:
        z = complex(a, b)
        zi = 1
        zr = 0
        # Exact integer arithmetic!
        cur_re, cur_im = 1, 0
        first_align = None
        for n in range(1, max_n + 1):
            cur_re, cur_im = cur_re * a - cur_im * b, cur_re * b + cur_im * a
            if cur_im == 0 or cur_re == 0:
                first_align = n
                break
        # Check mod-90 angular recurrence over 10000 steps (floating cross-check)
        theta = math.atan2(b, a)
        min_gap_90 = min(
            min((n * math.degrees(theta)) % 90.0, 90.0 - ((n * math.degrees(theta)) % 90.0))
            for n in range(1, 10001)
        )
        return {
            "first_exact_axis_align_n_le_200": first_align,
            "is_axis_periodic": first_align is not None,
            "min_dist_to_90deg_over_10000_steps": round(min_gap_90, 8),
        }

    def analyze_generator(label: str, a: int, b: int) -> Dict:
        w = complex(a, b)
        det1 = a * a + b * b
        theta_deg = math.degrees(math.atan2(b, a))
        # Matrix M = [[a, -b], [b, a]] = sigma*I + omega*J
        sigma, omega = float(a), float(b)
        sym_frac = (sigma * sigma) / (sigma * sigma + omega * omega)
        skew_frac = (omega * omega) / (sigma * sigma + omega * omega)

        steps = []
        cur_re, cur_im = 1, 0
        prev_pts = list(seed_3x3)
        for n in range(0, 7):
            wn = complex(cur_re, cur_im)
            pts = [wn * p for p in seed_3x3]
            cum_ang = math.degrees(math.atan2(b, a)) * n
            mod90 = cum_ang % 90.0
            dist_axis = min(mod90, 90.0 - mod90)
            aligned = (cur_re == 0 or cur_im == 0)

            # Edge length dilation (adjacent points in transformed 3x3 lattice)
            edge_eucl = max(abs(pts[i] - pts[j]) for i, j in adj_edges)
            edge_cheb = max(max(abs((pts[i] - pts[j]).real), abs((pts[i] - pts[j]).imag)) for i, j in adj_edges)
            # Single-tick displacement of any point from step n-1 to n
            if n == 0:
                tick_jump_eucl = 0.0
                tick_jump_cheb = 0.0
            else:
                tick_jump_eucl = max(abs(pts[i] - prev_pts[i]) for i in range(len(pts)))
                tick_jump_cheb = max(max(abs((pts[i] - prev_pts[i]).real), abs((pts[i] - prev_pts[i]).imag)) for i in range(len(pts)))

            # Exceeds 3x3 Moore hop speed-of-light (1 cell/tick)?
            exceeds_moore_c = (edge_cheb > 1.0)
            steps.append({
                "n": n,
                "z_n": f"{cur_re}{'+' if cur_im >= 0 else ''}{cur_im}i",
                "re": cur_re,
                "im": cur_im,
                "det_area_scale": det1 ** n,
                "linear_scale": round(math.sqrt(det1 ** n), 6),
                "cum_angle_deg": round(cum_ang, 4),
                "angle_mod_90_deg": round(mod90, 4),
                "dist_to_grid_axis_deg": round(dist_axis, 4),
                "exact_grid_aligned": aligned,
                "nn_edge_eucl": round(edge_eucl, 4),
                "nn_edge_cheb": round(edge_cheb, 4),
                "max_tick_jump_eucl": round(tick_jump_eucl, 4),
                "max_tick_jump_cheb": round(tick_jump_cheb, 4),
                "exceeds_moore_hop_1": exceeds_moore_c,
            })
            prev_pts = pts
            cur_re, cur_im = cur_re * a - cur_im * b, cur_re * b + cur_im * a

        return {
            "label": label,
            "a": a,
            "b": b,
            "det_per_step": det1,
            "step_angle_deg": round(theta_deg, 6),
            "matrix_decomp": {
                "sigma_radial": sigma,
                "omega_rotational": omega,
                "trace_div": 2.0 * sigma,
                "curl_2omega": 2.0 * omega,
                "eigenvalues": f"{a} +/- {b}i",
                "symmetric_energy_frac": round(sym_frac, 6),
                "skew_energy_frac": round(skew_frac, 6),
            },
            "alignment_check": check_rational_pi_fraction(a, b, max_n=200),
            "steps_n_0_to_6": steps,
        }

    # Note the hidden identity: (2+i)^2 = 3+4i, and i*(2-i)^2 = 4+3i!
    id_check = ((2 + 1j) ** 2 == (3 + 4j)) and (1j * ((2 - 1j) ** 2) == (4 + 3j))
    assert id_check

    generators = [
        analyze_generator("quincunx_1_1", 1, 1),
        analyze_generator("niven_2_1", 2, 1),
        analyze_generator("niven_3_2", 3, 2),
        analyze_generator("pythag_4_3", 4, 3),
    ]

    # Counter-rotating conjugate averaging: 0.5 * ((1+i)^n + (1-i)^n)
    # AND alternating +-45 deg step: z_n = (1+i) z_{n-1} if odd else (1-i) z_{n-1}
    counter_rot = []
    wp, wm = 1 + 1j, 1 - 1j
    alt_z = 1 + 0j
    for n in range(0, 7):
        avg_c = 0.5 * (wp ** n + wm ** n)
        if n > 0:
            alt_z = alt_z * (wp if n % 2 == 1 else wm)
        cum_alt_ang = math.degrees(math.atan2(alt_z.imag, alt_z.real))
        counter_rot.append({
            "n": n,
            "avg_half_sum": f"{round(avg_c.real, 4)}{'+' if avg_c.imag >= 0 else ''}{round(avg_c.imag, 4)}i",
            "avg_scalar_value": round(avg_c.real, 6),
            "avg_abs_imag_torque": round(abs(avg_c.imag), 10),
            "avg_det_area": round(abs(avg_c) ** 2, 6),
            "alt_pm45_z": f"{int(round(alt_z.real))}{'+' if round(alt_z.imag) >= 0 else ''}{int(round(alt_z.imag))}i",
            "alt_pm45_det_area": int(round(abs(alt_z) ** 2)),
            "alt_pm45_angle_deg": round(cum_alt_ang, 4),
            "alt_net_torque_zero": (n % 2 == 0 and round(alt_z.imag) == 0),
        })

    # Vertex-vs-cell precession offset on a 2x2 even center {(0,0),(1,0),(0,1),(1,1)}
    center_2x2 = [complex(0, 0), complex(1, 0), complex(0, 1), complex(1, 1)]
    vertex = complex(0.5, 0.5)
    precession = []
    for n in range(0, 7):
        wn = (1 + 1j) ** n
        # Rotate around crosshair vertex (0.5, 0.5)
        pts_v = [vertex + wn * (p - vertex) for p in center_2x2]
        cent_v = sum(pts_v) / 4.0
        drift_v = abs(cent_v - vertex)
        # Rotate around single cell (0, 0)
        pts_c = [wn * p for p in center_2x2]
        cent_c = sum(pts_c) / 4.0
        drift_c = abs(cent_c - vertex)
        dist_origin_c = abs(cent_c)
        exact_offset = math.sqrt(0.5) * abs(wn - 1.0)
        exact_origin = math.sqrt(0.5) * (2.0 ** (n / 2.0))
        assert abs(drift_c - exact_offset) < 1e-9
        assert abs(dist_origin_c - exact_origin) < 1e-9
        precession.append({
            "n": n,
            "vertex_pivot_centroid_drift": round(drift_v, 10),
            "cell_pivot_centroid": [round(cent_c.real, 4), round(cent_c.imag, 4)],
            "cell_pivot_offset_from_vertex": round(drift_c, 6),
            "exact_offset_sqrt_half_abs_wn_minus_1": round(exact_offset, 6),
            "cell_pivot_dist_from_origin": round(dist_origin_c, 6),
            "exact_origin_sqrt_half_2_pow_n_half": round(exact_origin, 6),
        })

    return {
        "pythagorean_identity_4_3_eq_i_2_minus_i_sq": id_check,
        "generators": generators,
        "counter_rotating_stabilization": counter_rot,
        "vertex_vs_cell_precession_2x2": precession,
        "matrix_decomp_counter_rot_pair": {
            "half_sum_matrix": "0.5 * (M + M^T) = sigma * I = 1 * I (per step)",
            "net_skew_omega": 0.0,
            "symmetric_energy_frac": 1.0,
            "skew_energy_frac": 0.0,
            "product_identity": "(1+i)(1-i) = 2 (pure area doubling, zero net angle)",
        },
    }


def main() -> None:
    t0 = time.perf_counter()
    h1 = run_h1()
    t1 = time.perf_counter()
    h2 = run_h2(h1["genome_meta"]["leak"])
    t2 = time.perf_counter()
    h3 = run_h3()
    t3 = time.perf_counter()

    payload = {
        "meta": {
            "script": "exploring_related_math/experiments/test_hidden_algebra_lattice.py",
            "python_stdlib_only": True,
            "deterministic": True,
            "runtime_seconds": {
                "H1": round(t1 - t0, 3),
                "H2": round(t2 - t1, 3),
                "H3": round(t3 - t2, 3),
                "total": round(t3 - t0, 3),
            },
        },
        "H1_zero_prior_partition_and_castling": h1,
        "H2_lattice_scaling_and_horizon": h2,
        "H3_gaussian_rotation_scaling": h3,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2) + "\n")
    print(f"Wrote {OUT_PATH} in {t3 - t0:.2f}s (H1={t1-t0:.2f}s, H2={t2-t1:.2f}s, H3={t3-t2:.2f}s)")


if __name__ == "__main__":
    main()
