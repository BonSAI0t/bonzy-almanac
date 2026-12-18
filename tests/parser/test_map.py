"""Map stage tests (TESTING.md): parser/map.py on small made-up map data, and the committed data/map.json.

    python -m unittest discover -s tests/parser
"""
from __future__ import annotations

import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "parser"))

import map as mapstage  # noqa: E402
import schema  # noqa: E402

DATA = os.path.join(ROOT, "data")
META = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))


def raw(labels: list[dict] | None = None, have: dict | None = None) -> dict:
    return {"labels": labels if labels is not None else [{"name": "MULDRAUGH", "kind": "town", "x": 10754, "y": 9926}],
            "authored": {"x2": 15872, "y2": 15872},
            "pyramid": {"tile": 256, "have": have if have is not None else {"0": [3002, 1000, 3002], "4": [0]}}}


class Build(unittest.TestCase):
    def test_labels_and_tiles_are_read_sorted_and_once(self) -> None:
        doc = mapstage.build(raw(), "42.22.2")
        self.assertEqual(doc["labels"], [{"name": "MULDRAUGH", "kind": "town", "x": 10754, "y": 9926}])
        self.assertEqual(doc["tiles"], {"0": [[1, 0], [3, 2]], "4": [[0, 0]]})
        self.assertEqual(doc["extent"], {"x": 15872, "y": 15872})
        self.assertEqual(schema.validate("MapData", doc), [])

    def test_water_kinds_are_one_kind(self) -> None:
        doc = mapstage.build(raw([{"name": "OHIO RIVER", "kind": "water-nofade", "x": 1, "y": 2},
                                  {"name": "Otter Pond", "kind": "water", "x": 3, "y": 4}]), "42.22.2")
        self.assertEqual({label["kind"] for label in doc["labels"]}, {"water"})

    def test_an_unknown_label_kind_is_refused(self) -> None:
        with self.assertRaises(ValueError):
            mapstage.build(raw([{"name": "?", "kind": "volcano", "x": 1, "y": 2}]), "42.22.2")

    def test_output_is_byte_stable(self) -> None:
        a = mapstage.dump(mapstage.build(raw(), "42.22.2"))
        b = mapstage.dump(mapstage.build(raw(have={"4": [0], "0": [3002, 1000]}), "42.22.2"))
        self.assertEqual(a, b)
        self.assertEqual(json.loads(a), mapstage.build(raw(), "42.22.2"))


class Committed(unittest.TestCase):
    def test_the_committed_file_is_valid_and_of_this_build(self) -> None:
        text = open(os.path.join(DATA, "map.json"), encoding="utf-8").read()
        doc = json.loads(text)
        self.assertEqual(schema.validate("MapData", doc), [])
        # a scan of the map files stays valid until the map changes; never newer than the data
        self.assertLessEqual(schema._build_key(doc["game_build"]), schema._build_key(META["game_build"]))
        self.assertEqual(len([label for label in doc["labels"] if label["kind"] == "town"]), 12)
        self.assertEqual(text, mapstage.dump(doc))


if __name__ == "__main__":
    unittest.main()
