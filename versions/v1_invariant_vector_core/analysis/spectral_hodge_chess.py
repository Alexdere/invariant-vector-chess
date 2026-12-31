#!/usr/bin/env python3
"""Pure Python 3.12 stdlib Spectral-Hodge Chess Experiment Suite.

Implements:
  1. Verified headless legal chess engine (perft(1)=20, perft(2)=400, perft(3)=8902).
  2. Experiment A: Zero-assumption piece value emergence from pure lattice
     operator geometry across 300 uniform random legal boards (depths 6..60 plies).
  3. Experiment B: Exact discrete Hodge-Helmholtz decomposition (grad + curl* + harmonic)
     of color-signed pressure flows on 5 archetypal verified legal chess positions.

Zero external dependencies (stdlib only). Outputs reproducible JSON to
analysis/results_spectral_hodge.json.
"""
from __future__ import annotations

import json
import math
import random
import time
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

# Piece encodings: +1..+6 = White P,N,B,R,Q,K | -1..-6 = Black p,n,b,r,q,k
# Board indexing: sq = r * 8 + c, where r=0 is rank 8 (a8=0), r=7 is rank 1 (h1=63)
PIECE_NAMES = {1: "P", 2: "N", 3: "B", 4: "R", 5: "Q", 6: "K"}
FEN_TO_PIECE = {
    "P": 1, "N": 2, "B": 3, "R": 4, "Q": 5, "K": 6,
    "p": -1, "n": -2, "b": -3, "r": -4, "q": -5, "k": -6,
}
KNIGHT_D = ((-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1))
KING_D = ((-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1))
ROOK_D = ((-1, 0), (1, 0), (0, -1), (0, 1))
BISH_D = ((-1, -1), (-1, 1), (1, -1), (1, 1))
QUEEN_D = ROOK_D + BISH_D

FILES = "abcdefgh"
RANKS = "87654321"

CLASSICAL_VALS = {"P": 1.0, "N": 3.0, "B": 3.25, "R": 5.0, "Q": 9.0}
DOC_VALS = {"P": 1.0, "N": 3.1, "B": 3.25, "R": 5.0, "Q": 9.2}


def sq_to_alg(sq: int) -> str:
    return f"{FILES[sq & 7]}{RANKS[sq >> 3]}"


def alg_to_sq(s: str) -> int:
    return (8 - int(s[1])) * 8 + FILES.index(s[0])


def in_b(r: int, c: int) -> bool:
    return 0 <= r < 8 and 0 <= c < 8


@dataclass(frozen=True)
class Move:
    f: int
    t: int
    promo: int = 0
    ep_cap: bool = False
    castle: int = 0  # 1=kingside, 2=queenside


@dataclass
class State:
    b: list[int]
    turn: int      # +1 White, -1 Black
    castle: int    # 1=WK, 2=WQ, 4=BK, 8=BQ
    ep: int        # target square index or -1
    halfmove: int = 0
    fullmove: int = 1


def parse_fen(fen: str) -> State:
    parts = fen.strip().split()
    rows = parts[0].split("/")
    assert len(rows) == 8, f"Invalid FEN rows: {fen}"
    b = [0] * 64
    for r, row in enumerate(rows):
        c = 0
        for ch in row:
            if ch.isdigit():
                c += int(ch)
            else:
                b[r * 8 + c] = FEN_TO_PIECE[ch]
                c += 1
        assert c == 8, f"Invalid FEN row width: {row}"
    turn = 1 if parts[1] == "w" else -1
    castle = 0
    if "K" in parts[2]:
        castle |= 1
    if "Q" in parts[2]:
        castle |= 2
    if "k" in parts[2]:
        castle |= 4
    if "q" in parts[2]:
        castle |= 8
    ep = -1 if parts[3] == "-" else alg_to_sq(parts[3])
    halfmove = int(parts[4]) if len(parts) > 4 else 0
    fullmove = int(parts[5]) if len(parts) > 5 else 1
    return State(b=b, turn=turn, castle=castle, ep=ep, halfmove=halfmove, fullmove=fullmove)


def init_state() -> State:
    return parse_fen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")


def is_square_attacked(b: list[int], sq: int, by_side: int) -> bool:
    r, c = sq >> 3, sq & 7
    pr = r + by_side
    if 0 <= pr < 8:
        if c > 0 and b[pr * 8 + c - 1] == by_side:
            return True
        if c < 7 and b[pr * 8 + c + 1] == by_side:
            return True
    kn = 2 * by_side
    for dr, dc in KNIGHT_D:
        nr, nc = r + dr, c + dc
        if 0 <= nr < 8 and 0 <= nc < 8 and b[nr * 8 + nc] == kn:
            return True
    kg = 6 * by_side
    for dr, dc in KING_D:
        nr, nc = r + dr, c + dc
        if 0 <= nr < 8 and 0 <= nc < 8 and b[nr * 8 + nc] == kg:
            return True
    rk, qn = 4 * by_side, 5 * by_side
    for dr, dc in ROOK_D:
        nr, nc = r + dr, c + dc
        while 0 <= nr < 8 and 0 <= nc < 8:
            p = b[nr * 8 + nc]
            if p != 0:
                if p == rk or p == qn:
                    return True
                break
            nr += dr
            nc += dc
    bs = 3 * by_side
    for dr, dc in BISH_D:
        nr, nc = r + dr, c + dc
        while 0 <= nr < 8 and 0 <= nc < 8:
            p = b[nr * 8 + nc]
            if p != 0:
                if p == bs or p == qn:
                    return True
                break
            nr += dr
            nc += dc
    return False


