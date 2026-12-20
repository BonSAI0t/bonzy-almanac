#!/usr/bin/env python3
"""Greenhouse map stage: the lab's offline room scan (a CSV) -> data/greenhouses.json (DATA.md, Map export; SCHEMA.md).

    python parser/greenhouses.py --csv <map_greenhouses.csv> --game-build 42.23.0 --scanned-at 2026-12-20 \
        [--photos <lab greenhouse-photos folder> --static <bonzy-almanac-static>]

The scan has one row per map room whose name contains "greenhouse", the test the farming code makes
(SFarmingSystem:changeHealth). Published: rooms in the map itself; basement rooms (their place differs per save)
are counted. Each greenhouse is placed at its middle square (cx, cy), which the lab checked lies in the room.
With --photos, the lab's in-game photos (one per room, named after its middle square) are checked and copied to
the static repo as greenhouses/photos/<game_build>/<x>_<y>_<z>.jpg; each greenhouse says whether it has one.
Output is sorted and byte-stable.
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

COLUMNS = ("room", "z", "x1", "y1", "x2", "y2", "squares", "cx", "cy", "source")
PHOTO_SIZE = (1280, 720)


def read_scan(path: str) -> list[dict[str, str]]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    missing = [c for c in COLUMNS if rows and c not in rows[0]]
    if missing:
        raise ValueError(f"{path}: no column {', '.join(missing)}")
    return rows


def build(rows: list[dict[str, str]], game_build: str, scanned_at: str, scan_hash: str) -> dict[str, Any]:
    """The greenhouses.json document. Raises ValueError on a row that isn't a greenhouse room or doesn't add up."""
    rooms: dict[tuple[int, int, int], dict[str, int | bool]] = {}
    basement = 0
    for n, row in enumerate(rows, start=2):
        if "greenhouse" not in row["room"].lower():
            raise ValueError(f"line {n}: room {row['room']!r} is not a greenhouse")
        if row["source"] not in ("map", "basement"):
            raise ValueError(f"line {n}: unknown source {row['source']!r}")
        if row["source"] == "basement":
            basement += 1
            continue
        x1, y1, x2, y2, z, x, y, squares = (int(row[k]) for k in ("x1", "y1", "x2", "y2", "z", "cx", "cy", "squares"))
        if not (x1 <= x <= x2 and y1 <= y <= y2):
            raise ValueError(f"line {n}: the middle {x}, {y} is outside the room")
        if not 0 < squares <= (x2 - x1 + 1) * (y2 - y1 + 1):
            raise ValueError(f"line {n}: {squares} squares don't fit the room's bounds")
        if (x, y, z) in rooms:
            raise ValueError(f"line {n}: two rooms with the middle {x}, {y}, {z}")
        rooms[(x, y, z)] = {"x1": x1, "y1": y1, "x2": x2, "y2": y2, "squares": squares, "photo": False}
    return {"schema": schema.SCHEMA_VERSION, "game_build": game_build, "scanned_at": scanned_at, "scan": scan_hash,
            "left_out": {"basement": basement}, "photos": None,
            "greenhouses": [{"x": x, "y": y, "z": z, **rooms[(x, y, z)]} for x, y, z in sorted(rooms)]}


def read_photos(folder: str, doc: dict[str, Any]) -> list[str]:
    """Checks the lab's greenhouse-photos.json against the files and the published rooms; marks the rooms that
    have a photo and returns the photo files. Raises ValueError on anything that does not match."""
    with open(os.path.join(folder, "greenhouse-photos.json"), encoding="utf-8") as f:
        index = json.load(f)
    if index["meta"]["game_build"] != doc["game_build"]:
        raise ValueError(f"the photos are of {index['meta']['game_build']}, the scan of {doc['game_build']}")
    by_square = {(g["x"], g["y"], g["z"]): g for g in doc["greenhouses"]}
    files = []
    for rec in index["photos"]:
        square = (rec["x"], rec["y"], rec["z"])
        name = "%d_%d_%d.jpg" % square
        room = by_square.get(square)
        if room is None:
            raise ValueError(f"photo {name}: no published greenhouse has that middle square")
        if room["photo"]:
            raise ValueError(f"photo {name}: listed twice")
        if rec["file"] is None:
            continue
        if rec["file"] != name or (rec["width"], rec["height"]) != PHOTO_SIZE:
            raise ValueError(f"photo {rec['file']}: expected {name} at {PHOTO_SIZE[0]}x{PHOTO_SIZE[1]}")
        if sha256_file(os.path.join(folder, name)) != rec["sha256"]:
            raise ValueError(f"photo {name}: sha256 does not match the index")
        room["photo"] = True
        files.append(name)
    doc["photos"] = doc["game_build"] if files else None
    return sorted(files)


def dump(doc: dict[str, Any]) -> str:
    head = {k: v for k, v in doc.items() if k != "greenhouses"}
    lines = [json.dumps(g, separators=(", ", ": ")) for g in doc["greenhouses"]]
    return json.dumps(head, indent=1)[:-2] + ',\n "greenhouses": [\n  ' + ",\n  ".join(lines) + "\n ]\n}\n"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--csv", required=True)
    ap.add_argument("--game-build", required=True)
    ap.add_argument("--scanned-at", required=True, help="the day the lab ran the scan, YYYY-MM-DD")
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    ap.add_argument("--photos", help="the lab's greenhouse-photos folder (with greenhouse-photos.json)")
    ap.add_argument("--static", help="the bonzy-almanac-static repo; needed with --photos")
    args = ap.parse_args(argv)
    if bool(args.photos) != bool(args.static):
        print("refused: --photos and --static go together")
        return 1
    meta = json.load(open(os.path.join(args.data, "meta.json"), encoding="utf-8"))
    if meta["game_build"] != args.game_build:
        print(f"refused: the scan is of {args.game_build}, data/ is {meta['game_build']}")
        return 1
    try:
        doc = build(read_scan(args.csv), args.game_build, args.scanned_at, "sha256:" + sha256_file(args.csv))
        photos = read_photos(args.photos, doc) if args.photos else []
    except ValueError as e:
        print(f"refused: {e}")
        return 1
    errs = schema.validate("Greenhouses", doc)
    if errs:
        print("\n".join(errs[:20]))
        return 1
    if photos:
        out = os.path.join(args.static, "greenhouses", "photos", args.game_build)
        os.makedirs(out, exist_ok=True)
        for name in photos:
            shutil.copyfile(os.path.join(args.photos, name), os.path.join(out, name))
    with open(os.path.join(args.data, "greenhouses.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(dump(doc))
    print(f"{len(doc['greenhouses'])} greenhouses, {len(photos)} with a photo; left out: {doc['left_out']['basement']} in seeded basements")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
