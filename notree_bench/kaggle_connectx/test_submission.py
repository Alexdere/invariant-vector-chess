#!/usr/bin/env python3
"""
Verification suite for `notree_bench/kaggle_connectx/submission_0tree.py`.
Checks:
  - Self-contained < 5 KB file, stdlib `math` only
  - Exact Kaggle `obs={'board': ..., 'mark': 1|2}` + `config={'rows': 6, 'columns': 7, 'inarow': 4}` API
  - Zero illegal moves across edge cases & 100 full games
  - Exact horizontal mirror equivariance & Z2 role-swap invariance
  - Cross-language float parity with `adapters/connectx_adapter.mjs`
  - < 3.0 ms/move average latency & >= 88% win rate over 100 games vs Random
"""
import sys
sys.dont_write_bytecode = True

import ast
import json
import os
import random
import subprocess
import time
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
SUB_PATH = os.path.join(HERE, "submission_0tree.py")
REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import submission_0tree as sub


def mirror_board(b):
    out = [0] * 42
    for r in range(6):
        for c in range(7):
            out[r * 7 + c] = b[r * 7 + (6 - c)]
    return out


def swap_board(b):
    return [2 if x == 1 else (1 if x == 2 else 0) for x in b]


def drop(b, col, mark):
    if b[col] != 0:
        return -1
    for r in range(5, -1, -1):
        if b[r * 7 + col] == 0:
            b[r * 7 + col] = mark
            return r
    return -1


def check_win(b, mark):
    for a, b2, c, d in sub._WINS:
        if b[a] == mark and b[b2] == mark and b[c] == mark and b[d] == mark:
            return True
    return False