def apply_move(st: State, m: Move) -> State:
    b = st.b.copy()
    p = b[m.f]
    ap = abs(p)
    s = st.turn
    is_cap = b[m.t] != 0 or m.ep_cap
    castle = st.castle
    ep = -1
    b[m.t] = m.promo * s if m.promo else p
    b[m.f] = 0
    if m.ep_cap:
        b[m.t + s * 8] = 0
    if ap == 1 and abs(m.t - m.f) == 16:
        ep = (m.f + m.t) >> 1
    if m.castle == 1:
        b[m.t - 1] = b[m.t + 1]
        b[m.t + 1] = 0
    elif m.castle == 2:
        b[m.t + 1] = b[m.t - 2]
        b[m.t - 2] = 0
    if m.f == 60 or m.t == 60:
        castle &= ~3
    if m.f == 63 or m.t == 63:
        castle &= ~1
    if m.f == 56 or m.t == 56:
        castle &= ~2
    if m.f == 4 or m.t == 4:
        castle &= ~12
    if m.f == 7 or m.t == 7:
        castle &= ~4
    if m.f == 0 or m.t == 0:
        castle &= ~8
    halfmove = 0 if (ap == 1 or is_cap) else st.halfmove + 1
    fullmove = st.fullmove + (1 if s == -1 else 0)
    return State(b=b, turn=-s, castle=castle, ep=ep, halfmove=halfmove, fullmove=fullmove)


def legal_moves(st: State) -> list[Move]:
    b = st.b
    s = st.turn
    pseudo: list[Move] = []
    for sq in range(64):
        p = b[sq]
        if p * s <= 0:
            continue
        ap = abs(p)
        r, c = sq >> 3, sq & 7
        if ap == 1:
            d = -s
            nr = r + d
            promo_r = 0 if s == 1 else 7
            start_r = 6 if s == 1 else 1
            if 0 <= nr < 8 and b[nr * 8 + c] == 0:
                if nr == promo_r:
                    for pr in (5, 4, 3, 2):
                        pseudo.append(Move(sq, nr * 8 + c, promo=pr))
                else:
                    pseudo.append(Move(sq, nr * 8 + c))
                    if r == start_r and b[(r + 2 * d) * 8 + c] == 0:
                        pseudo.append(Move(sq, (r + 2 * d) * 8 + c))
            for dc in (-1, 1):
                nc = c + dc
                if 0 <= nr < 8 and 0 <= nc < 8:
                    tsq = nr * 8 + nc
                    if b[tsq] * s < 0:
                        if nr == promo_r:
                            for pr in (5, 4, 3, 2):
                                pseudo.append(Move(sq, tsq, promo=pr))
                        else:
                            pseudo.append(Move(sq, tsq))
                    elif tsq == st.ep:
                        pseudo.append(Move(sq, tsq, ep_cap=True))
        elif ap == 2 or ap == 6:
            dirs = KNIGHT_D if ap == 2 else KING_D
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                if 0 <= nr < 8 and 0 <= nc < 8:
                    tsq = nr * 8 + nc
                    if b[tsq] * s <= 0:
                        pseudo.append(Move(sq, tsq))
            if ap == 6:
                if s == 1 and sq == 60 and not is_square_attacked(b, 60, -1):
                    if (st.castle & 1) and not b[61] and not b[62] and not is_square_attacked(b, 61, -1) and not is_square_attacked(b, 62, -1):
                        pseudo.append(Move(60, 62, castle=1))
                    if (st.castle & 2) and not b[59] and not b[58] and not b[57] and not is_square_attacked(b, 59, -1) and not is_square_attacked(b, 58, -1):
                        pseudo.append(Move(60, 58, castle=2))
                elif s == -1 and sq == 4 and not is_square_attacked(b, 4, 1):
                    if (st.castle & 4) and not b[5] and not b[6] and not is_square_attacked(b, 5, 1) and not is_square_attacked(b, 6, 1):
                        pseudo.append(Move(4, 6, castle=1))
                    if (st.castle & 8) and not b[3] and not b[2] and not b[1] and not is_square_attacked(b, 3, 1) and not is_square_attacked(b, 2, 1):
                        pseudo.append(Move(4, 2, castle=2))
        else:
            dirs = ROOK_D if ap == 4 else (BISH_D if ap == 3 else QUEEN_D)
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                while 0 <= nr < 8 and 0 <= nc < 8:
                    tsq = nr * 8 + nc
                    tp = b[tsq]
                    if tp == 0:
                        pseudo.append(Move(sq, tsq))
                    else:
                        if tp * s < 0:
                            pseudo.append(Move(sq, tsq))
                        break
                    nr += dr
                    nc += dc
    king_code = 6 * s
    leg: list[Move] = []
    for m in pseudo:
        nxt = apply_move(st, m)
        ksq = -1
        for i in range(64):
            if nxt.b[i] == king_code:
                ksq = i
                break
        if ksq != -1 and not is_square_attacked(nxt.b, ksq, -s):
            leg.append(m)
    return leg


def is_position_legal(st: State) -> bool:
    wk = [i for i, p in enumerate(st.b) if p == 6]
    bk = [i for i, p in enumerate(st.b) if p == -6]
    if len(wk) != 1 or len(bk) != 1:
        return False
    # The side NOT to move must not be in check
    opp = -st.turn
    opp_k = wk[0] if opp == 1 else bk[0]
    if is_square_attacked(st.b, opp_k, st.turn):
        return False
    # Castling rights must match home king/rook placement
    if (st.castle & 1) and not (st.b[60] == 6 and st.b[63] == 4):
        return False
    if (st.castle & 2) and not (st.b[60] == 6 and st.b[56] == 4):
        return False
    if (st.castle & 4) and not (st.b[4] == -6 and st.b[7] == -4):
        return False
    if (st.castle & 8) and not (st.b[4] == -6 and st.b[0] == -4):
        return False
    # No pawns on rank 1 or 8
    for c in range(8):
        if abs(st.b[c]) == 1 or abs(st.b[56 + c]) == 1:
            return False
    return True


def perft(st: State, depth: int) -> int:
    if depth == 0:
        return 1
    moves = legal_moves(st)
    if depth == 1:
        return len(moves)
    total = 0
    for m in moves:
        total += perft(apply_move(st, m), depth - 1)
    return total


