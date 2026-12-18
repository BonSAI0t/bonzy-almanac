"""lab/expected/<build>.json (tools/lab-expected.py) stays in step with data/core.json (TESTING.md).

    python -m unittest discover -s tests/parser
"""
from __future__ import annotations

import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "parser"))
sys.path.insert(0, os.path.join(ROOT, "parser", "stages"))

from lab import expected_value  # noqa: E402

CORE = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))
META = json.load(open(os.path.join(ROOT, "data", "meta.json"), encoding="utf-8"))
PATH = os.path.join(ROOT, "lab", "expected", f"{META['game_build']}.json")


class Expected(unittest.TestCase):
    def test_every_listed_value_is_what_ingest_expects_from_the_committed_data(self) -> None:
        doc = json.load(open(PATH, encoding="utf-8"))
        self.assertEqual(doc["game_build"], META["game_build"])
        self.assertEqual(doc["inputs"], META["inputs"])
        research = doc["datasets"]["research_rule"]
        duplicates = {f.split(":", 1)[1].split("#")[0]: v for f, v in research.items() if f.endswith("#definition")}
        self.assertEqual(len(duplicates), 13)
        for dataset in doc["datasets"].values():
            for fact, value in dataset.items():
                self.assertEqual(expected_value(fact, CORE, duplicates), (True, value), fact)

    def test_every_learnable_recipe_and_every_mapped_pair_is_listed(self) -> None:
        doc = json.load(open(PATH, encoding="utf-8"))["datasets"]
        learn = [rid for rid, r in CORE["recipes"].items() if r["learn"]]
        for rid in learn:
            self.assertIn(f"recipe:{rid}#research_level", doc["research_rule"])
        pairs = {f"recipe:{rid}#mapper:{o['mapper']}:{p['input']}" for rid, r in CORE["recipes"].items()
                 for o in r["outputs"] if o["kind"] == "mapped" for p in o["pairs"]}
        self.assertEqual({f for f in doc["mapper_outputs"] if "#mapper:" in f}, pairs)


if __name__ == "__main__":
    unittest.main()
