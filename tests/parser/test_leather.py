"""Leather map tests (TESTING.md): parser/leather.py on a small made-up scan, and the committed data/leather.json.

    python -m unittest discover -s tests/parser
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "parser"))

import leather  # noqa: E402
import schema  # noqa: E402

DATA = os.path.join(ROOT, "data")
CORE = json.load(open(os.path.join(DATA, "core.json"), encoding="utf-8"))
META = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))
DEER, SHEEP = "Base.DeerLeather_Fur_Tan", "Base.SheepLeather_Fur_Tan"


def rug(x: int, y: int, z: int, item: str, side: int = 1, source: str = "map") -> list[dict[str, str]]:
    """The scan's rows for one whole rug: one per tile, each naming the anchor (its north corner)."""
    anchor = f"{x}_{y}_{z}"
    return [{"x": str(x + dx), "y": str(y + dy), "z": str(z), "type": item, "kind": "object", "source": source,
             "anchor": anchor, "tiles": str(side * side)} for dx in range(side) for dy in range(side)]


def loose(x: int, y: int) -> dict[str, str]:
    return {"x": str(x), "y": str(y), "z": "0", "type": "", "kind": "floor_decal", "source": "map", "anchor": "", "tiles": ""}


class Build(unittest.TestCase):
    def build(self, rows: list[dict[str, str]]) -> dict:
        return leather.build(rows, "42.23.0", "2026-12-20", "sha256:0", CORE["items"])

    def test_one_entry_per_rug_at_its_anchor_in_order(self) -> None:
        doc = self.build(rug(20, 5, 0, DEER, 3) + rug(10, 9, 1, SHEEP, 2) + rug(30, 1, 0, DEER))
        self.assertEqual(doc["rugs"], [{"x": 10, "y": 9, "z": 1, "item": SHEEP, "tiles": 4, "photo": False},
                                       {"x": 20, "y": 5, "z": 0, "item": DEER, "tiles": 9, "photo": False},
                                       {"x": 30, "y": 1, "z": 0, "item": DEER, "tiles": 1, "photo": False}])
        self.assertEqual(schema.validate("Rugs", doc), [])

    def test_basement_rugs_are_counted_by_rug_and_loose_pieces_by_tile(self) -> None:
        doc = self.build(rug(1, 1, 0, DEER) + rug(5, 5, -1, SHEEP, 2, source="basement") + [loose(9, 9), loose(10, 9)])
        self.assertEqual(len(doc["rugs"]), 1)
        self.assertEqual(doc["left_out"], {"basement": 1, "decoration": 2})

    def test_a_rug_that_does_not_add_up_is_refused(self) -> None:
        mixed = rug(1, 1, 0, DEER, 2)
        mixed[1]["type"] = SHEEP
        bad = [
            rug(1, 1, 0, DEER, 2)[:3],                       # a tile missing
            mixed,                                           # tiles of different items
            [r | {"anchor": "1_1_0"} for r in rug(2, 2, 0, DEER)],   # no row for the anchor
            rug(1, 1, 0, "Base.NoSuchLeather"),
            [rug(1, 1, 0, DEER)[0] | {"kind": "?"}],
        ]
        for rows in bad:
            with self.assertRaises(ValueError):
                self.build(rows)

    def test_output_is_byte_stable(self) -> None:
        rows = rug(20, 5, 0, DEER, 3) + rug(10, 9, 1, SHEEP, 2)
        self.assertEqual(leather.dump(self.build(rows)), leather.dump(self.build(rows[::-1])))
        self.assertEqual(json.loads(leather.dump(self.build(rows))), self.build(rows))


class Photos(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.doc = leather.build(rug(20, 5, 0, DEER, 2) + rug(1986, 8598, 1, SHEEP, 2), "42.23.0", "2026-12-20", "sha256:0", CORE["items"])

    def tearDown(self) -> None:
        self.dir.cleanup()

    def index(self, *records: dict) -> str:
        with open(os.path.join(self.dir.name, "leather-photos.json"), "w", encoding="utf-8") as f:
            json.dump({"meta": {"game_build": "42.23.0"}, "photos": list(records)}, f)
        return self.dir.name

    def photo(self, x: int, y: int, z: int, item: str, **change: object) -> dict:
        name = f"{x}_{y}_{z}.jpg"
        with open(os.path.join(self.dir.name, name), "wb") as f:
            f.write(b"jpg")
        rec = {"x": x, "y": y, "z": z, "item": item, "file": name, "width": 1280, "height": 720, "sha256": hashlib.sha256(b"jpg").hexdigest()}
        rec.update(change)
        return rec

    def test_photos_mark_their_rugs_except_the_hidden_one(self) -> None:
        files = leather.read_photos(self.index(self.photo(20, 5, 0, DEER), self.photo(1986, 8598, 1, SHEEP)), self.doc)
        self.assertEqual(files, ["20_5_0.jpg"])
        self.assertEqual([r["photo"] for r in self.doc["rugs"]], [True, False])
        self.assertEqual(self.doc["photos"], "42.23.0")

    def test_a_photo_that_does_not_match_is_refused(self) -> None:
        for records in [(self.photo(20, 5, 0, SHEEP),), (self.photo(21, 5, 0, DEER),), (self.photo(20, 5, 0, DEER, sha256="0" * 64),),
                        (self.photo(20, 5, 0, DEER, width=640),), (self.photo(20, 5, 0, DEER), self.photo(20, 5, 0, DEER))]:
            with self.assertRaises(ValueError):
                leather.read_photos(self.index(*records), self.doc)


class Committed(unittest.TestCase):
    def test_the_committed_file_is_valid_and_of_this_build(self) -> None:
        doc = json.load(open(os.path.join(DATA, "leather.json"), encoding="utf-8"))
        self.assertEqual(schema.validate("Rugs", doc), [])
        self.assertLessEqual(schema._build_key(doc["game_build"]), schema._build_key(META["game_build"]))
        # the lab's scan of Dec 20, 2026: 12 rugs of 1 square, 74 of 4, 47 of 9; 3 in its save's basements
        self.assertEqual(sorted(r["tiles"] for r in doc["rugs"]), [1] * 12 + [4] * 74 + [9] * 47)
        self.assertEqual(doc["left_out"], {"basement": 3, "decoration": 96})
        self.assertEqual(doc["photos"], doc["game_build"])
        self.assertEqual([f"{r['x']}_{r['y']}_{r['z']}" for r in doc["rugs"] if not r["photo"]], list(leather.HIDDEN_PHOTOS))
        self.assertTrue(all(r["item"] in CORE["items"] for r in doc["rugs"]))
        self.assertEqual(open(os.path.join(DATA, "leather.json"), encoding="utf-8").read(), leather.dump(doc))


if __name__ == "__main__":
    unittest.main()
