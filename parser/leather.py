#!/usr/bin/env python3
"""Leather map stage: the lab's offline rug scan (a CSV) -> data/leather.json (DATA.md, Map export; SCHEMA.md).

    python parser/leather.py --csv <map_leather.csv> --game-build 42.23.0 --scanned-at 2026-12-20 \
        [--photos <lab leather-photos folder> --static <bonzy-almanac-static>]

The scan has one row per rug tile; a rug is a whole sprite grid (1, 4 or 9 tiles) named by its anchor tile, and
picking up any tile of it gives one item, the rug's. Published: rugs placed in the map itself, one per anchor.
Left out, and counted: rugs in seeded basements (their place differs per save) and floor_decal tiles (loose
pieces of incomplete rugs, which can't be picked up). Output is sorted and byte-stable.
With --photos, the lab's in-game photos (one per published rug, named after its anchor) are checked and
copied to the static repo as leather/photos/<game_build>/<x>_<y>_<z>.jpg; each rug says whether it has one.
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

COLUMNS = ("x", "y", "z", "type", "kind", "source", "anchor", "tiles")
PHOTO_SIZE = (1280, 720)
# Photos the lab took but the site leaves out, with why (the rug's square shows, the rug doesn't).
HIDDEN_PHOTOS = {
    "1986_8598_1": "a see-through arched door and an armchair stand in front of the rug (the lab's frame check, Dec 20, 2026)",
}


def read_scan(path: str) -> list[dict[str, str]]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    missing = [c for c in COLUMNS if rows and c not in rows[0]]
    if missing:
        raise ValueError(f"{path}: no column {', '.join(missing)}")
    return rows


def _square(text: str, n: int) -> tuple[int, int, int]:
    parts = text.split("_")
    if len(parts) != 3:
        raise ValueError(f"line {n}: anchor {text!r} is not x_y_z")
    x, y, z = (int(p) for p in parts)
    return x, y, z


def build(rows: list[dict[str, str]], game_build: str, scanned_at: str, scan_hash: str, items: Any) -> dict[str, Any]:
    """The leather.json document. Raises ValueError on a row it cannot place, an item core.json does not have,
    or a rug whose tiles don't add up (count, item or anchor)."""
    rugs: dict[tuple[int, int, int], dict[str, Any]] = {}
    basement: set[tuple[int, int, int]] = set()
    decoration = 0
    for n, row in enumerate(rows, start=2):
        if row["kind"] not in ("object", "floor_decal") or row["source"] not in ("map", "basement"):
            raise ValueError(f"line {n}: unknown kind or source ({row['kind']}, {row['source']})")
        if row["kind"] == "floor_decal":
            decoration += 1
            continue
        anchor = _square(row["anchor"], n)
        if row["source"] == "basement":
            basement.add(anchor)
            continue
        if row["type"] not in items:
            raise ValueError(f"line {n}: {row['type']} is not an item in core.json")
        tiles = int(row["tiles"])
        if tiles not in (1, 4, 9):
            raise ValueError(f"line {n}: a rug of {tiles} tiles")
        rug = rugs.setdefault(anchor, {"item": row["type"], "tiles": tiles, "rows": set()})
        if rug["item"] != row["type"] or rug["tiles"] != tiles:
            raise ValueError(f"line {n}: rug {row['anchor']} has tiles of different items or sizes")
        rug["rows"].add((int(row["x"]), int(row["y"]), int(row["z"])))
    for anchor, rug in rugs.items():
        name = "%d_%d_%d" % anchor
        if anchor not in rug["rows"]:
            raise ValueError(f"rug {name}: no row for its anchor tile")
        if len(rug["rows"]) != rug["tiles"]:
            raise ValueError(f"rug {name}: {len(rug['rows'])} tiles, expected {rug['tiles']}")
    return {"schema": schema.SCHEMA_VERSION, "game_build": game_build, "scanned_at": scanned_at, "scan": scan_hash,
            "left_out": {"basement": len(basement), "decoration": decoration}, "photos": None,
            "rugs": [{"x": x, "y": y, "z": z, "item": rugs[(x, y, z)]["item"], "tiles": rugs[(x, y, z)]["tiles"], "photo": False}
                     for x, y, z in sorted(rugs)]}


def read_photos(folder: str, doc: dict[str, Any]) -> list[str]:
    """Checks the lab's leather-photos.json against the files and the published rugs; marks the rugs that have
    a photo the site shows and returns those files. Raises ValueError on anything that does not match."""
    with open(os.path.join(folder, "leather-photos.json"), encoding="utf-8") as f:
        index = json.load(f)
    if index["meta"]["game_build"] != doc["game_build"]:
        raise ValueError(f"the photos are of {index['meta']['game_build']}, the scan of {doc['game_build']}")
    by_square = {(r["x"], r["y"], r["z"]): r for r in doc["rugs"]}
    files, seen = [], set()
    for rec in index["photos"]:
        square = (rec["x"], rec["y"], rec["z"])
        name = "%d_%d_%d.jpg" % square
        rug = by_square.get(square)
        if rug is None or rug["item"] != rec["item"]:
            raise ValueError(f"photo {name}: no published {rec['item']} rug anchored on that square")
        if square in seen:
            raise ValueError(f"photo {name}: listed twice")
        seen.add(square)
        if rec["file"] is None or name[:-4] in HIDDEN_PHOTOS:
            continue
        if rec["file"] != name or (rec["width"], rec["height"]) != PHOTO_SIZE:
            raise ValueError(f"photo {rec['file']}: expected {name} at {PHOTO_SIZE[0]}x{PHOTO_SIZE[1]}")
        if sha256_file(os.path.join(folder, name)) != rec["sha256"]:
            raise ValueError(f"photo {name}: sha256 does not match the index")
        rug["photo"] = True
        files.append(name)
    doc["photos"] = doc["game_build"] if files else None
    return sorted(files)


def dump(doc: dict[str, Any]) -> str:
    head = {k: v for k, v in doc.items() if k != "rugs"}
    lines = [json.dumps(r, separators=(", ", ": ")) for r in doc["rugs"]]
    return json.dumps(head, indent=1)[:-2] + ',\n "rugs": [\n  ' + ",\n  ".join(lines) + "\n ]\n}\n"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--csv", required=True)
    ap.add_argument("--game-build", required=True)
    ap.add_argument("--scanned-at", required=True, help="the day the lab ran the scan, YYYY-MM-DD")
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    ap.add_argument("--photos", help="the lab's leather-photos folder (with leather-photos.json)")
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
    errs = schema.validate("Rugs", doc)
    if errs:
        print("\n".join(errs[:20]))
        return 1
    if photos:
        out = os.path.join(args.static, "leather", "photos", args.game_build)
        os.makedirs(out, exist_ok=True)
        for name in photos:
            shutil.copyfile(os.path.join(args.photos, name), os.path.join(out, name))
    with open(os.path.join(args.data, "leather.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(dump(doc))
    print(f"{len(doc['rugs'])} rugs, {len(photos)} with a photo; left out: {doc['left_out']['basement']} rugs in seeded basements, "
          f"{doc['left_out']['decoration']} loose floor tiles")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
