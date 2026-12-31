#!/usr/bin/env python3
"""Extract verbatim source files from exported Google Doc markdown.

The Google Doc export wraps code lines in inline backticks (and occasionally
escapes characters or drops braces in template literals via LaTeX parsing).
This extractor strips only the outer Google-Doc markdown backtick quoting so
the extracted files reflect the exact characters stored in the Doc.
"""
from pathlib import Path
import re

SRC = Path(__file__).resolve().parent / "chess_hobby_projects_export.md"
OUT_DIR = Path(__file__).resolve().parent
OUT_DIR.mkdir(parents=True, exist_ok=True)


def strip_md_code_line(line: str) -> str:
    s = line.rstrip("\n").rstrip(" ")
    if not s:
        return ""
    # Preserve leading indentation before first backtick
    m = re.match(r"^(\s*)(.*)$", s)
    indent, rest = m.group(1), m.group(2)
    # Google Docs exports lines wrapped in single or double backticks
    if rest.startswith("``") and rest.endswith("``") and len(rest) >= 4:
        return indent + rest[2:-2]
    if rest.startswith("`") and rest.endswith("`") and len(rest) >= 2:
        return indent + rest[1:-1]
    return s


def extract_range(lines: list[str], start_1: int, end_1: int, out_name: str) -> None:
    chunk = [strip_md_code_line(l) for l in lines[start_1 - 1 : end_1]]
    out_path = OUT_DIR / out_name
    out_path.write_text("\n".join(chunk) + "\n", encoding="utf-8")
    print(f"Wrote {out_path} ({len(chunk)} lines, {out_path.stat().st_size} bytes)")


def main() -> None:
    lines = SRC.read_text(encoding="utf-8").splitlines()
    print(f"Source lines: {len(lines)}")
    # Exact line ranges verified from /tmp/chess_hobby_projects.md
    extract_range(lines, 278, 944, "nca_chess_v1.html")
    extract_range(lines, 956, 1218, "train_nca_all4.py")
    extract_range(lines, 1243, 2279, "nca_chess_v2.html")


if __name__ == "__main__":
    main()
