"""Trap map tests (TESTING.md): parser/traps.py on a small made-up scan, and the committed data/traps.json.

    python -m unittest discover -s tests/parser
"""
from __future__ import annotations

import json
import os
import sys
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
        self.assertEqual(doc["traps"], [{"x": 10, "y": 9, "z": -1, "item": "Base.TrapBox"}, {"x": 20, "y": 5, "z": 0, "item": "Base.TrapCage"}])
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


class Committed(unittest.TestCase):
    def test_the_committed_file_is_valid_and_of_this_build(self) -> None:
        doc = json.load(open(os.path.join(DATA, "traps.json"), encoding="utf-8"))
        self.assertEqual(schema.validate("Traps", doc), [])
        # a scan of the map files stays valid until the map changes; never newer than the data
        self.assertLessEqual(schema._build_key(doc["game_build"]), schema._build_key(META["game_build"]))
        self.assertEqual(len(doc["traps"]), 79)
        self.assertEqual(doc["left_out"], {"basement": 8, "decoration": 13})
        self.assertTrue(all(t["item"] in CORE["items"] for t in doc["traps"]))
        self.assertEqual(open(os.path.join(DATA, "traps.json"), encoding="utf-8").read(), traps.dump(doc))


if __name__ == "__main__":
    unittest.main()
