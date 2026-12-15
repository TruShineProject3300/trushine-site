#!/usr/bin/env python3
"""Scan HTML (and optional JS) for banned or risky TruShine claims.

Writes a page-hit count per phrase. Review buckets (same-day, emergency,
em dash) are counted separately from the hard bans.

Usage:
  python3 scripts/scan_banned_phrases.py [--include-drafts] [--json]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

DRAFT_PREFIXES = (
    "city-pages-seo-v2/",
    "kitchen-compliance-2026-seo-pages/",
    "sep1-city-pages/",
    "week-aug25-31/",
    "trushine-content/",
    "full-week/",
    "sep1-blog/",
)

# Duluth template and the seven hood pages rewritten on PR #87.
# Reported on their own so a live-site scan can exclude them.
OUT_OF_SCOPE = {
    "hood-cleaning-duluth-ga.html",
    "es/limpieza-de-campanas-duluth-ga.html",
    "hood-cleaning-chamblee-ga.html",
    "hood-cleaning-dunwoody-ga.html",
    "hood-cleaning-johns-creek-ga.html",
    "hood-cleaning-norcross-ga.html",
    "hood-cleaning-peachtree-corners-ga.html",
    "hood-cleaning-sandy-springs-ga.html",
    "hood-cleaning-tucker-ga.html",
}

PHRASES = [
    ("same_business_day", re.compile(r"same[\s-]business[\s-]day", re.I)),
    ("same_day", re.compile(r"same[\s-]day", re.I)),
    ("one_vendor", re.compile(r"one vendor", re.I)),
    ("one_invoice", re.compile(r"one invoice", re.I)),
    ("single_vendor", re.compile(r"single vendor", re.I)),
    ("h24", re.compile(r"24\s*/\s*7|24-7", re.I)),
    ("emergency", re.compile(r"emergency", re.I)),
    ("price", re.compile(r"\$\s?\d")),
    ("epa_compliant", re.compile(r"epa[\s-]compliant", re.I)),
    ("epa_licensed", re.compile(r"epa[\s-]licensed", re.I)),
    ("nfpa_2025", re.compile(r"2025\s+nfpa", re.I)),
    ("nfpa96_domain", re.compile(r"nfpa96[a-z0-9-]*\.(?:com|net|org)", re.I)),
    ("compliance_sticker", re.compile(r"compliance sticker", re.I)),
    ("fry360", re.compile(r"fry\s?360", re.I)),
    (
        "client_venue",
        re.compile(
            r"cook\s*out|atlanta united|state farm arena|mercedes-benz stadium|"
            r"truist park|\bpatina\b|delaware north|hundredfold",
            re.I,
        ),
    ),
    ("em_dash", re.compile("—")),
    ("oil_stat", re.compile(r"oil life[^\n<]{0,40}(?:50|60)\s*%|(?:50|60)\s*%[^\n<]{0,40}oil", re.I)),
    ("fire_stat", re.compile(r"7[,.]?410|57\s*%\s*caused", re.I)),
]


def iter_files(root: str, include_drafts: bool):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d != ".git" and d != "node_modules"]
        for name in filenames:
            if not name.endswith((".html", ".js", ".txt")):
                continue
            rel = os.path.relpath(os.path.join(dirpath, name), root)
            if not include_drafts and rel.startswith(DRAFT_PREFIXES):
                continue
            yield rel


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=".")
    parser.add_argument("--include-drafts", action="store_true")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--show", type=int, default=0, help="print N sample files per phrase")
    args = parser.parse_args()
    root = args.root
    groups = {"live": {}, "out_of_scope": {}, "js_txt": {}}
    samples = {key: [] for key, _ in PHRASES}

    for rel in iter_files(root, args.include_drafts):
        text = open(os.path.join(root, rel), encoding="utf-8", errors="replace").read()
        if rel.endswith(".html") and rel in OUT_OF_SCOPE:
            bucket = "out_of_scope"
        elif rel.endswith(".html"):
            bucket = "live"
        else:
            bucket = "js_txt"
        for key, pattern in PHRASES:
            if pattern.search(text):
                groups[bucket].setdefault(key, set()).add(rel)
                if len(samples[key]) < args.show and bucket == "live":
                    samples[key].append(rel)

    if args.json:
        payload = {
            bucket: {key: sorted(files) for key, files in data.items()}
            for bucket, data in groups.items()
        }
        payload["counts"] = {
            bucket: {key: len(files) for key, files in data.items()}
            for bucket, data in groups.items()
        }
        json.dump(payload, sys.stdout, indent=2)
        sys.stdout.write("\n")
        return 0

    print(f"{'phrase':22} {'live':>6} {'skip':>6} {'other':>6}")
    keys = [k for k, _ in PHRASES]
    for key in keys:
        live = len(groups["live"].get(key, ()))
        skip = len(groups["out_of_scope"].get(key, ()))
        other = len(groups["js_txt"].get(key, ()))
        print(f"{key:22} {live:6} {skip:6} {other:6}")
    if args.show:
        for key, files in samples.items():
            if files:
                print(f"\n{key}:")
                for rel in files:
                    print(f"  {rel}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
