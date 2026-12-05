#!/usr/bin/env python3
"""Trap map stage: the lab's offline map scan (a CSV) -> data/traps.json (DATA.md, Map export; SCHEMA.md).

    python parser/traps.py --csv <map_traps.csv> --game-build 42.22.2 --scanned-at 2026-12-05

The scan reads the game's map files, not a save, so it needs no sandbox profile. Published: trap objects
placed in the map itself. Left out, and counted: traps in seeded basements (their place differs per save)
and trap sprites that are floor decoration with no trap object. Output is sorted and byte-stable.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import schema  # noqa: E402
from common import sha256_file  # noqa: E402

COLUMNS = ("x", "y", "z", "type", "kind", "source")


def read_scan(path: str) -> list[dict[str, str]]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    missing = [c for c in COLUMNS if rows and c not in rows[0]]
    if missing:
        raise ValueError(f"{path}: no column {', '.join(missing)}")
    return rows


def build(rows: list[dict[str, str]], game_build: str, scanned_at: str, scan_hash: str, items: Any) -> dict[str, Any]:
    """The traps.json document. Raises ValueError on a row it cannot place or an item core.json does not have."""
    traps: set[tuple[int, int, int, str]] = set()
    left_out = {"basement": 0, "decoration": 0}
    for n, row in enumerate(rows, start=2):
        if row["kind"] not in ("object", "floor_decal") or row["source"] not in ("map", "basement"):
            raise ValueError(f"line {n}: unknown kind or source ({row['kind']}, {row['source']})")
        if row["kind"] == "floor_decal":
            left_out["decoration"] += 1
        elif row["source"] == "basement":
            left_out["basement"] += 1
        else:
            if row["type"] not in items:
                raise ValueError(f"line {n}: {row['type']} is not an item in core.json")
            traps.add((int(row["x"]), int(row["y"]), int(row["z"]), row["type"]))
    return {"schema": schema.SCHEMA_VERSION, "game_build": game_build, "scanned_at": scanned_at, "scan": scan_hash,
            "left_out": left_out, "traps": [{"x": x, "y": y, "z": z, "item": item} for x, y, z, item in sorted(traps)]}


def dump(doc: dict[str, Any]) -> str:
    head = {k: v for k, v in doc.items() if k != "traps"}
    lines = [json.dumps(t, separators=(", ", ": ")) for t in doc["traps"]]
    return json.dumps(head, indent=1)[:-2] + ',\n "traps": [\n  ' + ",\n  ".join(lines) + "\n ]\n}\n"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--csv", required=True)
    ap.add_argument("--game-build", required=True)
    ap.add_argument("--scanned-at", required=True, help="the day the lab ran the scan, YYYY-MM-DD")
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    args = ap.parse_args(argv)
    meta = json.load(open(os.path.join(args.data, "meta.json"), encoding="utf-8"))
    if meta["game_build"] != args.game_build:
        print(f"refused: the scan is of {args.game_build}, data/ is {meta['game_build']}")
        return 1
    core = json.load(open(os.path.join(args.data, "core.json"), encoding="utf-8"))
    try:
        doc = build(read_scan(args.csv), args.game_build, args.scanned_at, "sha256:" + sha256_file(args.csv), core["items"])
    except ValueError as e:
        print(f"refused: {e}")
        return 1
    errs = schema.validate("Traps", doc)
    if errs:
        print("\n".join(errs[:20]))
        return 1
    with open(os.path.join(args.data, "traps.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(dump(doc))
    print(f"{len(doc['traps'])} traps; left out: {doc['left_out']['basement']} in seeded basements, "
          f"{doc['left_out']['decoration']} floor decoration")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