def piece_attack_targets(b: list[int], sq: int) -> list[int]:
    """Pseudo-legal attack/control squares from sq (including friendly-occupied defended squares)."""
    p = b[sq]
    if p == 0:
        return []
    s = 1 if p > 0 else -1
    ap = abs(p)
    r, c = sq >> 3, sq & 7
    targets: list[int] = []
    if ap == 1:
        nr = r - s
        if 0 <= nr < 8:
            if c > 0:
                targets.append(nr * 8 + c - 1)
            if c < 7:
                targets.append(nr * 8 + c + 1)
    elif ap == 2 or ap == 6:
        dirs = KNIGHT_D if ap == 2 else KING_D
        for dr, dc in dirs:
            nr, nc = r + dr, c + dc
            if 0 <= nr < 8 and 0 <= nc < 8:
                targets.append(nr * 8 + nc)
    else:
        dirs = ROOK_D if ap == 4 else (BISH_D if ap == 3 else QUEEN_D)
        for dr, dc in dirs:
            nr, nc = r + dr, c + dc
            while 0 <= nr < 8 and 0 <= nc < 8:
                tsq = nr * 8 + nc
                targets.append(tsq)
                if b[tsq] != 0:
                    break
                nr += dr
                nc += dc
    return targets


def build_interaction_edges(b: list[int], xray_weight: float = 0.25) -> tuple[list[tuple[int, int]], list[float], dict[str, int]]:
    """Build undirected canonical edges (u<v) and color-signed net pressure flow F.

    Zero-assumption unit-scale interaction weights (White = +1, Black = -1):
      - Direct pseudo-legal attack / friendly defense: 1.0
      - Quiet pawn push (forward non-capture): 0.5
      - Blocker-attenuated X-ray ray beyond 1st blocker (stop after 2nd blocker): xray_weight (0.25)
    """
    edge_flow: dict[tuple[int, int], float] = defaultdict(float)
    counts = {"direct_attacks": 0, "pawn_pushes": 0, "xray_rays": 0}

    for u in range(64):
        p = b[u]
        if p == 0:
            continue
        s = 1 if p > 0 else -1
        ap = abs(p)
        r, c = u >> 3, u & 7

        def add_dir_flow(v: int, w: float, kind: str) -> None:
            counts[kind] += 1
            if u < v:
                edge_flow[(u, v)] += s * w
            else:
                edge_flow[(v, u)] -= s * w

        if ap == 1:
            nr = r - s
            if 0 <= nr < 8:
                for dc in (-1, 1):
                    nc = c + dc
                    if 0 <= nc < 8:
                        add_dir_flow(nr * 8 + nc, 1.0, "direct_attacks")
                fwd = nr * 8 + c
                if b[fwd] == 0:
                    add_dir_flow(fwd, 0.5, "pawn_pushes")
        elif ap == 2 or ap == 6:
            dirs = KNIGHT_D if ap == 2 else KING_D
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                if 0 <= nr < 8 and 0 <= nc < 8:
                    add_dir_flow(nr * 8 + nc, 1.0, "direct_attacks")
        else:
            dirs = ROOK_D if ap == 4 else (BISH_D if ap == 3 else QUEEN_D)
            for dr, dc in dirs:
                blockers = 0
                nr, nc = r + dr, c + dc
                while 0 <= nr < 8 and 0 <= nc < 8:
                    v = nr * 8 + nc
                    if blockers == 0:
                        add_dir_flow(v, 1.0, "direct_attacks")
                    elif blockers == 1:
                        add_dir_flow(v, xray_weight, "xray_rays")
                    if b[v] != 0:
                        blockers += 1
                        if blockers >= 2:
                            break
                    nr += dr
                    nc += dc

    edges = sorted(edge_flow.keys())
    flows = [edge_flow[e] for e in edges]
    return edges, flows, counts


def pagerank_64(b: list[int], damping: float = 0.85, max_iter: int = 80, tol: float = 1e-12) -> list[float]:
    """Compute stationary PageRank vector on the 64-square occupied-board attack operator."""
    out_adj: list[list[int]] = [[] for _ in range(64)]
    for sq in range(64):
        if b[sq] != 0:
            out_adj[sq] = piece_attack_targets(b, sq)
    base = (1.0 - damping) / 64.0
    pr = [1.0 / 64.0] * 64
    for _ in range(max_iter):
        dangling = sum(pr[sq] for sq in range(64) if not out_adj[sq])
        nxt = [base + damping * dangling / 64.0] * 64
        for sq in range(64):
            nbrs = out_adj[sq]
            if nbrs:
                share = damping * pr[sq] / len(nbrs)
                for v in nbrs:
                    nxt[v] += share
        err = sum(abs(nxt[i] - pr[i]) for i in range(64))
        pr = nxt
        if err < tol:
            break
    return pr


def pearson_r(xs: list[float], ys: list[float]) -> float:
    n = len(xs)
    mx = sum(xs) / n
    my = sum(ys) / n
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    return num / (dx * dy) if dx > 0 and dy > 0 else 0.0


def _ranks(vals: list[float]) -> list[float]:
    idx = sorted(range(len(vals)), key=lambda i: vals[i])
    ranks = [0.0] * len(vals)
    i = 0
    while i < len(vals):
        j = i
        while j + 1 < len(vals) and vals[idx[j + 1]] == vals[idx[i]]:
            j += 1
        avg_rank = 0.5 * (i + j) + 1.0
        for k in range(i, j + 1):
            ranks[idx[k]] = avg_rank
        i = j + 1
    return ranks


def spearman_rho(xs: list[float], ys: list[float]) -> float:
    return pearson_r(_ranks(xs), _ranks(ys))


def sample_random_legal_boards(n_boards: int = 300, seed: int = 20261230) -> list[State]:
    """Sample n_boards via pure uniform random legal walks at depths 6..60 plies (zero eval)."""
    rng = random.Random(seed)
    boards: list[State] = []
    attempts = 0
    while len(boards) < n_boards:
        attempts += 1
        target_depth = rng.randint(6, 60)
        st = init_state()
        ok = True
        for _ in range(target_depth):
            mv = legal_moves(st)
            if not mv:
                ok = False
                break
            st = apply_move(st, rng.choice(mv))
        if ok and legal_moves(st):
            boards.append(st)
    print(f"Sampled {len(boards)} random legal boards in {attempts} walks (seed={seed}).")
    return boards


