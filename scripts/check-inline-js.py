#!/usr/bin/env python3
"""Fail if any inline JavaScript in HTML files has a syntax error.

Usage: python3 scripts/check-inline-js.py
"""

from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {".git", "node_modules", ".vercel"}
JS_TYPES = {
    "",
    "text/javascript",
    "application/javascript",
    "application/ecmascript",
    "text/ecmascript",
    "module",
}

SCRIPT_RE = re.compile(r"<script\b([^>]*)>(.*?)</script>", re.I | re.S)
SRC_RE = re.compile(r"\bsrc\s*=", re.I)
TYPE_RE = re.compile(r"""\btype\s*=\s*["']([^"']+)["']""", re.I)


def iter_html_files(root: Path):
    for path in root.rglob("*.html"):
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        yield path


def script_type(attrs: str) -> str:
    match = TYPE_RE.search(attrs)
    return match.group(1).strip().lower() if match else ""


def check_script(body: str) -> str | None:
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as handle:
        handle.write(body)
        tmp = handle.name
    try:
        result = subprocess.run(
            ["node", "--check", tmp],
            capture_output=True,
            text=True,
        )
    finally:
        Path(tmp).unlink(missing_ok=True)
    if result.returncode == 0:
        return None
    err = (result.stderr or result.stdout).strip().splitlines()
    for line in err:
        if "SyntaxError" in line or "Unexpected" in line:
            return line.strip()
    return err[-1].strip() if err else "syntax error"


def main() -> int:
    failures: list[str] = []
    checked = 0
    files = 0
    for path in sorted(iter_html_files(ROOT)):
        files += 1
        text = path.read_text(encoding="utf-8", errors="replace")
        rel = path.relative_to(ROOT)
        for index, match in enumerate(SCRIPT_RE.finditer(text), start=1):
            attrs, body = match.group(1), match.group(2)
            if SRC_RE.search(attrs):
                continue
            if script_type(attrs) not in JS_TYPES:
                continue
            if not body.strip():
                continue
            checked += 1
            error = check_script(body)
            if error:
                failures.append(f"{rel}: inline script {index}: {error}")

    if failures:
        print(f"Inline JavaScript syntax errors: {len(failures)}", file=sys.stderr)
        for item in failures:
            print(item, file=sys.stderr)
        return 1

    print(f"Checked {checked} inline scripts in {files} HTML files. No syntax errors.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
