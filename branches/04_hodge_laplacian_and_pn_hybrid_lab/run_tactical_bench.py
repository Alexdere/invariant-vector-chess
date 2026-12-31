#!/usr/bin/env python3
"""Compile, run, summarize, and clean up the Branch 04 Hodge-Curl Tactical Hybrid benchmark."""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "hodge_curl_hybrid.cpp"
BIN = Path("/tmp/hodge_curl_hybrid")
OUT_JSON = ROOT / "tactical_suite_bench.json"


def main() -> None:
    try:
        cmd = ["g++", "-O3", "-march=native", "-pthread", "-std=c++20", str(SRC), "-o", str(BIN)]
        print("Compiling:", " ".join(cmd))
        subprocess.run(cmd, check=True)
        print("Running benchmark...")
        subprocess.run([str(BIN)], check=True)
        if OUT_JSON.exists():
            data = json.loads(OUT_JSON.read_text())
            s = data["summary"]
            print("\n=== JSON VERIFICATION SUMMARY ===")
            print(f"Suite size: {data['suite_size']} | Perft: {data['perft_verified']} | Max Lap res: {data['max_laplacian_residual']:.2e}")
            for key in ("one_ply", "two_ply", "curl_hybrid", "full_three_ply"):
                sv = s["solvers"][key]
                print(f"  {sv['name']:32s}: {sv['solved']:2d}/{data['suite_size']} ({100*sv['solve_rate']:5.1f}%) | nodes={sv['mean_nodes']:7.1f} | ms={sv['mean_ms']:6.2f}")
            print(f"Nodes saved vs Full-3Ply: {s['nodes_saved_vs_full3_pct']:.2f}%")
            print(f"Pearson r(curl_frac, 2-ply error): {s['curl_correlation_with_tactical_error']:.4f}")
    finally:
        if BIN.exists():
            os.remove(BIN)
            print(f"Cleaned up temporary binary: {BIN}")


if __name__ == "__main__":
    main()