def run_experiment_a(boards: list[State]) -> dict:
    """Experiment A: Zero-assumption piece value emergence from lattice operator geometry."""
    sums = {
        t: {
            "count": 0,
            "legal_move_deg": 0.0,
            "attack_reach": 0.0,
            "pagerank_influence": 0.0,
            "king_zone_constriction": 0.0,
            "pin_holonomy_restriction": 0.0,
            "opp_mobility_unlock": 0.0,
            "legal_count_obs": 0,
            "opp_removal_obs": 0,
        }
        for t in range(1, 7)
    }

    for st in boards:
        b = st.b
        pr = pagerank_64(b)
        side = st.turn
        # Legal move counts for side-to-move
        lm_side = legal_moves(st)
        lm_by_sq: dict[int, int] = defaultdict(int)
        for m in lm_side:
            lm_by_sq[m.f] += 1

        # Also flip turn (only for measuring opponent legal-move baseline if opp king not in check)
        opp_base_by_turn: dict[int, tuple[int, set[tuple[int, int, int]]] | None] = {}
        for s_own in (1, -1):
            s_opp = -s_own
            own_k = b.index(6 * s_own)
            if not is_square_attacked(b, own_k, s_opp):
                opp_st = State(b=b.copy(), turn=s_opp, castle=0, ep=-1)
                opp_mvs = legal_moves(opp_st)
                opp_set = {(m.f, m.t, m.promo) for m in opp_mvs}
                opp_base_by_turn[s_own] = (len(opp_mvs), opp_set)
            else:
                opp_base_by_turn[s_own] = None

        # King neighborhood (3x3 ring around enemy King, up to 8 adjacent squares + King square)
        k_pos = {1: b.index(6), -1: b.index(-6)}
        k_zone: dict[int, set[int]] = {}
        for ks in (1, -1):
            kr, kc = k_pos[ks] >> 3, k_pos[ks] & 7
            zone = set()
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    if 0 <= kr + dr < 8 and 0 <= kc + dc < 8:
                        zone.add((kr + dr) * 8 + (kc + dc))
            k_zone[ks] = zone

        for sq in range(64):
            p = b[sq]
            if p == 0:
                continue
            s = 1 if p > 0 else -1
            ap = abs(p)
            rec = sums[ap]
            rec["count"] += 1

            # (i) Mean legal move degree (observed when piece's side is to move)
            if s == side:
                rec["legal_move_deg"] += lm_by_sq[sq]
                rec["legal_count_obs"] += 1

            # (ii) Pseudo-legal attack reach & PageRank outgoing flux influence
            tgts = piece_attack_targets(b, sq)
            rec["attack_reach"] += len(tgts)
            rec["pagerank_influence"] += sum(pr[t] for t in tgts)

            # (iii) King-zone constriction capacity (fraction of opponent 3x3 King zone controlled)
            oz = k_zone[-s]
            hit_oz = sum(1 for t in tgts if t in oz)
            rec["king_zone_constriction"] += hit_oz / len(oz)

            # (iv) Pin / holonomy restriction power:
            # Remove non-king piece at sq (with turn = opponent), measure:
            #   (a) pin_holonomy_restriction = # NEW opponent legal moves (not ending on sq)
            #       that were illegal in omega and become legal in omega \ {sq}
            #   (b) opp_mobility_unlock = net delta in opponent legal moves when sq is cleared
            if ap != 6 and opp_base_by_turn[s] is not None:
                base_len, base_set = opp_base_by_turn[s]
                b_rem = b.copy()
                b_rem[sq] = 0
                st_rem = State(b=b_rem, turn=-s, castle=0, ep=-1)
                rem_mvs = legal_moves(st_rem)
                rem_set = {(m.f, m.t, m.promo) for m in rem_mvs}
                newly_unlocked = sum(1 for mv in (rem_set - base_set) if mv[1] != sq)
                rec["pin_holonomy_restriction"] += newly_unlocked
                rec["opp_mobility_unlock"] += max(0, len(rem_mvs) - base_len)
                rec["opp_removal_obs"] += 1

    raw_metrics: dict[str, dict[str, float]] = {}
    for t in range(1, 7):
        name = PIECE_NAMES[t]
        r = sums[t]
        cnt = max(1, r["count"])
        raw_metrics[name] = {
            "count": r["count"],
            "legal_move_deg": r["legal_move_deg"] / max(1, r["legal_count_obs"]),
            "attack_reach": r["attack_reach"] / cnt,
            "pagerank_influence": r["pagerank_influence"] / cnt,
            "king_zone_constriction": r["king_zone_constriction"] / cnt,
            "pin_holonomy_restriction": (r["pin_holonomy_restriction"] / r["opp_removal_obs"]) if r["opp_removal_obs"] > 0 else 0.0,
            "opp_mobility_unlock": (r["opp_mobility_unlock"] / r["opp_removal_obs"]) if r["opp_removal_obs"] > 0 else 0.0,
        }

    metric_keys = ["legal_move_deg", "attack_reach", "pagerank_influence", "king_zone_constriction", "pin_holonomy_restriction"]
    norm_metrics: dict[str, dict[str, float]] = {}
    for name in ("P", "N", "B", "R", "Q", "K"):
        norm_metrics[name] = {}
        for k in metric_keys:
            base = raw_metrics["P"][k]
            if k == "pin_holonomy_restriction" and name == "K":
                norm_metrics[name][k] = 0.0
            else:
                norm_metrics[name][k] = raw_metrics[name][k] / base if base > 0 else 0.0

    # Composite geometric index over the 4 core non-degenerate invariants
    # (i) legal_move_deg, (ii) pagerank_influence, (iii) king_zone_constriction, (iv) pin_holonomy_restriction
    comp_4_keys = ["legal_move_deg", "pagerank_influence", "king_zone_constriction", "pin_holonomy_restriction"]
    # Also compute 4-key variant with raw attack_reach instead of pagerank_influence, and 3-key kinematic index
    comp_geom_pr: dict[str, float] = {}
    comp_geom_reach: dict[str, float] = {}
    comp_geom_kinematic: dict[str, float] = {}
    for name in ("P", "N", "B", "R", "Q"):
        vals_pr = [norm_metrics[name][k] for k in comp_4_keys]
        vals_r = [norm_metrics[name][k] for k in ["legal_move_deg", "attack_reach", "king_zone_constriction", "pin_holonomy_restriction"]]
        vals_kin = [norm_metrics[name][k] for k in ["legal_move_deg", "pagerank_influence", "king_zone_constriction"]]
        comp_geom_pr[name] = math.prod(vals_pr) ** 0.25 if all(v > 0 for v in vals_pr) else 0.0
        comp_geom_reach[name] = math.prod(vals_r) ** 0.25 if all(v > 0 for v in vals_r) else 0.0
        comp_geom_kinematic[name] = math.prod(vals_kin) ** (1.0 / 3.0) if all(v > 0 for v in vals_kin) else 0.0

    order = ["P", "N", "B", "R", "Q"]
    cls_vec = [CLASSICAL_VALS[k] for k in order]
    doc_vec = [DOC_VALS[k] for k in order]

    correlations = {}
    for label, vec in [
        ("legal_move_deg", [norm_metrics[k]["legal_move_deg"] for k in order]),
        ("attack_reach", [norm_metrics[k]["attack_reach"] for k in order]),
        ("pagerank_influence", [norm_metrics[k]["pagerank_influence"] for k in order]),
        ("king_zone_constriction", [norm_metrics[k]["king_zone_constriction"] for k in order]),
        ("pin_holonomy_restriction", [norm_metrics[k]["pin_holonomy_restriction"] for k in order]),
        ("composite_geom_4_pagerank", [comp_geom_pr[k] for k in order]),
        ("composite_geom_4_reach", [comp_geom_reach[k] for k in order]),
        ("composite_geom_3_kinematic", [comp_geom_kinematic[k] for k in order]),
    ]:
        correlations[label] = {
            "pearson_vs_classical": pearson_r(vec, cls_vec),
            "spearman_vs_classical": spearman_rho(vec, cls_vec),
            "pearson_vs_doc_vals": pearson_r(vec, doc_vec),
            "spearman_vs_doc_vals": spearman_rho(vec, doc_vec),
        }

    return {
        "n_boards": len(boards),
        "walk_depth_range_plies": [6, 60],
        "classical_reference": CLASSICAL_VALS,
        "doc_reference": DOC_VALS,
        "raw_metrics": raw_metrics,
        "normalized_to_pawn": norm_metrics,
        "composite_geometric_index_4_pagerank": comp_geom_pr,
        "composite_geometric_index_4_reach": comp_geom_reach,
        "composite_geometric_index_3_kinematic": comp_geom_kinematic,
        "correlations": correlations,
    }


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def _norm2(a: list[float]) -> float:
    return math.sqrt(sum(x * x for x in a))


