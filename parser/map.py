#!/usr/bin/env python3
"""Map stage: the lab dashboard's map data -> data/map.json (DATA.md, Map export; SCHEMA.md).

    node tools/map-fetch.mjs <dashboard> <static repo> <game build> <map json>    # tiles + map data
    python parser/map.py --map <map json> --game-build 42.22.2

data/map.json holds the place labels and the index of tiles that exist, so the site asks only for
those. The tiles themselves live in the static repo (D16). Output is sorted and byte-stable.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import schema  # noqa: E402

KINDS = ("town", "place", "building", "forest", "water")


def build(raw: dict[str, Any], game_build: str) -> dict[str, Any]:
    """The map.json document. Raises ValueError on a label kind or tile index it cannot read."""
    labels = []
    for n, label in enumerate(raw["labels"]):
        kind = str(label["kind"]).split("-")[0]  # water-small, water-nofade... are all water
        if kind not in KINDS:
            raise ValueError(f"label {n} ({label.get('name')}): unknown kind {label['kind']}")
        labels.append({"name": str(label["name"]), "kind": kind, "x": int(label["x"]), "y": int(label["y"])})
    pyramid = raw["pyramid"]
    tiles: dict[str, list[list[int]]] = {}
    for level in sorted(pyramid["have"], key=int):
        cells = sorted({(int(c) // 1000, int(c) % 1000) for c in pyramid["have"][level]})
        tiles[str(int(level))] = [[x, y] for x, y in cells]
    return {"schema": schema.SCHEMA_VERSION, "game_build": game_build, "tile": int(pyramid["tile"]),
            "extent": {"x": int(raw["authored"]["x2"]), "y": int(raw["authored"]["y2"])},
            "labels": sorted(labels, key=lambda l: (l["kind"], l["name"], l["x"], l["y"])), "tiles": tiles}


def dump(doc: dict[str, Any]) -> str:
    head = {k: v for k, v in doc.items() if k not in ("labels", "tiles")}
    out = json.dumps(head, indent=1)[:-2] + ',\n "labels": [\n  '
    out += ",\n  ".join(json.dumps(l, ensure_ascii=False, separators=(", ", ": ")) for l in doc["labels"]) + "\n ],\n"
    out += ' "tiles": {\n' + ",\n".join(f'  "{k}": {json.dumps(v, separators=(",", ":"))}' for k, v in doc["tiles"].items()) + "\n }\n}\n"
    return out


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--map", required=True)
    ap.add_argument("--game-build", required=True)
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    args = ap.parse_args(argv)
    meta = json.load(open(os.path.join(args.data, "meta.json"), encoding="utf-8"))
    if meta["game_build"] != args.game_build:
        print(f"refused: the map is of {args.game_build}, data/ is {meta['game_build']}")
        return 1
    try:
        doc = build(json.load(open(args.map, encoding="utf-8")), args.game_build)
    except (ValueError, KeyError) as e:
        print(f"refused: {e}")
        return 1
    errs = schema.validate("MapData", doc)
    if errs:
        print("\n".join(errs[:20]))
        return 1
    with open(os.path.join(args.data, "map.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(dump(doc))
    print(f"{len(doc['labels'])} labels; tiles per level: " + ", ".join(f"{k}: {len(v)}" for k, v in doc["tiles"].items()))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
