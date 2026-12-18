"""Changelog tests (TESTING.md): the committed first changelog, and parser/diff.py on small made-up changes.

    python -m unittest discover -s tests/parser
"""
from __future__ import annotations

import copy
import json
import os
import sys
import tempfile
import unittest
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "parser"))

import diff  # noqa: E402
import schema  # noqa: E402
from stages import lab  # noqa: E402

DATA = os.path.join(ROOT, "data")
CORE = json.load(open(os.path.join(DATA, "core.json"), encoding="utf-8"))
META = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf-8"))
FIRST = json.load(open(os.path.join(DATA, "changes", "42.22.2.json"), encoding="utf-8"))
PATCH = json.load(open(os.path.join(DATA, "changes", "42.23.0.json"), encoding="utf-8"))


def dataset(core: dict | None = None, scripts: str | None = None, build: str = "42.22.2", lang: dict | None = None) -> dict:
    meta = copy.deepcopy(META)
    meta["game_build"] = build
    if scripts:
        meta["inputs"]["scripts"] = scripts
    return {"core": copy.deepcopy(CORE) if core is None else core, "meta": meta, "lang": lang or {}}


def by_change(doc: dict) -> dict[tuple[str, str, str], dict]:
    return {(c["kind"], c["id"], c["change"]): c for c in doc["changes"]}


class PatchChangelog(unittest.TestCase):
    """data/changes/42.23.0.json: the 42.22.2 baseline against the Dec 15, 2026 patch. Every entry is a game change."""

    def test_schema_and_steps(self) -> None:
        self.assertEqual(schema.validate("Changes", PATCH), [])
        self.assertEqual(PATCH["baseline"], "v2")
        self.assertEqual(PATCH["from"], {"game_build": "42.22.2", "parsed_at": "2026-11-27"})
        self.assertEqual(PATCH["to"], {"game_build": "42.23.0", "parsed_at": "2026-12-15"})
        self.assertEqual({c["source"] for c in PATCH["changes"]}, {"game"})

    def test_cases(self) -> None:
        ch = by_change(PATCH)
        self.assertIn(("item", "Base.NutritionistMag", "added"), ch)
        self.assertEqual(ch[("trait", "nutritionist", "xp")]["after"], [["Cooking", 1]])
        nails = ch[("recipe", "BarricadePlanks", "inputs")]
        self.assertEqual([i["qty"] for i in nails["before"] if i.get("ids") == ["Base.Nails"]], [1])
        self.assertEqual([i["qty"] for i in nails["after"] if i.get("ids") == ["Base.Nails"]], [2])


