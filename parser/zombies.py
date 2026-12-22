#!/usr/bin/env python3
"""Zombie population stage: the lab's per-cell Target population reads (two CSVs) -> data/zombies.json
(DATA.md, Map export; SCHEMA.md).

    python parser/zombies.py --tgsrr <targets_tgsrr.csv> --default <targets_default.csv> --game-build 42.23.0 --read-at 2026-12-22

Each CSV has one row per map cell (256 by 256 squares; cell_x, cell_y, target, effective): the Target population
the game's debug population window shows for the cell at its first load in a new world, under Rob's TGSRR sandbox
settings and under the default ones. Published: every cell whose Target is above 0. Nothing is computed from them.
Output is sorted and byte-stable.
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

COLUMNS = ("cell_x", "cell_y", "target", "effective")
CELL = 256
WORLDS = ("tgsrr", "default")


def read_scan(path: str) -> list[dict[str, str]]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    missing = [c for c in COLUMNS if rows and c not in rows[0]]
    if missing:
        raise ValueError(f"{path}: no column {', '.join(missing)}")
    return rows


def world(rows: list[dict[str, str]], scan_hash: str) -> dict[str, Any]:
    """One world's entry. Raises ValueError on a repeated cell or a value that isn't a whole number from 0 up."""
    seen: set[tuple[int, int]] = set()
    cells = []
    for n, row in enumerate(rows, start=2):
        try:
            x, y, target = int(row["cell_x"]), int(row["cell_y"]), int(row["target"])
        except ValueError:
            raise ValueError(f"line {n}: not a whole number") from None
        if x < 0 or y < 0 or target < 0:
            raise ValueError(f"line {n}: a negative value")
        if (x, y) in seen:
            raise ValueError(f"line {n}: cell {x}, {y} twice")
        seen.add((x, y))
        if target:
            cells.append({"x": x, "y": y, "n": target})
    cells.sort(key=lambda c: (c["x"], c["y"]))
    return {"scan": scan_hash, "read": len(rows), "total": sum(c["n"] for c in cells), "cells": cells}


def build(worlds: dict[str, tuple[list[dict[str, str]], str]], game_build: str, read_at: str) -> dict[str, Any]:
    """The zombies.json document."""
    out = {name: world(*worlds[name]) for name in WORLDS}
    if out["tgsrr"]["read"] != out["default"]["read"]:
        raise ValueError(f"the worlds have {out['tgsrr']['read']} and {out['default']['read']} cells")
    return {"schema": schema.SCHEMA_VERSION, "game_build": game_build, "read_at": read_at, "cell": CELL, "worlds": out}


def dump(doc: dict[str, Any]) -> str:
    """One line per cell, so a new read diffs cell by cell."""
    parts = []
    for name in WORLDS:
        w = doc["worlds"][name]
        head = json.dumps({k: v for k, v in w.items() if k != "cells"}, separators=(", ", ": "))[:-1]
        cells = ",\n    ".join(json.dumps(c, separators=(", ", ": ")) for c in w["cells"])
        parts.append(f'  "{name}": {head}, "cells": [\n    {cells}\n  ]}}')
    head = json.dumps({k: v for k, v in doc.items() if k != "worlds"}, indent=1)[:-2]
    return head + ',\n "worlds": {\n' + ",\n".join(parts) + "\n }\n}\n"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--tgsrr", required=True)
    ap.add_argument("--default", required=True)
    ap.add_argument("--game-build", required=True)
    ap.add_argument("--read-at", required=True, help="the day the lab delivered the reads, YYYY-MM-DD")
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    args = ap.parse_args(argv)
    meta = json.load(open(os.path.join(args.data, "meta.json"), encoding="utf-8"))
    if meta["game_build"] != args.game_build:
        print(f"refused: the reads are of {args.game_build}, data/ is {meta['game_build']}")
        return 1
    try:
        files = {"tgsrr": args.tgsrr, "default": args.default}
        doc = build({k: (read_scan(p), "sha256:" + sha256_file(p)) for k, p in files.items()}, args.game_build, args.read_at)
    except ValueError as e:
        print(f"refused: {e}")
        return 1
    errs = schema.validate("Zombies", doc)
    if errs:
        print("\n".join(errs[:20]))
        return 1
    with open(os.path.join(args.data, "zombies.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(dump(doc))
    for name in WORLDS:
        w = doc["worlds"][name]
        print(f"{name}: {w['read']} cells read, {len(w['cells'])} above 0, total {w['total']:,}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