def _connected_components(n: int, edges: list[tuple[int, int]]) -> list[list[int]]:
    adj: list[list[int]] = [[] for _ in range(n)]
    for u, v in edges:
        adj[u].append(v)
        adj[v].append(u)
    seen = [False] * n
    comps: list[list[int]] = []
    for i in range(n):
        if not seen[i]:
            stack = [i]
            seen[i] = True
            comp = []
            while stack:
                u = stack.pop()
                comp.append(u)
                for v in adj[u]:
                    if not seen[v]:
                        seen[v] = True
                        stack.append(v)
            comps.append(comp)
    return comps


def solve_laplacian_cg(edges: list[tuple[int, int]], rhs: list[float], tol: float = 1e-12, max_iter: int = 500) -> tuple[list[float], float, int]:
    """Solve Δ_0 φ = rhs where Δ_0 = B_1 B_1^T on 64 vertices via CG with zero-mean component projection."""
    n = 64
    comps = _connected_components(n, edges)

    def proj(v: list[float]) -> list[float]:
        out = v.copy()
        for comp in comps:
            m = sum(out[i] for i in comp) / len(comp)
            for i in comp:
                out[i] -= m
        return out

    def matvec(x: list[float]) -> list[float]:
        y = [0.0] * n
        for u, v in edges:
            d = x[v] - x[u]
            y[u] -= d
            y[v] += d
        return y

    b = proj(rhs)
    x = [0.0] * n
    r = b.copy()
    p = r.copy()
    rs_old = _dot(r, r)
    it = 0
    for it in range(1, max_iter + 1):
        if math.sqrt(rs_old) < tol:
            break
        ap = matvec(p)
        denom = _dot(p, ap)
        if denom <= 1e-30:
            break
        alpha = rs_old / denom
        for i in range(n):
            x[i] += alpha * p[i]
            r[i] -= alpha * ap[i]
        r = proj(r)
        rs_new = _dot(r, r)
        beta = rs_new / rs_old
        for i in range(n):
            p[i] = r[i] + beta * p[i]
        rs_old = rs_new

    x = proj(x)
    ax = matvec(x)
    res = _norm2([ax[i] - b[i] for i in range(n)])
    return x, res, it


