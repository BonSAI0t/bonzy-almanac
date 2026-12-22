"""Power map tests (TESTING.md): parser/power.py on a small made-up scan, and the committed data/power.json.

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

import power  # noqa: E402
import schema  # noqa: E402

DATA = os.path.join(ROOT, "data")
CORE = json.load(open(os.path.join(DATA, "core.json"), encoding="utf-8"))
META = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))


def row(x: int, y: int, kind: str, type_: str, has_tank: str = "", sprite: str = "", z: int = 0, source: str = "map") -> dict[str, str]:
    return {"x": str(x), "y": str(y), "z": str(z), "kind": kind, "type": type_, "has_tank": has_tank, "sprite": sprite or type_, "source": source}


def gen(x: int, y: int, item: str = "Base.Generator", **kw: object) -> dict[str, str]:
    return row(x, y, "generator", item, sprite="appliances_misc_01_0", **kw)  # type: ignore[arg-type]


def tank(x: int, y: int) -> dict[str, str]:
    return row(x, y, "propane_tank", "Base.PropaneTank", sprite="industry_03_105")


def bbq(x: int, y: int, n: int = 36) -> dict[str, str]:
    sprite = f"appliances_cooking_01_{n}"
    return row(x, y, "propane_bbq", sprite, "1" if n < 40 else "0", sprite)


class Build(unittest.TestCase):
    def build(self, rows: list[dict[str, str]]) -> dict:
        return power.build(rows, "42.23.0", "2026-12-21", "sha256:0", CORE["items"])

    def test_one_entry_per_object_in_order(self) -> None:
        doc = self.build([bbq(30, 1, 44), gen(20, 5, "Base.Generator_Old"), tank(10, 9), bbq(30, 0)])
        self.assertEqual(doc["things"], [
            {"x": 10, "y": 9, "z": 0, "kind": "propane_tank", "item": "Base.PropaneTank", "tank": None, "photo": False},
            {"x": 20, "y": 5, "z": 0, "kind": "generator", "item": "Base.Generator_Old", "tank": None, "photo": False},
            {"x": 30, "y": 0, "z": 0, "kind": "propane_bbq", "item": None, "tank": True, "photo": False},
            {"x": 30, "y": 1, "z": 0, "kind": "propane_bbq", "item": None, "tank": False, "photo": False}])
        self.assertEqual(schema.validate("Power", doc), [])

    def test_basement_objects_are_counted_not_published(self) -> None:
        doc = self.build([gen(1, 1), gen(5, 5, z=-1, source="basement")])
        self.assertEqual(len(doc["things"]), 1)
        self.assertEqual(doc["left_out"], {"basement": 1})

    def test_an_object_that_does_not_add_up_is_refused(self) -> None:
        wrong_tank = bbq(1, 1)
        wrong_tank["has_tank"] = "0"
        for rows in [[gen(1, 1, "Base.Lantern")], [row(1, 1, "propane_tank", "Base.Generator")], [row(1, 1, "propane_bbq", "x", "1", "appliances_cooking_01_40")],
                     [wrong_tank], [row(1, 1, "stove", "x")], [gen(1, 1, source="?")], [gen(1, 1), tank(1, 1)]]:
            with self.assertRaises(ValueError):
                self.build(rows)

    def test_output_is_byte_stable(self) -> None:
        rows = [bbq(30, 1, 44), gen(20, 5), tank(10, 9)]
        self.assertEqual(power.dump(self.build(rows)), power.dump(self.build(rows[::-1])))
        self.assertEqual(json.loads(power.dump(self.build(rows))), self.build(rows))


class Photos(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.doc = power.build([gen(20, 5), bbq(2267, 14197)], "42.23.0", "2026-12-21", "sha256:0", CORE["items"])

    def tearDown(self) -> None:
        self.dir.cleanup()

    def index(self, *records: dict) -> str:
        with open(os.path.join(self.dir.name, "power-photos.json"), "w", encoding="utf-8") as f:
            json.dump({"meta": {"game_build": "42.23.0"}, "photos": list(records)}, f)
        return self.dir.name

    def photo(self, x: int, y: int, kind: str, **change: object) -> dict:
        name = f"{x}_{y}_0.jpg"
        with open(os.path.join(self.dir.name, name), "wb") as f:
            f.write(b"jpg")
        rec = {"x": x, "y": y, "z": 0, "kind": kind, "file": name, "width": 1280, "height": 720, "sha256": hashlib.sha256(b"jpg").hexdigest()}
        rec.update(change)
        return rec

    def test_photos_mark_their_objects_except_the_hidden_one(self) -> None:
        files = power.read_photos(self.index(self.photo(20, 5, "generator"), self.photo(2267, 14197, "propane_bbq")), self.doc)
        self.assertEqual(files, ["20_5_0.jpg"])
        self.assertEqual([t["photo"] for t in self.doc["things"]], [True, False])
        self.assertEqual(self.doc["photos"], "42.23.0")

    def test_a_photo_that_does_not_match_is_refused(self) -> None:
        for records in [(self.photo(20, 5, "propane_bbq"),), (self.photo(21, 5, "generator"),), (self.photo(20, 5, "generator", sha256="0" * 64),),
                        (self.photo(20, 5, "generator", width=640),), (self.photo(20, 5, "generator"), self.photo(20, 5, "generator"))]:
            with self.assertRaises(ValueError):
                power.read_photos(self.index(*records), self.doc)


class Committed(unittest.TestCase):
    def test_the_committed_file_is_valid_and_of_this_build(self) -> None:
        doc = json.load(open(os.path.join(DATA, "power.json"), encoding="utf-8"))
        self.assertEqual(schema.validate("Power", doc), [])
        self.assertLessEqual(schema._build_key(doc["game_build"]), schema._build_key(META["game_build"]))
        # the lab's scan of Dec 21, 2026: 74 generators, 100 standing tanks, 576 barbecues (511 with a tank)
        kinds = [t["kind"] for t in doc["things"]]
        self.assertEqual((kinds.count("generator"), kinds.count("propane_tank"), kinds.count("propane_bbq")), (74, 100, 576))
        self.assertEqual(sum(t["tank"] is True for t in doc["things"]), 511)
        self.assertEqual(doc["left_out"], {"basement": 0})
        self.assertEqual(doc["photos"], doc["game_build"])
        self.assertEqual([f"{t['x']}_{t['y']}_{t['z']}" for t in doc["things"] if not t["photo"]], list(power.HIDDEN_PHOTOS))
        self.assertTrue(all(t["item"] is None or t["item"] in CORE["items"] for t in doc["things"]))
        self.assertEqual(open(os.path.join(DATA, "power.json"), encoding="utf-8").read(), power.dump(doc))


if __name__ == "__main__":
    unittest.main()
