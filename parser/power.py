#!/usr/bin/env python3
"""Power map stage: the lab's offline scan of generators and propane (a CSV) -> data/power.json (DATA.md, Map
export; SCHEMA.md).

    python parser/power.py --csv <map_power.csv> --game-build 42.23.0 --scanned-at 2026-12-21 \
        [--photos <lab power-photos folder> --static <bonzy-almanac-static>]

The scan has one row per placed object: a generator (its pickup gives one of the four generator items), a
standing propane tank (its pickup gives Base.PropaneTank) or a propane barbecue (a sprite with the PropaneTank
property). Whether a barbecue has its tank comes from its sprite (IsoBarbecue.isSpriteWithPropaneTank: sprites
36-39 with, 44-47 without). Published: objects in the map itself; ones in seeded basements (their place differs
per save) are counted. Generators the game adds to rooms per save (IsoCell, OnSeeNewRoom) are not in the scan.
With --photos, the lab's in-game photos (one per object, named after its square) are checked and copied to the
static repo as power/photos/<game_build>/<x>_<y>_<z>.jpg; each object says whether it has one. Output is sorted
and byte-stable.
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

COLUMNS = ("x", "y", "z", "kind", "type", "has_tank", "sprite", "source")
PHOTO_SIZE = (1280, 720)
GENERATORS = ("Base.Generator", "Base.Generator_Blue", "Base.Generator_Yellow", "Base.Generator_Old")
TANK = "Base.PropaneTank"
# The propane barbecue's sprites: with its tank, and the same barbecue without (IsoBarbecue, +8 / -8).
BBQ_SPRITES = {**{f"appliances_cooking_01_{n}": True for n in range(36, 40)}, **{f"appliances_cooking_01_{n}": False for n in range(44, 48)}}
# Photos the site leaves out, by <x>_<y>_<z>, with why: the photo does not show the object.
HIDDEN_PHOTOS = {
    "2267_14197_0": "the building had burned in the lab's save (a per-save story), so the photo shows a ruin without the barbecue (the lab's photo check, Dec 22, 2026)",
}


def read_scan(path: str) -> list[dict[str, str]]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    missing = [c for c in COLUMNS if rows and c not in rows[0]]
    if missing:
        raise ValueError(f"{path}: no column {', '.join(missing)}")
    return rows


def build(rows: list[dict[str, str]], game_build: str, scanned_at: str, scan_hash: str, items: dict[str, Any]) -> dict[str, Any]:
    """The power.json document. Raises ValueError on a row that isn't a known power object or doesn't add up."""
    things: dict[tuple[int, int, int], dict[str, Any]] = {}
    basement = 0
    for n, row in enumerate(rows, start=2):
        kind, kind_type = row["kind"], row["type"]
        if row["source"] not in ("map", "basement"):
            raise ValueError(f"line {n}: unknown source {row['source']!r}")
        if kind == "generator":
            if kind_type not in GENERATORS:
                raise ValueError(f"line {n}: {kind_type!r} is not a generator")
            thing = {"kind": kind, "item": kind_type, "tank": None}
        elif kind == "propane_tank":
            if kind_type != TANK:
                raise ValueError(f"line {n}: a propane tank gives {kind_type!r}, not {TANK}")
            thing = {"kind": kind, "item": TANK, "tank": None}
        elif kind == "propane_bbq":
            if row["sprite"] not in BBQ_SPRITES:
                raise ValueError(f"line {n}: {row['sprite']!r} is not a propane barbecue")
            if row["has_tank"] not in ("0", "1") or (row["has_tank"] == "1") != BBQ_SPRITES[row["sprite"]]:
                raise ValueError(f"line {n}: has_tank {row['has_tank']!r} does not match the sprite {row['sprite']}")
            thing = {"kind": kind, "item": None, "tank": BBQ_SPRITES[row["sprite"]]}
        else:
            raise ValueError(f"line {n}: unknown kind {kind!r}")
        if thing["item"] is not None and thing["item"] not in items:
            raise ValueError(f"line {n}: {thing['item']} is not an item in core.json")
        if row["source"] == "basement":
            basement += 1
            continue
        square = (int(row["x"]), int(row["y"]), int(row["z"]))
        if square in things:
            raise ValueError(f"line {n}: two objects on {square}")
        things[square] = thing
    return {"schema": schema.SCHEMA_VERSION, "game_build": game_build, "scanned_at": scanned_at, "scan": scan_hash,
            "left_out": {"basement": basement}, "photos": None,
            "things": [{"x": x, "y": y, "z": z, **things[(x, y, z)], "photo": False} for x, y, z in sorted(things)]}


def read_photos(folder: str, doc: dict[str, Any]) -> list[str]:
    """Checks the lab's power-photos.json against the files and the published objects; marks the objects that
    have a photo and returns the photo files. Raises ValueError on anything that does not match."""
    with open(os.path.join(folder, "power-photos.json"), encoding="utf-8") as f:
        index = json.load(f)
    if index["meta"]["game_build"] != doc["game_build"]:
        raise ValueError(f"the photos are of {index['meta']['game_build']}, the scan of {doc['game_build']}")
    by_square = {(t["x"], t["y"], t["z"]): t for t in doc["things"]}
    seen: set[tuple[int, int, int]] = set()
    files = []
    for rec in index["photos"]:
        square = (rec["x"], rec["y"], rec["z"])
        name = "%d_%d_%d.jpg" % square
        thing = by_square.get(square)
        if thing is None or rec["kind"] != thing["kind"]:
            raise ValueError(f"photo {name}: no published {rec['kind']} on that square")
        if square in seen:
            raise ValueError(f"photo {name}: listed twice")
        seen.add(square)
        if rec["file"] is None or name[:-4] in HIDDEN_PHOTOS:
            continue
        if rec["file"] != name or (rec["width"], rec["height"]) != PHOTO_SIZE:
            raise ValueError(f"photo {rec['file']}: expected {name} at {PHOTO_SIZE[0]}x{PHOTO_SIZE[1]}")
        if sha256_file(os.path.join(folder, name)) != rec["sha256"]:
            raise ValueError(f"photo {name}: sha256 does not match the index")
        thing["photo"] = True
        files.append(name)
    doc["photos"] = doc["game_build"] if files else None
    return sorted(files)


def dump(doc: dict[str, Any]) -> str:
    head = {k: v for k, v in doc.items() if k != "things"}
    lines = [json.dumps(t, separators=(", ", ": ")) for t in doc["things"]]
    return json.dumps(head, indent=1)[:-2] + ',\n "things": [\n  ' + ",\n  ".join(lines) + "\n ]\n}\n"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--csv", required=True)
    ap.add_argument("--game-build", required=True)
    ap.add_argument("--scanned-at", required=True, help="the day the lab ran the scan, YYYY-MM-DD")
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    ap.add_argument("--photos", help="the lab's power-photos folder (with power-photos.json)")
    ap.add_argument("--static", help="the bonzy-almanac-static repo; needed with --photos")
    args = ap.parse_args(argv)
    if bool(args.photos) != bool(args.static):
        print("refused: --photos and --static go together")
        return 1
    meta = json.load(open(os.path.join(args.data, "meta.json"), encoding="utf-8"))
    if meta["game_build"] != args.game_build:
        print(f"refused: the scan is of {args.game_build}, data/ is {meta['game_build']}")
        return 1
    items = json.load(open(os.path.join(args.data, "core.json"), encoding="utf-8"))["items"]
    try:
        doc = build(read_scan(args.csv), args.game_build, args.scanned_at, "sha256:" + sha256_file(args.csv), items)
        photos = read_photos(args.photos, doc) if args.photos else []
    except ValueError as e:
        print(f"refused: {e}")
        return 1
    errs = schema.validate("Power", doc)
    if errs:
        print("\n".join(errs[:20]))
        return 1
    if photos:
        out = os.path.join(args.static, "power", "photos", args.game_build)
        os.makedirs(out, exist_ok=True)
        for name in photos:
            shutil.copyfile(os.path.join(args.photos, name), os.path.join(out, name))
    with open(os.path.join(args.data, "power.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(dump(doc))
    kinds = {k: sum(t["kind"] == k for t in doc["things"]) for k in ("generator", "propane_tank", "propane_bbq")}
    print(f"{len(doc['things'])} objects ({kinds}), {len(photos)} with a photo; left out: {doc['left_out']['basement']} in seeded basements")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