def main():
    # 1. File size (< 5 KB) & stdlib `math` only check
    size_bytes = os.path.getsize(SUB_PATH)
    assert size_bytes < 5120, f"submission_0tree.py too large: {size_bytes} bytes >= 5120"
    with open(SUB_PATH, "r", encoding="utf-8") as fp:
        src = fp.read()
    tree = ast.parse(src)
    imports = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.add(alias.name)
        elif isinstance(node, ast.ImportFrom):
            imports.add(node.module)
    assert imports == {"math"}, f"Expected stdlib `math` import only, found {imports}"
    print(f"PASS [1/5] File budget & imports: {size_bytes} bytes (< 5120 B), imports={sorted(imports)}")

    # 2. Kaggle dict + attribute obs/config interface & edge-case full-column legality
    cfg = {"rows": 6, "columns": 7, "inarow": 4}
    empty_obs = {"board": [0] * 42, "mark": 1}
    col0 = sub.agent(empty_obs, cfg)
    assert isinstance(col0, int) and 0 <= col0 < 7 and empty_obs["board"][col0] == 0

    ns_obs = SimpleNamespace(board=[0] * 42, mark=2)
    ns_cfg = SimpleNamespace(rows=6, columns=7, inarow=4)
    col_ns = sub.agent(ns_obs, ns_cfg)
    assert isinstance(col_ns, int) and 0 <= col_ns < 7

    # Force only column 6 legal
    only6 = [1 if (r + c) % 2 == 0 else 2 for r in range(6) for c in range(7)]
    for r in range(6):
        only6[r * 7 + 6] = 0
    assert sub.agent({"board": only6, "mark": 1}, cfg) == 6
    print("PASS [2/5] Kaggle dict/object API & constrained legality checks")

    # 3. Horizontal mirror equivariance & Z2 swap invariance
    rng = random.Random(2027)
    max_mirror_err = 0.0
    max_z2_err = 0.0
    asymmetric_checked = 0
    test_boards = []

    for i in range(30):
        b = [0] * 42
        m = 1
        for _ in range(3 + (i % 15)):
            legal = [c for c in range(7) if b[c] == 0]
            if not legal:
                break
            c = rng.choice(legal)
            drop(b, c, m)
            if check_win(b, m):
                b = [0] * 42
                m = 1
                continue
            m = 3 - m
        test_boards.append((list(b), m))

        mb = mirror_board(b)
        sb = swap_board(b)
        sm = 3 - m

        scores_orig = {}
        scores_mirr = {}
        scores_swap = {}
        for c in range(7):
            if b[c] != 0:
                continue
            nb = list(b); drop(nb, c, m)
            scores_orig[c] = sub._eval_post(nb, m, True)
            nmb = list(mb); drop(nmb, 6 - c, m)
            scores_mirr[6 - c] = sub._eval_post(nmb, m, True)
            nsb = list(sb); drop(nsb, c, sm)
            scores_swap[c] = sub._eval_post(nsb, sm, True)
            max_mirror_err = max(max_mirror_err, abs(scores_orig[c] - scores_mirr[6 - c]))
            max_z2_err = max(max_z2_err, abs(scores_orig[c] - scores_swap[c]))

        c_orig = sub.agent({"board": b, "mark": m}, cfg)
        c_mirr = sub.agent({"board": mb, "mark": m}, cfg)
        assert b[c_orig] == 0 and mb[c_mirr] == 0
        if mb != b:
            # Either exact mirrored column OR identical score tiebreak
            if c_mirr != 6 - c_orig:
                assert abs(scores_mirr[c_mirr] - scores_orig[c_orig]) <= 1e-12
            else:
                asymmetric_checked += 1
        c_swap = sub.agent({"board": sb, "mark": sm}, cfg)
        assert c_swap == c_orig

    assert max_mirror_err < 1e-12, f"Mirror equivariance err={max_mirror_err}"
    assert max_z2_err < 1e-12, f"Z2 role-swap err={max_z2_err}"
    assert asymmetric_checked > 0
    print(f"PASS [3/5] Mirror equivariance err={max_mirror_err:.2e}, Z2 err={max_z2_err:.2e} ({asymmetric_checked} exact mirror flips)")

    # 4. Cross-language JS/Python parity check against adapters/connectx_adapter.mjs
    js_script = """
    import { connectxAdapter, connectxFieldOperator } from './adapters/connectx_adapter.mjs';
    import { runZeroTreeDecision } from './notree_core/contracts.mjs';
    const cases = JSON.parse(process.argv[1]);
    const out = cases.map(([board, mark]) => {
      const dec = runZeroTreeDecision(connectxAdapter, connectxFieldOperator, { board, mark });
      return { scores: Object.fromEntries(dec.evaluations.map(e => [e.actionId, e.score])), rho: dec.rho };
    });
    console.log(JSON.stringify(out));
    """
    sample_cases = test_boards[:10]
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_script, json.dumps(sample_cases)],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    js_res = json.loads(proc.stdout.strip())
    max_js_py_diff = 0.0
    max_rho = 0.0
    for (b, m), jr in zip(sample_cases, js_res):
        max_rho = max(max_rho, jr["rho"])
        for c_str, js_sc in jr["scores"].items():
            c = int(c_str)
            nb = list(b); drop(nb, c, m)
            py_sc = sub._eval_post(nb, m, True)
            max_js_py_diff = max(max_js_py_diff, abs(py_sc - js_sc))
    assert max_js_py_diff < 1e-5, f"JS/Python score drift too high: {max_js_py_diff}"
    assert max_rho < 1.0, f"Contraction rho >= 1: {max_rho}"
    print(f"PASS [4/5] JS/Python parity max_diff={max_js_py_diff:.2e} | max_rho={max_rho:.4f} (< 1.0)")

    # 5. 100 full games (50 P1 + 50 P2) vs Random: 0 illegal, < 3 ms/move, >= 88% win rate
    rng_game = random.Random(42)
    wins = 0
    draws = 0
    losses = 0
    illegal = 0
    moves = 0
    total_sec = 0.0

    for g in range(100):
        b = [0] * 42
        m = 1
        me = 1 if g < 50 else 2
        for _ in range(42):
            if m == me:
                t0 = time.perf_counter()
                col = sub.agent({"board": b, "mark": m}, cfg)
                total_sec += time.perf_counter() - t0
                moves += 1
                if not isinstance(col, int) or col < 0 or col >= 7 or b[col] != 0:
                    illegal += 1
                    legal = [c for c in range(7) if b[c] == 0]
                    col = legal[0]
            else:
                legal = [c for c in range(7) if b[c] == 0]
                col = rng_game.choice(legal)
            drop(b, col, m)
            if check_win(b, m):
                if m == me:
                    wins += 1
                else:
                    losses += 1
                break
            m = 3 - m
        else:
            draws += 1

    win_rate = (wins + 0.5 * draws) / 100.0
    avg_ms = (total_sec * 1000.0) / max(1, moves)
    assert illegal == 0, f"Illegal moves detected: {illegal}"
    assert avg_ms < 3.0, f"Average latency {avg_ms:.3f} ms >= 3.0 ms"
    assert win_rate >= 0.88, f"Win rate {win_rate:.3f} < 0.88"
    print(
        f"PASS [5/5] 100-game vs Random: W={wins} D={draws} L={losses} "
        f"(score={win_rate * 100:.1f}% >= 88%) | illegal={illegal} | avg_latency={avg_ms:.3f} ms/move (< 3.0 ms)"
    )
    print("PASS: notree_bench/kaggle_connectx/test_submission.py ALL CHECKS PASSED")


if __name__ == "__main__":
    main()