class FirstChangelog(unittest.TestCase):
    """data/changes/42.22.2.json: v1's Nov 27, 2026 data against the committed baseline."""

    def test_schema(self) -> None:
        self.assertEqual(schema.validate("Changes", FIRST), [])

    def test_all_parser_corrections_against_v1(self) -> None:
        self.assertEqual(FIRST["baseline"], "v1")
        self.assertEqual(FIRST["from"], {"game_build": "42.22.2", "parsed_at": "2026-11-27"})
        self.assertEqual(FIRST["to"]["game_build"], "42.22.2")
        self.assertEqual({c["source"] for c in FIRST["changes"]}, {"parser"})
        self.assertEqual(FIRST["summary"]["sources"], {"game": 0, "parser": len(FIRST["changes"])})

    def test_counts(self) -> None:
        self.assertEqual(Counter((c["kind"], c["change"]) for c in FIRST["changes"]), {
            ("recipe", "outputs"): 485, ("recipe", "inputs"): 58, ("recipe", "research.fromOutput"): 246,
            ("item", "obtain"): 1121})
        added = Counter(o["kind"] for c in FIRST["changes"] if c["change"] == "outputs" for o in c["after"]
                        if o not in c["before"] and o["kind"] != "item")
        self.assertEqual(added, {"mapped": 227, "build": 201, "unknown": 38})
        self.assertEqual(FIRST["summary"]["translations"], {})

    def test_cases(self) -> None:
        ch = by_change(FIRST)
        leather = ch[("recipe", "DryMediumLeather", "outputs")]
        self.assertEqual(leather["before"], [])
        self.assertEqual(leather["after"], CORE["recipes"]["DryMediumLeather"]["outputs"])
        self.assertEqual(len(leather["verify"]), 5)
        self.assertIn("recipe:DryMediumLeather#mapper:DryLeatherMedium:Base.SheepLeather_Fur_Tan_Wet", leather["verify"])
        self.assertEqual(ch[("recipe", "Advanced_Forge", "outputs")]["verify"], ["recipe:Advanced_Forge#build_object"])
        basil = ch[("recipe", "DryBasil", "inputs")]
        self.assertEqual(basil["before"], [])
        self.assertEqual(basil["after"][0]["qty"], {"min": 1, "max": 20})
        self.assertEqual(ch[("recipe", "RefillLighter", "outputs")]["after"][0]["kind"], "unknown")
        bomb = ch[("item", "Base.PipeBombRemote", "obtain")]
        self.assertEqual(set(bomb["after"]) - set(bomb["before"]), {"C"})

    def test_verify_ids_are_facts_of_core(self) -> None:
        bad = [f for c in FIRST["changes"] for f in c["verify"] if not lab.expected_value(f, CORE, {})[0]]
        self.assertEqual(bad, [])


