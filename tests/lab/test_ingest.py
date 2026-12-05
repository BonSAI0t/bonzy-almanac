"""Verification tests (TESTING.md): one test per ingest rule in SCHEMA.md (Ingest).

    python -m unittest discover -s tests/lab
"""
from __future__ import annotations

import copy
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "parser"))

import rules  # noqa: E402
from common import Report, sha256_file  # noqa: E402
from stages import lab  # noqa: E402

CORE = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))
META = {"schema": 1, "game_build": "42.22.2", "parsed_at": "2026-11-27",
        "inputs": {"scripts": "sha256:s", "translate": "sha256:t", "lua": "sha256:l"}}
DUPS = {"Base.Mov_Microwave": "items/moveable.txt:3629"}


def record(fact, expected, status="verified", observed=None, op="craft", control=False, roll=None,
           run_date="2026-12-10"):
    return {"fact": fact, "control": control, "status": status, "dataset": "mapper_outputs", "op": op,
            "op_version": "1.0", "bridge_version": "b1", "expected": expected,
            "observed": expected if observed is None and roll is None else observed, "roll": roll,
            "run_date": run_date, "evidence_sha256": "e", "note": None}


class Ingest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        d = self.tmp.name
        self.sandbox = os.path.join(d, "sandbox-profile.json")
        with open(self.sandbox, "w") as f:
            f.write('{"options": {}}')
        self.sandbox_hash = "sha256:" + sha256_file(self.sandbox)
        self.lab = os.path.join(d, "lab")
        os.makedirs(os.path.join(self.lab, "42.22.2"))
        self.verify = os.path.join(d, "verify", "42.22.2.json")
        self.meta = {"schema": 1, "dataset": "mapper_outputs", "game_build": "42.22.2", "run_date": "2026-12-10",
                     "bridge_version": "b1", "inputs": dict(META["inputs"]), "sandbox_profile": self.sandbox_hash,
                     "save": "throwaway-1", "seed": 1}

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_ingest(self, records, meta=None, name="mapper_outputs.json", core_meta=META) -> Report:
        with open(os.path.join(self.lab, "42.22.2", name), "w") as f:
            json.dump({"meta": meta or self.meta, "records": records}, f)
        rep = Report()
        lab.ingest(self.lab, CORE, core_meta, self.sandbox, DUPS, self.verify, rep)
        return rep

    def facts(self) -> dict:
        if not os.path.exists(self.verify):
            return {}
        return json.load(open(self.verify))["facts"]

    GOOD = "recipe:DryMediumLeather#mapper:DryLeatherMedium:Base.SheepLeather_Fur_Tan_Wet"

    def test_accepts_good_record(self) -> None:
        rep = self.run_ingest([record(self.GOOD, "Base.SheepLeather_Fur_Tan")])
        self.assertIn(self.GOOD, self.facts())
        self.assertNotIn("lab_rejected_records", rep.sections)

    def test_rule1_schema(self) -> None:
        bad = record(self.GOOD, "Base.SheepLeather_Fur_Tan")
        bad["extra"] = 1
        rep = self.run_ingest([bad])
        self.assertEqual(rep.sections["lab_rejected_files"][0]["reason"], "schema")

    def test_rule2_game_build(self) -> None:
        rep = self.run_ingest([record(self.GOOD, "Base.SheepLeather_Fur_Tan")], meta={**self.meta, "game_build": "42.23.0"})
        self.assertIn("game_build", rep.sections["lab_rejected_files"][0]["reason"])

    def test_rule3_scripts_or_lua_reject_and_name_input(self) -> None:
        for key in ("scripts", "lua"):
            m = copy.deepcopy(self.meta)
            m["inputs"][key] = "sha256:other"
            rep = self.run_ingest([record(self.GOOD, "Base.SheepLeather_Fur_Tan")], meta=m)
            rej = rep.sections["lab_rejected_files"][0]
            self.assertEqual(rej["inputs"], [key])
            self.assertIn("fix", rej)

    def test_rule3_translate_only_warns(self) -> None:
        m = copy.deepcopy(self.meta)
        m["inputs"]["translate"] = "sha256:other"
        rep = self.run_ingest([record(self.GOOD, "Base.SheepLeather_Fur_Tan")], meta=m)
        self.assertIn("lab_warnings", rep.sections)
        self.assertIn(self.GOOD, self.facts())

    def test_rule4_sandbox_profile(self) -> None:
        rep = self.run_ingest([record(self.GOOD, "Base.SheepLeather_Fur_Tan")], meta={**self.meta, "sandbox_profile": "sha256:x"})
        self.assertIn("sandbox", rep.sections["lab_rejected_files"][0]["reason"])

    def test_rule5_bad_fact_ids(self) -> None:
        rep = self.run_ingest([
            record("nonsense", 1),
            record("recipe:DryMediumLeather#colour", 1),
            record("recipe:NoSuchRecipe#outputs", []),
        ])
        self.assertEqual(len(rep.sections["lab_rejected_records"]), 3)

    def test_rule6_stale_expectation(self) -> None:
        rep = self.run_ingest([record(self.GOOD, "Base.SomethingElse")])
        self.assertEqual(rep.sections["lab_rejected_records"][0]["reason"], "stale expectation")

    def test_rule7_roll_shape(self) -> None:
        rep = self.run_ingest([
            record("item:Base.Nails#loot", True, op="lootRoll"),  # rolled op without roll
            record(self.GOOD, "Base.SheepLeather_Fur_Tan", roll={"counts": {}, "n": 1, "seed": 1, "tolerance": "x"}),
        ])
        self.assertEqual(len(rep.sections["lab_rejected_records"]), 2)

    def test_rolled_record_accepted(self) -> None:
        roll = {"counts": {"Base.Nails": 12}, "n": 1000, "seed": 7, "tolerance": "present at least once"}
        self.run_ingest([record("item:Base.Nails#loot", True, op="lootRoll", roll=roll)])
        self.assertEqual(self.facts()["item:Base.Nails#loot"]["roll"]["n"], 1000)

    def test_rule8_control_failure_drops_recipe(self) -> None:
        other = "recipe:DryMediumLeather#mapper:DryLeatherMedium:Base.Leather_Crude_Medium_Tan_Wet"
        rep = self.run_ingest([
            record(self.GOOD, "Base.SheepLeather_Fur_Tan"),
            record(other, "Base.Leather_Crude_Medium_Tan"),
            record(self.GOOD, "Base.Nails", status="verified", control=True),  # wrong expectation came back verified
        ])
        self.assertEqual(self.facts(), {})
        self.assertEqual(len(rep.sections["lab_control_failed"][0]["dropped"]), 2)

    def test_control_contradicted_keeps_recipe(self) -> None:
        self.run_ingest([
            record(self.GOOD, "Base.SheepLeather_Fur_Tan"),
            record(self.GOOD, "Base.Nails", status="contradicted", observed="Base.SheepLeather_Fur_Tan", control=True),
        ])
        self.assertIn(self.GOOD, self.facts())
        self.assertEqual(len(self.facts()), 1)  # controls never written

    def test_stale_verify_file_dropped(self) -> None:
        self.run_ingest([record(self.GOOD, "Base.SheepLeather_Fur_Tan")])
        self.assertTrue(self.facts())
        changed = copy.deepcopy(META)
        changed["inputs"]["lua"] = "sha256:new"
        rep = Report()
        lab.check_stale(self.verify, changed, rep)
        self.assertEqual(self.facts(), {})
        self.assertEqual(rep.sections["verify_dropped_stale"][0]["inputs_changed"], ["lua"])

    def test_translate_change_keeps_verify_file(self) -> None:
        self.run_ingest([record(self.GOOD, "Base.SheepLeather_Fur_Tan")])
        changed = copy.deepcopy(META)
        changed["inputs"]["translate"] = "sha256:new"
        lab.check_stale(self.verify, changed, Report())
        self.assertTrue(self.facts())

    def test_definition_fact(self) -> None:
        self.run_ingest([record("item:Base.Mov_Microwave#definition", "items/moveable.txt:3629", op="inspect")])
        self.assertIn("item:Base.Mov_Microwave#definition", self.facts())


class Rules(unittest.TestCase):
    def test_research_level_from_craft_skill(self) -> None:
        r = CORE["recipes"]["Assemble_Articulated_Shin_Armor"]  # SkillRequired Blacksmith:8;Tailoring:4
        self.assertEqual(rules.research_level(r), 5)  # round(8 * 2/3) = round(5.33)
        self.assertEqual(rules.research_level(r, inventive=True), 3)

    def test_half_rounds_up(self) -> None:
        r = {"research": {"mode": "normal", "level": None}, "skills": [["Blacksmith", 3]],
             "autoLearn": {"all": [], "any": []}}
        self.assertEqual(rules.research_level(r), 2)  # 3 * 2/3 = 2.0
        r["skills"] = [["Blacksmith", 9]]
        self.assertEqual(rules.research_level(r), 6)

    def test_cannot_be_researched(self) -> None:
        r = {"research": {"mode": "cannot", "level": None}, "skills": [["X", 3]], "autoLearn": {"all": [], "any": []}}
        self.assertIsNone(rules.research_level(r))


if __name__ == "__main__":
    unittest.main()