def solve_curl_cgls(m_edges: int, triangles: list[tuple[int, int, int]], f_sol: list[float], tol: float = 1e-11, max_iter: int = 800) -> tuple[list[float], list[float], float, int]:
    """Solve min_ψ ||f_sol - B_2 ψ||_2 via CGLS (handles linearly dependent triangles cleanly).

    Each triangle t = (ei, ej, ek) corresponding to oriented edges (u,v), (v,w), (u,w) with u<v<w
    has B_2 entries: +1 at ei, +1 at ej, -1 at ek.
    """
    nt = len(triangles)
    if nt == 0:
        return [], [0.0] * m_edges, 0.0, 0

    def b2_mul(psi: list[float]) -> list[float]:
        out = [0.0] * m_edges
        for t, (ei, ej, ek) in enumerate(triangles):
            val = psi[t]
            out[ei] += val
            out[ej] += val
            out[ek] -= val
        return out

    def b2t_mul(vec: list[float]) -> list[float]:
        return [vec[ei] + vec[ej] - vec[ek] for ei, ej, ek in triangles]

    psi = [0.0] * nt
    r = f_sol.copy()        # r = f_sol - B_2 ψ
    s = b2t_mul(r)          # s = B_2^T r (normal residual)
    p = s.copy()
    gamma = _dot(s, s)
    b2t_norm0 = math.sqrt(gamma)
    if b2t_norm0 < tol:
        return psi, [0.0] * m_edges, b2t_norm0, 0

    it = 0
    for it in range(1, max_iter + 1):
        if math.sqrt(gamma) < tol * max(1.0, b2t_norm0):
            break
        q = b2_mul(p)
        qq = _dot(q, q)
        if qq <= 1e-30:
            break
        alpha = gamma / qq
        for t in range(nt):
            psi[t] += alpha * p[t]
        for e in range(m_edges):
            r[e] -= alpha * q[e]
        s = b2t_mul(r)
        gamma_new = _dot(s, s)
        beta = gamma_new / gamma
        for t in range(nt):
            p[t] = s[t] + beta * p[t]
        gamma = gamma_new

    f_curl = b2_mul(psi)
    f_harm = [f_sol[e] - f_curl[e] for e in range(m_edges)]
    curl_res = _norm2(b2t_mul(f_harm))
    return psi, f_curl, curl_res, it


def hodge_decompose_position(fen: str, xray_weight: float = 0.25) -> dict:
    st = parse_fen(fen)
    assert is_position_legal(st), f"Illegal FEN: {fen}"
    edges, flows, edge_counts = build_interaction_edges(st.b, xray_weight=xray_weight)
    m = len(edges)
    edge_idx = {e: i for i, e in enumerate(edges)}

    # Build oriented triangles (u < v < w) in the 1-skeleton
    adj: list[set[int]] = [set() for _ in range(64)]
    for u, v in edges:
        adj[u].add(v)
        adj[v].add(u)
    triangles: list[tuple[int, int, int]] = []
    for u, v in edges:
        common = adj[u].intersection(adj[v])
        for w in common:
            if w > v:
                triangles.append((edge_idx[(u, v)], edge_idx[(v, w)], edge_idx[(u, w)]))

    # Verify chain complex property B_1 B_2 = 0 explicitly
    b1_b2_max_abs = 0.0
    for ei, ej, ek in triangles:
        u1, v1 = edges[ei]
        u2, v2 = edges[ej]
        u3, v3 = edges[ek]
        acc: dict[int, int] = defaultdict(int)
        acc[u1] -= 1; acc[v1] += 1
        acc[u2] -= 1; acc[v2] += 1
        acc[u3] += 1; acc[v3] -= 1
        for val in acc.values():
            if abs(val) > b1_b2_max_abs:
                b1_b2_max_abs = float(abs(val))
    assert b1_b2_max_abs == 0.0, "Chain complex identity B1 B2 = 0 violated!"

    # Compute divergence: (B_1 F)_u -= F_e, (B_1 F)_v += F_e
    div_f = [0.0] * 64
    for i, (u, v) in enumerate(edges):
        div_f[u] -= flows[i]
        div_f[v] += flows[i]

    # Solve Δ_0 φ = B_1 F
    phi, lap_res, lap_iters = solve_laplacian_cg(edges, div_f)

    # F_grad = B_1^T φ, F_sol = F - F_grad
    f_grad = [phi[v] - phi[u] for u, v in edges]
    f_sol = [flows[i] - f_grad[i] for i in range(m)]

    # Divergence residual of F_sol
    div_sol = [0.0] * 64
    for i, (u, v) in enumerate(edges):
        div_sol[u] -= f_sol[i]
        div_sol[v] += f_sol[i]
    div_sol_norm = _norm2(div_sol)

    # Decompose F_sol = F_curl + F_harm where F_curl = B_2 ψ
    _, f_curl, curl_res, curl_iters = solve_curl_cgls(m, triangles, f_sol)
    f_harm = [f_sol[i] - f_curl[i] for i in range(m)]

    # Energies and conservation
    e_total = _dot(flows, flows)
    e_grad = _dot(f_grad, f_grad)
    e_sol = _dot(f_sol, f_sol)
    e_curl = _dot(f_curl, f_curl)
    e_harm = _dot(f_harm, f_harm)

    # Orthogonality checks
    ip_grad_sol = _dot(f_grad, f_sol)
    ip_grad_curl = _dot(f_grad, f_curl)
    ip_grad_harm = _dot(f_grad, f_harm)
    ip_curl_harm = _dot(f_curl, f_harm)

    # Topological invariants
    active_verts = sorted({u for e in edges for u in e})
    comps_active = _connected_components(64, edges)
    active_set = set(active_verts)
    beta0_active = sum(1 for c in comps_active if any(v in active_set for v in c))
    beta1_skeleton = m - len(active_verts) + beta0_active

    # Top/bottom potential squares
    phi_sorted = sorted(range(64), key=lambda sq: phi[sq])
    top_sources = [{"sq": sq_to_alg(sq), "phi": phi[sq]} for sq in phi_sorted[:3]]
    top_sinks = [{"sq": sq_to_alg(sq), "phi": phi[sq]} for sq in phi_sorted[-3:][::-1]]

    return {
        "fen": fen,
        "turn": "w" if st.turn == 1 else "b",
        "legal_moves": len(legal_moves(st)),
        "graph": {
            "active_vertices": len(active_verts),
            "undirected_edges": m,
            "oriented_triangles": len(triangles),
            "beta0_active": beta0_active,
            "beta1_1skeleton": beta1_skeleton,
            "edge_counts": edge_counts,
            "b1_b2_max_abs": b1_b2_max_abs,
        },
        "solver": {
            "laplacian_cg_iters": lap_iters,
            "laplacian_cg_residual": lap_res,
            "div_f_sol_norm": div_sol_norm,
            "cgls_iters": curl_iters,
            "b2t_f_harm_norm": curl_res,
        },
        "energies": {
            "total_sq": e_total,
            "grad_sq": e_grad,
            "solenoidal_sq": e_sol,
            "curl_sq": e_curl,
            "harmonic_sq": e_harm,
            "energy_conservation_err": abs((e_grad + e_curl + e_harm) - e_total),
            "grad_frac": e_grad / e_total if e_total > 0 else 0.0,
            "solenoidal_frac": e_sol / e_total if e_total > 0 else 0.0,
            "curl_frac": e_curl / e_total if e_total > 0 else 0.0,
            "harmonic_frac": e_harm / e_total if e_total > 0 else 0.0,
        },
        "orthogonality": {
            "grad_dot_sol": ip_grad_sol,
            "grad_dot_curl": ip_grad_curl,
            "grad_dot_harm": ip_grad_harm,
            "curl_dot_harm": ip_curl_harm,
        },
        "potential_poles": {
            "lowest_phi_sources": top_sources,
            "highest_phi_sinks": top_sinks,
        },
    }


