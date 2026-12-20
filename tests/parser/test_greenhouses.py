"""Greenhouse map tests (TESTING.md): parser/greenhouses.py on a small made-up scan, and the committed data/greenhouses.json.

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

import greenhouses  # noqa: E402
import schema  # noqa: E402

DATA = os.path.join(ROOT, "data")
META = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))


def room(x1: int, y1: int, x2: int, y2: int, z: int = 0, name: str = "greenhouse", source: str = "map", **change: str) -> dict[str, str]:
    """The scan's row for one room: its bounds, its floor squares (all of them) and its middle."""
    row = {"room": name, "z": str(z), "x1": str(x1), "y1": str(y1), "x2": str(x2), "y2": str(y2),
           "squares": str((x2 - x1 + 1) * (y2 - y1 + 1)), "cx": str((x1 + x2) // 2), "cy": str((y1 + y2) // 2), "source": source}
    row.update(change)
    return row


class Build(unittest.TestCase):
    def build(self, rows: list[dict[str, str]]) -> dict:
        return greenhouses.build(rows, "42.23.0", "2026-12-20", "sha256:0")

    def test_one_entry_per_room_at_its_middle_in_order(self) -> None:
        doc = self.build([room(20, 5, 23, 8), room(10, 9, 11, 10, name="GreenHouse")])
        self.assertEqual(doc["greenhouses"], [
            {"x": 10, "y": 9, "z": 0, "x1": 10, "y1": 9, "x2": 11, "y2": 10, "squares": 4, "photo": False},
            {"x": 21, "y": 6, "z": 0, "x1": 20, "y1": 5, "x2": 23, "y2": 8, "squares": 16, "photo": False}])
        self.assertEqual(doc["left_out"], {"basement": 0})
        self.assertEqual(schema.validate("Greenhouses", doc), [])

    def test_basement_rooms_are_counted_not_published(self) -> None:
        doc = self.build([room(1, 1, 3, 3), room(5, 5, 6, 6, z=-1, source="basement")])
        self.assertEqual(len(doc["greenhouses"]), 1)
        self.assertEqual(doc["left_out"], {"basement": 1})

    def test_a_room_that_does_not_add_up_is_refused(self) -> None:
        for row in [room(1, 1, 3, 3, name="kitchen"), room(1, 1, 3, 3, source="?"), room(1, 1, 3, 3, cx="9"),
                    room(1, 1, 3, 3, squares="10"), room(1, 1, 3, 3, squares="0")]:
            with self.assertRaises(ValueError):
                self.build([row])
        with self.assertRaises(ValueError):
            self.build([room(1, 1, 3, 3), room(0, 0, 4, 4)])   # two rooms with the same middle

    def test_output_is_byte_stable(self) -> None:
        rows = [room(20, 5, 23, 8), room(10, 9, 11, 10)]
        self.assertEqual(greenhouses.dump(self.build(rows)), greenhouses.dump(self.build(rows[::-1])))
        self.assertEqual(json.loads(greenhouses.dump(self.build(rows))), self.build(rows))


class Photos(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.doc = greenhouses.build([room(20, 5, 23, 8), room(10, 9, 11, 10)], "42.23.0", "2026-12-20", "sha256:0")

    def tearDown(self) -> None:
        self.dir.cleanup()

    def index(self, *records: dict) -> str:
        with open(os.path.join(self.dir.name, "greenhouse-photos.json"), "w", encoding="utf-8") as f:
            json.dump({"meta": {"game_build": "42.23.0"}, "photos": list(records)}, f)
        return self.dir.name

    def photo(self, x: int, y: int, z: int = 0, **change: object) -> dict:
        name = f"{x}_{y}_{z}.jpg"
        with open(os.path.join(self.dir.name, name), "wb") as f:
            f.write(b"jpg")
        rec = {"x": x, "y": y, "z": z, "file": name, "width": 1280, "height": 720, "sha256": hashlib.sha256(b"jpg").hexdigest()}
        rec.update(change)
        return rec

    def test_photos_mark_their_rooms(self) -> None:
        files = greenhouses.read_photos(self.index(self.photo(21, 6)), self.doc)
        self.assertEqual(files, ["21_6_0.jpg"])
        self.assertEqual([g["photo"] for g in self.doc["greenhouses"]], [False, True])
        self.assertEqual(self.doc["photos"], "42.23.0")

    def test_a_photo_that_does_not_match_is_refused(self) -> None:
        for records in [(self.photo(22, 6),), (self.photo(21, 6, sha256="0" * 64),), (self.photo(21, 6, width=640),),
                        (self.photo(21, 6), self.photo(21, 6))]:
            with self.assertRaises(ValueError):
                greenhouses.read_photos(self.index(*records), self.doc)


class Committed(unittest.TestCase):
    def test_the_committed_file_is_valid_and_of_this_build(self) -> None:
        doc = json.load(open(os.path.join(DATA, "greenhouses.json"), encoding="utf-8"))
        self.assertEqual(schema.validate("Greenhouses", doc), [])
        self.assertLessEqual(schema._build_key(doc["game_build"]), schema._build_key(META["game_build"]))
        # the lab's scan of Dec 20, 2026: 26 rooms named "greenhouse", all on the ground floor, 803 squares, all photographed
        self.assertEqual(len(doc["greenhouses"]), 26)
        self.assertEqual(sum(g["squares"] for g in doc["greenhouses"]), 803)
        self.assertEqual(doc["left_out"], {"basement": 0})
        self.assertEqual(doc["photos"], doc["game_build"])
        self.assertTrue(all(g["photo"] and g["z"] == 0 for g in doc["greenhouses"]))
        self.assertEqual(open(os.path.join(DATA, "greenhouses.json"), encoding="utf-8").read(), greenhouses.dump(doc))


if __name__ == "__main__":
    unittest.main()
