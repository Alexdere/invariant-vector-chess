#!/usr/bin/env python3
"""Build offline CC0 ECO opening index from lichess-org/chess-openings TSV files.

Pure Python 3.12 stdlib. Implements a Perft-verified (20, 400, 8902) legal chess
engine and SAN parser to replay every PGN line in a.tsv..e.tsv and index its exact
4-field EPD ("board turn castling ep") into data/eco_openings_cc0.json.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional, Tuple

BASE_URL = "https://raw.githubusercontent.com/lichess-org/chess-openings/master/"
TSV_FILES = ["a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv"]

FILES = "abcdefgh"
RANKS = "87654321"
PIECE_MAP = {
    "P": 1, "N": 2, "B": 3, "R": 4, "Q": 5, "K": 6,
    "p": -1, "n": -2, "b": -3, "r": -4, "q": -5, "k": -6,
}
PIECE_SYM = {
    1: "P", 2: "N", 3: "B", 4: "R", 5: "Q", 6: "K",
    -1: "p", -2: "n", -3: "b", -4: "r", -5: "q", -6: "k",
}
PROMO_MAP = {"Q": 5, "R": 4, "B": 3, "N": 2}
SAN_PIECE_MAP = {"N": 2, "B": 3, "R": 4, "Q": 5, "K": 6}

KNIGHT_D = ((-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1))
KING_D = ((-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1))
ROOK_D = ((-1, 0), (1, 0), (0, -1), (0, 1))
BISH_D = ((-1, -1), (-1, 1), (1, -1), (1, 1))
ALL_RAY_D = ROOK_D + BISH_D


class State:
    __slots__ = ("b", "turn", "castle", "ep", "halfmove", "fullmove")

    def __init__(
        self,
        b: List[int],
        turn: int = 1,
        castle: int = 15,
        ep: int = -1,
        halfmove: int = 0,
        fullmove: int = 1,
    ) -> None:
        self.b = b
        self.turn = turn
        self.castle = castle
        self.ep = ep
        self.halfmove = halfmove
        self.fullmove = fullmove

    def copy(self) -> "State":
        return State(self.b[:], self.turn, self.castle, self.ep, self.halfmove, self.fullmove)


def init_state() -> State:
    back = [4, 2, 3, 5, 6, 3, 2, 4]
    b = [0] * 64
    for x in range(8):
        b[x] = -back[x]
        b[8 + x] = -1
        b[48 + x] = 1
        b[56 + x] = back[x]
    return State(b, 1, 15, -1, 0, 1)


def to_epd(st: State) -> str:
    rows: List[str] = []
    b = st.b
    for r in range(8):
        empty = 0
        row_s: List[str] = []
        off = r * 8
        for c in range(8):
            p = b[off + c]
            if p == 0:
                empty += 1
            else:
                if empty:
                    row_s.append(str(empty))
                    empty = 0
                row_s.append(PIECE_SYM[p])
        if empty:
            row_s.append(str(empty))
        rows.append("".join(row_s))
    turn_ch = "w" if st.turn == 1 else "b"
    cs = ""
    if st.castle & 1:
        cs += "K"
    if st.castle & 2:
        cs += "Q"
    if st.castle & 4:
        cs += "k"
    if st.castle & 8:
        cs += "q"
    if not cs:
        cs = "-"
    ep_s = "-" if st.ep < 0 else (FILES[st.ep & 7] + str(8 - (st.ep >> 3)))
    return f"{'/'.join(rows)} {turn_ch} {cs} {ep_s}"


def is_square_attacked(b: List[int], sq: int, by_side: int) -> bool:
    r = sq >> 3
    c = sq & 7
    pr = r + by_side
    if 0 <= pr < 8:
        if c - 1 >= 0 and b[pr * 8 + c - 1] == by_side:
            return True
        if c + 1 < 8 and b[pr * 8 + c + 1] == by_side:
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
    rk = 4 * by_side
    qn = 5 * by_side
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


# Move tuple: (from_sq, to_sq, promo, ep_cap, castle_flag)
Move = Tuple[int, int, int, bool, int]


def apply_move(st: State, m: Move) -> State:
    f, t, promo, ep_cap, castle_flag = m
    b = st.b[:]
    p = b[f]
    ap = abs(p)
    s = st.turn
    captured = b[t] != 0 or ep_cap
    castle = st.castle
    ep = -1

    b[t] = promo * s if promo else p
    b[f] = 0
    if ep_cap:
        b[t + s * 8] = 0
    if ap == 1 and abs(t - f) == 16:
        ep = (f + t) >> 1
    if castle_flag == 1:
        b[t - 1] = b[t + 1]
        b[t + 1] = 0
    elif castle_flag == 2:
        b[t + 1] = b[t - 2]
        b[t - 2] = 0

    if f == 60 or t == 60:
        castle &= ~3
    if f == 63 or t == 63:
        castle &= ~1
    if f == 56 or t == 56:
        castle &= ~2
    if f == 4 or t == 4:
        castle &= ~12
    if f == 7 or t == 7:
        castle &= ~4
    if f == 0 or t == 0:
        castle &= ~8

    halfmove = 0 if (ap == 1 or captured) else st.halfmove + 1
    fullmove = st.fullmove + (1 if s == -1 else 0)
    return State(b, -s, castle, ep, halfmove, fullmove)


def legal_moves(st: State) -> List[Tuple[Move, State]]:
    pseudo: List[Move] = []
    b = st.b
    s = st.turn
    for sq in range(64):
        p = b[sq]
        if p * s <= 0:
            continue
        ap = abs(p)
        r = sq >> 3
        c = sq & 7
        if ap == 1:
            d = -s
            nr = r + d
            promo_rank = 0 if s == 1 else 7
            start_rank = 6 if s == 1 else 1
            if 0 <= nr < 8 and b[nr * 8 + c] == 0:
                tsq = nr * 8 + c
                if nr == promo_rank:
                    for pr in (5, 4, 3, 2):
                        pseudo.append((sq, tsq, pr, False, 0))
                else:
                    pseudo.append((sq, tsq, 0, False, 0))
                    if r == start_rank and b[(r + 2 * d) * 8 + c] == 0:
                        pseudo.append((sq, (r + 2 * d) * 8 + c, 0, False, 0))
            if 0 <= nr < 8:
                for dc in (-1, 1):
                    nc = c + dc
                    if 0 <= nc < 8:
                        tsq = nr * 8 + nc
                        if b[tsq] * s < 0:
                            if nr == promo_rank:
                                for pr in (5, 4, 3, 2):
                                    pseudo.append((sq, tsq, pr, False, 0))
                            else:
                                pseudo.append((sq, tsq, 0, False, 0))
                        elif tsq == st.ep:
                            pseudo.append((sq, tsq, 0, True, 0))
        elif ap == 2 or ap == 6:
            dirs = KNIGHT_D if ap == 2 else KING_D
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                if 0 <= nr < 8 and 0 <= nc < 8:
                    tsq = nr * 8 + nc
                    if b[tsq] * s <= 0:
                        pseudo.append((sq, tsq, 0, False, 0))
            if ap == 6:
                if s == 1 and sq == 60 and not is_square_attacked(b, 60, -1):
                    if (st.castle & 1) and not b[61] and not b[62] and not is_square_attacked(b, 61, -1) and not is_square_attacked(b, 62, -1):
                        pseudo.append((60, 62, 0, False, 1))
                    if (st.castle & 2) and not b[59] and not b[58] and not b[57] and not is_square_attacked(b, 59, -1) and not is_square_attacked(b, 58, -1):
                        pseudo.append((60, 58, 0, False, 2))
                elif s == -1 and sq == 4 and not is_square_attacked(b, 4, 1):
                    if (st.castle & 4) and not b[5] and not b[6] and not is_square_attacked(b, 5, 1) and not is_square_attacked(b, 6, 1):
                        pseudo.append((4, 6, 0, False, 1))
                    if (st.castle & 8) and not b[3] and not b[2] and not b[1] and not is_square_attacked(b, 3, 1) and not is_square_attacked(b, 2, 1):
                        pseudo.append((4, 2, 0, False, 2))
        else:
            dirs = ROOK_D if ap == 4 else (BISH_D if ap == 3 else ALL_RAY_D)
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                while 0 <= nr < 8 and 0 <= nc < 8:
                    tsq = nr * 8 + nc
                    tp = b[tsq]
                    if tp == 0:
                        pseudo.append((sq, tsq, 0, False, 0))
                    else:
                        if tp * s < 0:
                            pseudo.append((sq, tsq, 0, False, 0))
                        break
                    nr += dr
                    nc += dc

    king_val = 6 * s
    leg: List[Tuple[Move, State]] = []
    for m in pseudo:
        nxt = apply_move(st, m)
        ksq = nxt.b.index(king_val)
        if not is_square_attacked(nxt.b, ksq, -s):
            leg.append((m, nxt))
    return leg


def perft(st: State, depth: int) -> int:
    if depth == 0:
        return 1
    mvs = legal_moves(st)
    if depth == 1:
        return len(mvs)
    return sum(perft(nxt, depth - 1) for _, nxt in mvs)


SAN_RE = re.compile(
    r"^(?:(?P<castle>O-O-O|O-O|0-0-0|0-0)|"
    r"(?P<piece>[NBRQK])?(?P<from_file>[a-h])?(?P<from_rank>[1-8])?"
    r"(?P<capture>x)?(?P<to_file>[a-h])(?P<to_rank>[1-8])"
    r"(?:=(?P<promo>[NBRQ]))?)[+#!?]*$"
)


def parse_san_and_apply(st: State, token: str) -> State:
    tok = token.strip()
    m = SAN_RE.match(tok)
    if not m:
        raise ValueError(f"Unparseable SAN token: {token!r}")
    moves = legal_moves(st)

    castle = m.group("castle")
    if castle:
        want = 2 if len(castle) == 5 else 1
        for mv, nxt in moves:
            if mv[4] == want:
                return nxt
        raise ValueError(f"Illegal castling move: {token!r} at {to_epd(st)}")

    piece_ch = m.group("piece")
    want_ap = SAN_PIECE_MAP[piece_ch] if piece_ch else 1
    to_f = FILES.index(m.group("to_file"))
    to_r = 8 - int(m.group("to_rank"))
    to_sq = to_r * 8 + to_f
    from_f = FILES.index(m.group("from_file")) if m.group("from_file") else None
    from_r = (8 - int(m.group("from_rank"))) if m.group("from_rank") else None
    want_promo = PROMO_MAP[m.group("promo")] if m.group("promo") else 0

    matches = []
    for mv, nxt in moves:
        f_sq, t_sq, pr, _ep, _cf = mv
        if t_sq != to_sq:
            continue
        if abs(st.b[f_sq]) != want_ap:
            continue
        if pr != want_promo:
            continue
        if from_f is not None and (f_sq & 7) != from_f:
            continue
        if from_r is not None and (f_sq >> 3) != from_r:
            continue
        matches.append((mv, nxt))

    if len(matches) != 1:
        raise ValueError(
            f"SAN {token!r} matched {len(matches)} moves at {to_epd(st)}"
        )
    return matches[0][1]


def tokenize_pgn_moves(pgn_text: str) -> List[str]:
    # Strip comments and move numbers
    cleaned = re.sub(r"\{[^}]*\}", " ", pgn_text)
    cleaned = re.sub(r"\d+\.+", " ", cleaned)
    tokens: List[str] = []
    for tok in cleaned.split():
        if tok in ("*", "1-0", "0-1", "1/2-1/2"):
            continue
        tokens.append(tok)
    return tokens


def download_tsv(name: str) -> str:
    url = BASE_URL + name
    req = urllib.request.Request(url, headers={"User-Agent": "invariant-vector-chess/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8")


def main() -> int:
    here = Path(__file__).resolve().parent
    out_path = here / "data" / "eco_openings_cc0.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    # 1. Perft verification gate
    st0 = init_state()
    p1, p2, p3 = perft(st0, 1), perft(st0, 2), perft(st0, 3)
    print(f"Perft startpos: d1={p1} d2={p2} d3={p3}", flush=True)
    if (p1, p2, p3) != (20, 400, 8902):
        raise RuntimeError(f"Perft verification failed: {(p1, p2, p3)}")

    # 2. Download and replay all 5 CC0 TSV files
    openings: Dict[str, dict] = {}
    parse_errors: List[dict] = []
    total_rows = 0
    duplicates = 0

    for fname in TSV_FILES:
        print(f"Fetching {fname}...", flush=True)
        text = download_tsv(fname)
        lines = text.splitlines()
        for idx, line in enumerate(lines[1:], start=2):
            if not line.strip():
                continue
            parts = line.split("\t")
            if len(parts) < 3:
                parse_errors.append({"file": fname, "line": idx, "error": "bad column count", "raw": line})
                continue
            eco, name, pgn = parts[0].strip(), parts[1].strip(), parts[2].strip()
            total_rows += 1
            try:
                toks = tokenize_pgn_moves(pgn)
                st = init_state()
                for tok in toks:
                    st = parse_san_and_apply(st, tok)
                epd = to_epd(st)
                entry = {"eco": eco, "name": name, "pgn": pgn, "ply": len(toks)}
                if epd in openings:
                    duplicates += 1
                    # Prefer shorter canonical name (and shallower ply) for exact transpositions
                    prev = openings[epd]
                    if (entry["ply"], len(entry["name"])) < (prev["ply"], len(prev["name"])):
                        openings[epd] = entry
                else:
                    openings[epd] = entry
            except Exception as exc:
                parse_errors.append({
                    "file": fname,
                    "line": idx,
                    "eco": eco,
                    "name": name,
                    "pgn": pgn,
                    "error": str(exc),
                })

    payload = {
        "source_url": "https://github.com/lichess-org/chess-openings",
        "raw_base_url": BASE_URL,
        "license": "CC0-1.0",
        "perft_verified": True,
        "perft_counts": {"d1": p1, "d2": p2, "d3": p3},
        "total_rows": total_rows,
        "duplicates_merged": duplicates,
        "count": len(openings),
        "parse_errors": parse_errors,
        "openings": openings,
    }
    out_path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024.0
    print(
        f"Wrote {out_path} ({size_kb:.1f} KiB) | rows={total_rows} unique_epd={len(openings)} "
        f"dups={duplicates} errors={len(parse_errors)}",
        flush=True,
    )
    if parse_errors:
        print("Sample error:", parse_errors[0], file=sys.stderr)
    return 0 if not parse_errors else 1


if __name__ == "__main__":
    raise SystemExit(main())
