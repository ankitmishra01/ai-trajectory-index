#!/usr/bin/env python3
"""Merge one annual external index into data/external-indices.json.

Usage:
  python3 scripts/merge-external-index.py <key> <year> <source_url> <csv>

<csv> needs columns iso3 and score (published 0-100 score). Every country in the
index gets the new edition's value, or null when that edition does not rank it, so
an old edition's number is never mixed with a new one. The file keeps its
one-line-per-country layout.
"""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "external-indices.json"
KEYS = ["oxford_insights", "stanford_hai", "tortoise", "wipo_gii", "wef_gci", "itu_idi"]


def slug_to_iso3():
    text = (ROOT / "lib" / "slugToIso3.ts").read_text()
    return dict(re.findall(r'"?([a-z0-9-]+)"?\s*:\s*"([A-Z]{3})"', text))


def fmt_num(v):
    if v is None:
        return "null"
    return str(int(v)) if float(v).is_integer() else str(v)


def dump(ext):
    out = ["{", f'  "_readme": {json.dumps(ext["_readme"], ensure_ascii=False)},', '  "sources": {']
    srcs = list(ext["sources"].items())
    for i, (k, v) in enumerate(srcs):
        key = f'"{k}":'.ljust(19)
        body = ", ".join(f'"{a}": {json.dumps(b, ensure_ascii=False)}' for a, b in v.items())
        out.append(f"    {key}{{ {body} }}" + ("," if i < len(srcs) - 1 else ""))
    out += ["  },", '  "countries": {']
    rows = list(ext["countries"].items())
    for i, (slug, v) in enumerate(rows):
        key = f'"{slug}":'.ljust(26)
        parts = []
        for k in KEYS + [k for k in v if k not in KEYS]:
            if k in v:
                parts.append(f'"{k}": {fmt_num(v[k])}')
        out.append(f"    {key}{{ {', '.join(parts)} }}" + ("," if i < len(rows) - 1 else ""))
    out += ["  }", "}"]
    return "\n".join(out) + "\n"


def main():
    if len(sys.argv) == 2 and sys.argv[1] == "--reformat":
        DATA.write_text(dump(json.loads(DATA.read_text())))
        return
    key, year, url, path = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
    ext = json.loads(DATA.read_text())
    m = slug_to_iso3()
    new = {r["iso3"]: float(r["score"]) for r in csv.DictReader(open(path))}
    before = sum(1 for v in ext["countries"].values() if v.get(key) is not None)
    for slug, v in ext["countries"].items():
        v[key] = new.get(m.get(slug))
    src = ext["sources"].get(key, {})
    src.update({"year": year, "url": url})
    ext["sources"][key] = src
    DATA.write_text(dump(ext))
    after = sum(1 for v in ext["countries"].values() if v.get(key) is not None)
    unmatched = sorted(set(new) - set(m.values()))
    print(f"{key} {year}: {after} countries scored (was {before}); not in index: {unmatched}")


if __name__ == "__main__":
    main()