ARCHETYPAL_POSITIONS = [
    (
        "initial_position",
        "Initial Position",
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    ),
    (
        "open_tactical_pin_midgame",
        "Open Tactical Pin/Fork Midgame",
        "r1bqk2r/ppp2ppp/2n2n2/1B1pp1B1/3PP3/2N2N2/PPP2PPP/R2QK2R b KQkq - 0 6",
    ),
    (
        "closed_pawn_chain_blockade",
        "Closed Pawn-Chain Blockade (French Advance)",
        "r1bqk2r/pp3ppp/2n1pn2/2ppP3/3P4/2PB1N2/PP3PPP/RNBQK2R b KQkq - 0 6",
    ),
    (
        "king_rook_constriction_endgame",
        "King-and-Rook Constriction Endgame (Lucena Bridge)",
        "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
    ),
    (
        "scholars_lesion_assault",
        "Scholar's Lesion Assault (Acute f7 Breach)",
        "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
    ),
]


def sample_sparse_legal_boards(n_boards: int = 300, seed: int = 20261231) -> list[State]:
    """Sample n_boards legally with 8..20 pieces and zero opening pawn-wall bias."""
    rng = random.Random(seed)
    boards: list[State] = []
    pool = [1, 2, 3, 4, 5, -1, -2, -3, -4, -5]
    attempts = 0
    while len(boards) < n_boards:
        attempts += 1
        b = [0] * 64
        sqs = list(range(64))
        rng.shuffle(sqs)
        wk, bk = sqs[0], sqs[1]
        if abs((wk >> 3) - (bk >> 3)) <= 1 and abs((wk & 7) - (bk & 7)) <= 1:
            continue
        b[wk] = 6
        b[bk] = -6
        n_extra = rng.randint(6, 18)
        idx = 2
        for _ in range(n_extra):
            pt = rng.choice(pool)
            while idx < 64 and abs(pt) == 1 and ((sqs[idx] >> 3) in (0, 7)):
                idx += 1
            if idx >= 64:
                break
            b[sqs[idx]] = pt
            idx += 1
        st = State(b=b, turn=rng.choice([1, -1]), castle=0, ep=-1)
        if is_position_legal(st) and legal_moves(st):
            boards.append(st)
    print(f"Sampled {len(boards)} sparse legal boards (8..20 pieces) in {attempts} trials (seed={seed}).")
    return boards


def exact_empty_board_operator() -> dict:
    """Exact analytical mean attack reach and king-zone coverage on an empty 8x8 board."""
    reach_raw: dict[str, float] = {}
    kz_raw: dict[str, float] = {}
    for t in range(1, 7):
        rsum = 0.0
        kz_sum = 0.0
        cnt = 0
        for sq in range(64):
            if t == 1 and ((sq >> 3) in (0, 7)):
                continue
            b = [0] * 64
            b[sq] = t
            tgts = piece_attack_targets(b, sq)
            rsum += len(tgts)
            tset = set(tgts)
            k_acc = 0.0
            k_cnt = 0
            for ksq in range(64):
                if ksq == sq:
                    continue
                kr, kc = ksq >> 3, ksq & 7
                zone = [
                    (kr + dr) * 8 + (kc + dc)
                    for dr in (-1, 0, 1)
                    for dc in (-1, 0, 1)
                    if 0 <= kr + dr < 8 and 0 <= kc + dc < 8
                ]
                k_acc += sum(1 for z in zone if z in tset) / len(zone)
                k_cnt += 1
            kz_sum += k_acc / k_cnt
            cnt += 1
        name = PIECE_NAMES[t]
        reach_raw[name] = rsum / cnt
        kz_raw[name] = kz_sum / cnt
    return {
        "raw_mean_attack_reach": reach_raw,
        "normalized_attack_reach": {k: v / reach_raw["P"] for k, v in reach_raw.items()},
        "raw_mean_king_zone_coverage": kz_raw,
        "normalized_king_zone_coverage": {k: v / kz_raw["P"] for k, v in kz_raw.items()},
    }


def entombment_diagnostic(boards: list[State]) -> dict:
    rook_home = 0
    rook_total = 0
    pawn_total = 0
    corners = {0, 7, 56, 63}
    for st in boards:
        for sq, p in enumerate(st.b):
            if abs(p) == 4:
                rook_total += 1
                if sq in corners:
                    rook_home += 1
            elif abs(p) == 1:
                pawn_total += 1
    return {
        "mean_pawns_per_board": pawn_total / len(boards),
        "rooks_on_home_corner": rook_home,
        "rooks_total": rook_total,
        "rooks_home_corner_frac": rook_home / max(1, rook_total),
    }


