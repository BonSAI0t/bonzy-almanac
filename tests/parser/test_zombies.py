"""Zombie population map tests (TESTING.md): parser/zombies.py on small made-up reads, and the committed
data/zombies.json.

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
import zombies  # noqa: E402

DATA = os.path.join(ROOT, "data")
META = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))


def rows(*cells: tuple[int, int, int]) -> list[dict[str, str]]:
    return [{"cell_x": str(x), "cell_y": str(y), "target": str(n), "effective": ""} for x, y, n in cells]


class Build(unittest.TestCase):
    def build(self, tgsrr: list[dict[str, str]], default: list[dict[str, str]]) -> dict:
        return zombies.build({"tgsrr": (tgsrr, "sha256:1"), "default": (default, "sha256:2")}, "42.23.0", "2026-12-22")

    def test_cells_above_zero_in_order_with_totals(self) -> None:
        doc = self.build(rows((2, 1, 50), (0, 3, 0), (0, 2, 7)), rows((2, 1, 2), (0, 3, 0), (0, 2, 0)))
        self.assertEqual(doc["worlds"]["tgsrr"], {"scan": "sha256:1", "read": 3, "total": 57, "cells": [{"x": 0, "y": 2, "n": 7}, {"x": 2, "y": 1, "n": 50}]})
        self.assertEqual(doc["worlds"]["default"]["cells"], [{"x": 2, "y": 1, "n": 2}])
        self.assertEqual(doc["cell"], 256)
        self.assertEqual(schema.validate("Zombies", doc), [])

    def test_a_read_that_does_not_add_up_is_refused(self) -> None:
        good = rows((0, 0, 1))
        for bad in [rows((0, 0, 1), (0, 0, 2)), rows((0, 0, -1)), [{"cell_x": "a", "cell_y": "0", "target": "1", "effective": ""}]]:
            with self.assertRaises(ValueError):
                self.build(bad, good)
        with self.assertRaises(ValueError):
            self.build(good, rows((0, 0, 1), (0, 1, 1)))

    def test_output_is_byte_stable(self) -> None:
        a = rows((2, 1, 50), (0, 2, 7))
        doc = self.build(a, a)
        self.assertEqual(zombies.dump(doc), zombies.dump(self.build(a[::-1], a[::-1])))
        self.assertEqual(json.loads(zombies.dump(doc)), doc)


class Committed(unittest.TestCase):
    def test_the_committed_file_is_valid_and_of_this_build(self) -> None:
        doc = json.load(open(os.path.join(DATA, "zombies.json"), encoding="utf-8"))
        self.assertEqual(schema.validate("Zombies", doc), [])
        self.assertLessEqual(schema._build_key(doc["game_build"]), schema._build_key(META["game_build"]))
        # the lab's reads delivered Dec 22, 2026 (exports zpop/, notes_targets.md)
        t, d = doc["worlds"]["tgsrr"], doc["worlds"]["default"]
        self.assertEqual((t["read"], len(t["cells"]), t["total"]), (4065, 870, 2479456))
        self.assertEqual((d["read"], len(d["cells"]), d["total"]), (4065, 859, 53878))
        for w in (t, d):
            self.assertEqual(w["total"], sum(c["n"] for c in w["cells"]))
            self.assertTrue(all(c["n"] > 0 for c in w["cells"]))
        self.assertEqual(open(os.path.join(DATA, "zombies.json"), encoding="utf-8").read(), zombies.dump(doc))


if __name__ == "__main__":
    unittest.main()