class Engine(unittest.TestCase):
    def test_no_changes(self) -> None:
        doc = diff.diff(dataset(), dataset())
        self.assertEqual(doc["changes"], [])
        self.assertEqual(doc["baseline"], "v2")
        self.assertEqual(schema.validate("Changes", doc), [])

    def test_game_change_with_verify(self) -> None:
        old = dataset(scripts="sha256:old", build="42.22.1")
        old["core"]["recipes"]["DryBasil"]["autoLearn"]["any"] = [["Cooking", 9]]
        old["core"]["items"]["Base.Basil"]["obtain"] = []
        old["core"]["profs"]["smither"]["cost"] = 99
        old["core"]["crops"]["Barley"]["sow"] = [1]
        doc = diff.diff(old, dataset())
        ch = by_change(doc)
        auto = ch[("recipe", "DryBasil", "autoLearn.any")]
        self.assertEqual(auto["source"], "game")
        self.assertEqual(auto["before"], [["Cooking", 9]])
        self.assertEqual(auto["after"], CORE["recipes"]["DryBasil"]["autoLearn"]["any"])
        self.assertIn("recipe:DryBasil#auto_learn", auto["verify"])
        facts = {"L": "loot", "F": "forage", "S": "fish", "A": "animal"}
        self.assertEqual(ch[("item", "Base.Basil", "obtain")]["verify"],
                         [f"item:Base.Basil#{facts[f]}" for f in CORE["items"]["Base.Basil"]["obtain"] if f in facts])
        self.assertEqual(ch[("prof", "smither", "cost")]["before"], 99)
        self.assertEqual(ch[("crop", "Barley", "sow")]["before"], [1])
        self.assertEqual(len(doc["changes"]), 4)
        self.assertEqual(doc["from"]["game_build"], "42.22.1")
        self.assertEqual(doc["summary"]["recipes"], {"added": 0, "removed": 0, "renamed": 0, "changed": 1})

    def test_same_game_files_means_parser(self) -> None:
        old = dataset()
        old["core"]["recipes"]["DryBasil"]["time"] = 1
        self.assertEqual([c["source"] for c in diff.diff(old, dataset())["changes"]], ["parser"])

    def test_added_and_removed(self) -> None:
        old = dataset(scripts="sha256:old")
        old["core"]["recipes"]["Gone"] = old["core"]["recipes"].pop("DryBasil")
        old["core"]["recipes"]["Gone"]["inputs"] = []
        old["core"]["recipes"]["Gone"]["outputs"] = [{"kind": "unknown", "reason": "no_outputs", "detail": ""}]
        ch = by_change(diff.diff(old, dataset()))
        self.assertEqual(ch[("recipe", "Gone", "removed")]["after"], None)
        self.assertEqual(ch[("recipe", "DryBasil", "added")]["before"], None)
        self.assertEqual(len(ch), 2)

    def test_rename_claimed_only_when_certain(self) -> None:
        old = dataset(scripts="sha256:old")
        old["core"]["recipes"]["OldBasil"] = old["core"]["recipes"].pop("DryBasil")
        old["core"]["recipes"]["OldBasil"]["time"] = 1
        doc = diff.diff(old, dataset())
        ch = by_change(doc)
        self.assertEqual(ch[("recipe", "OldBasil", "renamed")]["after"], "DryBasil")
        self.assertEqual(ch[("recipe", "DryBasil", "time")]["before"], 1)
        self.assertEqual(len(ch), 2)
        self.assertEqual(doc["summary"]["recipes"], {"added": 0, "removed": 0, "renamed": 1, "changed": 1})

    def test_uncertain_rename_is_reported_not_claimed(self) -> None:
        old = dataset(scripts="sha256:old")
        old["core"]["recipes"]["OldBasil"] = old["core"]["recipes"].pop("DryBasil")
        old["core"]["recipes"]["OldBasil"]["inputs"] = []
        ch = by_change(diff.diff(old, dataset()))
        self.assertEqual(set(ch), {("recipe", "OldBasil", "removed"), ("recipe", "DryBasil", "added"),
                                   ("recipe", "OldBasil", "possiblyRenamed")})
        self.assertEqual(ch[("recipe", "OldBasil", "possiblyRenamed")]["after"], "DryBasil")

    def test_translations_are_counted_not_listed(self) -> None:
        old = dataset(lang={"de": {"rn": {"A": "x", "B": "y"}, "name": "Deutsch"}})
        new = dataset(lang={"de": {"rn": {"A": "x", "B": "z", "C": "new"}, "name": "Deutsch"}})
        doc = diff.diff(old, new)
        self.assertEqual(doc["summary"]["translations"], {"de": 1})
        self.assertEqual(doc["changes"], [])

    def test_notes_survive_and_output_is_stable(self) -> None:
        old = dataset()
        old["core"]["recipes"]["DryBasil"]["time"] = 1
        doc = diff.diff(old, dataset())
        with tempfile.TemporaryDirectory() as d:
            path = diff.changes_path(d, "42.22.2")
            diff.write(path, doc)
            first = open(path, "rb").read()
            saved = json.loads(first)
            self.assertEqual(saved, doc)
            saved["notes"] = ["Hand-written context."]
            json.dump(saved, open(path, "w", encoding="utf-8"))
            diff.write(path, doc)
            again = json.load(open(path, encoding="utf-8"))
            self.assertEqual(again["notes"], ["Hand-written context."])
            self.assertEqual(again["changes"], doc["changes"])
            os.remove(path)
            diff.write(path, doc)
            self.assertEqual(open(path, "rb").read(), first)

    def test_v1_guard_rejects_unlisted_difference(self) -> None:
        corrections = diff.load_corrections()
        old = dataset()
        old["core"]["recipes"]["DryBasil"]["skills"] = [["Cooking", 9]]
        old["core"]["recipes"]["DryBasil"]["outputs"] = [{"kind": "item", "id": "Base.Nails", "qty": 1, "flags": []}]
        doc = diff.diff(old, dataset(), v1=True)
        counts, errors = diff.classify_v1(doc, CORE, corrections)
        self.assertEqual(len(errors), 2, errors)  # the skill change, and the lost Nails output
        self.assertEqual(counts, {("recipe.outputs", "added_variable"): 1})


if __name__ == "__main__":
    unittest.main()
