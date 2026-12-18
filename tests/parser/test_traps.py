"""Trap map tests (TESTING.md): parser/traps.py on a small made-up scan, and the committed data/traps.json.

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

import schema  # noqa: E402
import traps  # noqa: E402

DATA = os.path.join(ROOT, "data")
CORE = json.load(open(os.path.join(DATA, "core.json"), encoding="utf-8"))
META = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))


def row(x: int, y: int, z: int, item: str, kind: str = "object", source: str = "map") -> dict[str, str]:
    return {"x": str(x), "y": str(y), "z": str(z), "type": item, "kind": kind, "source": source}


class Build(unittest.TestCase):
    def build(self, rows: list[dict[str, str]]) -> dict:
        return traps.build(rows, "42.22.2", "2026-12-05", "sha256:0", CORE["items"])

    def test_placed_traps_are_listed_in_order_and_once(self) -> None:
        doc = self.build([row(20, 5, 0, "Base.TrapCage"), row(10, 9, -1, "Base.TrapBox"), row(20, 5, 0, "Base.TrapCage")])
        self.assertEqual(doc["traps"], [{"x": 10, "y": 9, "z": -1, "item": "Base.TrapBox", "photo": False},
                                        {"x": 20, "y": 5, "z": 0, "item": "Base.TrapCage", "photo": False}])
        self.assertIsNone(doc["photos"])
        self.assertEqual(schema.validate("Traps", doc), [])

    def test_seeded_basements_and_floor_decoration_are_counted_not_listed(self) -> None:
        doc = self.build([row(1, 1, 0, "Base.TrapCage"), row(2, 2, -1, "Base.TrapCage", source="basement"),
                          row(3, 3, 0, "Base.TrapMouse", kind="floor_decal")])
        self.assertEqual(len(doc["traps"]), 1)
        self.assertEqual(doc["left_out"], {"basement": 1, "decoration": 1})

    def test_an_unknown_item_kind_or_source_is_refused(self) -> None:
        for bad in (row(1, 1, 0, "Base.NoSuchTrap"), row(1, 1, 0, "Base.TrapCage", kind="?"), row(1, 1, 0, "Base.TrapCage", source="?")):
            with self.assertRaises(ValueError):
                self.build([bad])

    def test_output_is_byte_stable(self) -> None:
        rows = [row(20, 5, 0, "Base.TrapCage"), row(10, 9, -1, "Base.TrapBox")]
        self.assertEqual(traps.dump(self.build(rows)), traps.dump(self.build(rows[::-1])))
        self.assertEqual(json.loads(traps.dump(self.build(rows))), self.build(rows))


class Photos(unittest.TestCase):
    """The lab's trap-photos.json against its files and the published traps."""

    def setUp(self) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.doc = traps.build([row(20, 5, 0, "Base.TrapCage"), row(10, 9, -1, "Base.TrapBox")], "42.22.2", "2026-12-05", "sha256:0", CORE["items"])

    def tearDown(self) -> None:
        self.dir.cleanup()

    def index(self, *records: dict, build: str = "42.22.2") -> str:
        with open(os.path.join(self.dir.name, "trap-photos.json"), "w", encoding="utf-8") as f:
            json.dump({"meta": {"game_build": build}, "photos": list(records)}, f)
        return self.dir.name

    def photo(self, x: int, y: int, z: int, item: str, body: bytes = b"jpg", **change: object) -> dict:
        name = f"{x}_{y}_{z}.jpg"
        with open(os.path.join(self.dir.name, name), "wb") as f:
            f.write(body)
        rec = {"x": x, "y": y, "z": z, "item": item, "file": name, "width": 1280, "height": 720,
               "sha256": hashlib.sha256(body).hexdigest(), "taken_at": "", "note": None}
        rec.update(change)
        return rec

    def test_a_matching_photo_marks_its_trap(self) -> None:
        files = traps.read_photos(self.index(self.photo(20, 5, 0, "Base.TrapCage")), self.doc)
        self.assertEqual(files, ["20_5_0.jpg"])
        self.assertEqual([t["photo"] for t in self.doc["traps"]], [False, True])
        self.assertEqual(self.doc["photos"], "42.22.2")
        self.assertEqual(schema.validate("Traps", self.doc), [])

    def test_a_photo_that_does_not_match_is_refused(self) -> None:
        cage = lambda **change: self.photo(20, 5, 0, "Base.TrapCage", **change)  # noqa: E731
        bad = [
            lambda: (self.photo(20, 5, 0, "Base.TrapBox"),),    # another trap's item
            lambda: (self.photo(21, 5, 0, "Base.TrapCage"),),   # no trap on that square
            lambda: (cage(sha256="0" * 64),),                    # file changed
            lambda: (cage(width=640),),                          # wrong size
            lambda: (cage(), cage()),                            # twice
        ]
        for records in bad:
            self.tearDown()
            self.setUp()
            with self.assertRaises(ValueError):
                traps.read_photos(self.index(*records()), self.doc)
        with self.assertRaises(ValueError):
            traps.read_photos(self.index(self.photo(20, 5, 0, "Base.TrapCage"), build="42.23.0"), self.doc)

    def test_a_record_without_a_file_gives_no_photo(self) -> None:
        traps.read_photos(self.index(self.photo(20, 5, 0, "Base.TrapCage", file=None)), self.doc)
        self.assertEqual([t["photo"] for t in self.doc["traps"]], [False, False])
        self.assertIsNone(self.doc["photos"])


class Committed(unittest.TestCase):
    def test_the_committed_file_is_valid_and_of_this_build(self) -> None:
        doc = json.load(open(os.path.join(DATA, "traps.json"), encoding="utf-8"))
        self.assertEqual(schema.validate("Traps", doc), [])
        # a scan of the map files stays valid until the map changes; never newer than the data
        self.assertLessEqual(schema._build_key(doc["game_build"]), schema._build_key(META["game_build"]))
        self.assertEqual(len(doc["traps"]), 79)
        # basement rows come from one lab save, so their count is that save's (DATA.md, Map export)
        self.assertEqual(doc["left_out"]["decoration"], 13)
        # every published trap was photographed for its build (the lab's trap-photos.json)
        self.assertEqual(doc["photos"], doc["game_build"])
        self.assertTrue(all(t["photo"] for t in doc["traps"]))
        self.assertTrue(all(t["item"] in CORE["items"] for t in doc["traps"]))
        self.assertEqual(open(os.path.join(DATA, "traps.json"), encoding="utf-8").read(), traps.dump(doc))


if __name__ == "__main__":
    unittest.main()
