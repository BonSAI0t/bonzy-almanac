#!/usr/bin/env python3
"""Trap map stage: the lab's offline map scan (a CSV) -> data/traps.json (DATA.md, Map export; SCHEMA.md).

    python parser/traps.py --csv <map_traps.csv> --game-build 42.23.0 --scanned-at 2026-12-18 \
        [--photos <lab trap-photos folder> --static <bonzy-almanac-static>]

The scan reads the game's map files, not a save, so it needs no sandbox profile. Published: trap objects
placed in the map itself. Left out, and counted: traps in seeded basements (their place differs per save)
and trap sprites that are floor decoration with no trap object. Output is sorted and byte-stable.
With --photos, the lab's in-game photos (DATA.md, Map export) are checked against the published traps and
copied to the static repo as traps/photos/<game_build>/<x>_<y>_<z>.jpg; each trap says whether it has one.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import shutil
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
            "left_out": left_out, "photos": None,
            "traps": [{"x": x, "y": y, "z": z, "item": item, "photo": False} for x, y, z, item in sorted(traps)]}


PHOTO_SIZE = (1280, 720)


def read_photos(folder: str, doc: dict[str, Any]) -> list[str]:
    """Checks the lab's trap-photos.json against the files and the published traps; marks the traps that have
    a photo and returns the photo files. Raises ValueError on anything that does not match."""
    with open(os.path.join(folder, "trap-photos.json"), encoding="utf-8") as f:
        index = json.load(f)
    if index["meta"]["game_build"] != doc["game_build"]:
        raise ValueError(f"the photos are of {index['meta']['game_build']}, the scan of {doc['game_build']}")
    by_square = {(t["x"], t["y"], t["z"]): t for t in doc["traps"]}
    files = []
    for rec in index["photos"]:
        square = (rec["x"], rec["y"], rec["z"])
        name = "%d_%d_%d.jpg" % square
        trap = by_square.get(square)
        if trap is None or trap["item"] != rec["item"]:
            raise ValueError(f"photo {name}: no published {rec['item']} on that square")
        if rec["file"] is None:
            continue
        if rec["file"] != name or (rec["width"], rec["height"]) != PHOTO_SIZE:
            raise ValueError(f"photo {rec['file']}: expected {name} at {PHOTO_SIZE[0]}x{PHOTO_SIZE[1]}")
        if sha256_file(os.path.join(folder, name)) != rec["sha256"]:
            raise ValueError(f"photo {name}: sha256 does not match the index")
        if trap["photo"]:
            raise ValueError(f"photo {name}: listed twice")
        trap["photo"] = True
        files.append(name)
    doc["photos"] = doc["game_build"] if files else None
    return sorted(files)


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
    ap.add_argument("--photos", help="the lab's trap-photos folder (with trap-photos.json)")
    ap.add_argument("--static", help="the bonzy-almanac-static repo; needed with --photos")
    args = ap.parse_args(argv)
    if bool(args.photos) != bool(args.static):
        print("refused: --photos and --static go together")
        return 1
    meta = json.load(open(os.path.join(args.data, "meta.json"), encoding="utf-8"))
    if meta["game_build"] != args.game_build:
        print(f"refused: the scan is of {args.game_build}, data/ is {meta['game_build']}")
        return 1
    core = json.load(open(os.path.join(args.data, "core.json"), encoding="utf-8"))
    try:
        doc = build(read_scan(args.csv), args.game_build, args.scanned_at, "sha256:" + sha256_file(args.csv), core["items"])
        photos = read_photos(args.photos, doc) if args.photos else []
    except ValueError as e:
        print(f"refused: {e}")
        return 1
    errs = schema.validate("Traps", doc)
    if errs:
        print("\n".join(errs[:20]))
        return 1
    if photos:
        out = os.path.join(args.static, "traps", "photos", args.game_build)
        os.makedirs(out, exist_ok=True)
        for name in photos:
            shutil.copyfile(os.path.join(args.photos, name), os.path.join(out, name))
    with open(os.path.join(args.data, "traps.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(dump(doc))
    print(f"{len(doc['traps'])} traps, {len(photos)} with a photo; left out: {doc['left_out']['basement']} in seeded basements, "
          f"{doc['left_out']['decoration']} floor decoration")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