def main() -> None:
    t0 = time.perf_counter()

    # 1. Perft verification
    start = init_state()
    p1 = perft(start, 1)
    p2 = perft(start, 2)
    p3 = perft(start, 3)
    print(f"Perft check: perft(1)={p1}, perft(2)={p2}, perft(3)={p3}")
    assert (p1, p2, p3) == (20, 400, 8902), f"Perft failed: {(p1, p2, p3)}"

    # 2. Verify all 5 archetypal FENs are legal
    for key, label, fen in ARCHETYPAL_POSITIONS:
        st = parse_fen(fen)
        assert is_position_legal(st), f"Illegal archetype {label}: {fen}"
    print("All 5 archetypal FENs verified legal.")

    # 3. Experiment A (Primary: 300 uniform random legal walks, depth 6..60 plies)
    t_a = time.perf_counter()
    boards = sample_random_legal_boards(n_boards=300, seed=20261230)
    exp_a = run_experiment_a(boards)
    diag = entombment_diagnostic(boards)
    exp_a["entombment_diagnostic"] = diag
    dt_a = time.perf_counter() - t_a
    print(
        f"\nExperiment A (300 uniform random legal walks, 6..60 plies) done in {dt_a:.2f}s "
        f"| mean pawns={diag['mean_pawns_per_board']:.1f}, rooks on corner={diag['rooks_home_corner_frac']*100:.1f}%"
    )
    print("  Normalized to Pawn = 1.00:")
    for pt in ("P", "N", "B", "R", "Q", "K"):
        nm = exp_a["normalized_to_pawn"][pt]
        cg = exp_a["composite_geometric_index_4_pagerank"].get(pt, 0.0)
        print(
            f"    {pt}: deg={nm['legal_move_deg']:.2f} reach={nm['attack_reach']:.2f} "
            f"pr={nm['pagerank_influence']:.2f} kz={nm['king_zone_constriction']:.2f} "
            f"pin={nm['pin_holonomy_restriction']:.2f} | geom4(pr)={cg:.2f}"
        )
    c4 = exp_a["correlations"]["composite_geom_4_pagerank"]
    cr = exp_a["correlations"]["composite_geom_4_reach"]
    ck = exp_a["correlations"]["composite_geom_3_kinematic"]
    print(
        f"  corr geom4(pr):    Pearson={c4['pearson_vs_classical']:.4f}, Spearman={c4['spearman_vs_classical']:.4f}\n"
        f"  corr geom4(reach): Pearson={cr['pearson_vs_classical']:.4f}, Spearman={cr['spearman_vs_classical']:.4f}\n"
        f"  corr geom3(kin):   Pearson={ck['pearson_vs_classical']:.4f}, Spearman={ck['spearman_vs_classical']:.4f}"
    )

    # 3b. Complementary controls: exact empty-board operator + 300 sparse open legal boards
    t_a2 = time.perf_counter()
    empty_op = exact_empty_board_operator()
    sparse_boards = sample_sparse_legal_boards(n_boards=300, seed=20261231)
    exp_a_sparse = run_experiment_a(sparse_boards)
    exp_a_sparse["entombment_diagnostic"] = entombment_diagnostic(sparse_boards)
    print(f"\nExperiment A Control (300 sparse open legal boards, 8..20 pieces) done in {time.perf_counter() - t_a2:.2f}s:")
    for pt in ("P", "N", "B", "R", "Q", "K"):
        nm = exp_a_sparse["normalized_to_pawn"][pt]
        cg = exp_a_sparse["composite_geometric_index_4_pagerank"].get(pt, 0.0)
        print(
            f"    {pt}: deg={nm['legal_move_deg']:.2f} reach={nm['attack_reach']:.2f} "
            f"pr={nm['pagerank_influence']:.2f} kz={nm['king_zone_constriction']:.2f} "
            f"pin={nm['pin_holonomy_restriction']:.2f} | geom4(pr)={cg:.2f}"
        )
    sc4 = exp_a_sparse["correlations"]["composite_geom_4_pagerank"]
    sck = exp_a_sparse["correlations"]["composite_geom_3_kinematic"]
    print(
        f"  corr geom4(pr):  Pearson={sc4['pearson_vs_classical']:.4f}, Spearman={sc4['spearman_vs_classical']:.4f}\n"
        f"  corr geom3(kin): Pearson={sck['pearson_vs_classical']:.4f}, Spearman={sck['spearman_vs_classical']:.4f}"
    )
    print("  Exact empty-board normalized attack reach:", {k: round(v, 2) for k, v in empty_op["normalized_attack_reach"].items()})

    # 4. Experiment B
    t_b = time.perf_counter()
    exp_b = {}
    print("\nExperiment B (Discrete Hodge-Helmholtz Decomposition):")
    for key, label, fen in ARCHETYPAL_POSITIONS:
        res = hodge_decompose_position(fen, xray_weight=0.25)
        res["label"] = label
        exp_b[key] = res
        en = res["energies"]
        ox = res["orthogonality"]
        g = res["graph"]
        print(
            f"  {label}: |E|={g['undirected_edges']}, |T|={g['oriented_triangles']}, β1={g['beta1_1skeleton']} | "
            f"grad={en['grad_frac']*100:.1f}%, curl={en['curl_frac']*100:.1f}%, harm={en['harmonic_frac']*100:.1f}% | "
            f"cons_err={en['energy_conservation_err']:.2e}, g·s={ox['grad_dot_sol']:.2e}, c·h={ox['curl_dot_harm']:.2e}"
        )
    dt_b = time.perf_counter() - t_b
    print(f"Experiment B done in {dt_b:.2f}s (total {time.perf_counter() - t0:.2f}s).")

    out = {
        "metadata": {
            "python_version": "3.12 stdlib only",
            "seed": 20261230,
            "sparse_control_seed": 20261231,
            "runtime_seconds": round(time.perf_counter() - t0, 3),
            "edge_flow_definition": {
                "orientation": "canonical undirected edge e=(u,v) with u<v; signed flow from u to v",
                "polarity": "White=+1, Black=-1",
                "direct_attack_or_defense_weight": 1.0,
                "quiet_pawn_push_weight": 0.5,
                "xray_ray_1blocker_weight": 0.25,
                "max_blockers_traversed": 2,
            },
            "perft_verification": {
                "perft_1": p1,
                "perft_2": p2,
                "perft_3": p3,
                "verified": True,
            },
        },
        "experiment_a_piece_value_emergence": exp_a,
        "experiment_a_controls": {
            "exact_empty_board_operator": empty_op,
            "sparse_open_legal_boards_300": exp_a_sparse,
        },
        "experiment_b_hodge_helmholtz": exp_b,
    }

    out_path = Path(__file__).resolve().parent / "results_spectral_hodge.json"
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"\nSaved results to {out_path}")


if __name__ == "__main__":
    main()
