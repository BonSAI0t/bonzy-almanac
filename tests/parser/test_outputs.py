"""Output tests (TESTING.md): the DATA.md test cases against committed data/core.json, plus line parsing.

    python -m unittest discover -s tests/parser
"""
from __future__ import annotations

import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "parser"))

from common import Report, item_id  # noqa: E402
from stages.scripts import parse_input  # noqa: E402
import schema  # noqa: E402

CORE = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))
R = CORE["recipes"]


def outputs(rid: str, kind: str) -> list[dict]:
    return [o for o in R[rid]["outputs"] if o["kind"] == kind]


def pairs(o: dict) -> dict[str, str]:
    return {p["input"]: p["output"] for p in o["pairs"]}


class DataCases(unittest.TestCase):
    def test_schema(self) -> None:
        self.assertEqual(schema.validate_core(CORE), [])

    def test_add_remote_trigger_to_bomb(self) -> None:
        (o,) = outputs("AddCraftedTriggerToBomb", "mapped")
        self.assertEqual(o["mapper"], "bobOmb")
        self.assertEqual(len(o["pairs"]), 5)
        self.assertEqual(pairs(o)["Base.PipeBomb"], "Base.PipeBombRemote")

    def test_forge_block_from_chunk(self) -> None:
        (o,) = outputs("Forge_Block_From_Chunk", "mapped")
        self.assertEqual(o["mapper"], "metalType")
        self.assertEqual(pairs(o), {"Base.IronChunk": "Base.IronBlock", "Base.SteelChunk": "Base.SteelBlock"})
        self.assertEqual(o["default"], "Base.IronBlock")

    def test_dry_medium_leather(self) -> None:
        (o,) = outputs("DryMediumLeather", "mapped")
        self.assertEqual(o["mapper"], "DryLeatherMedium")
        self.assertEqual(len(o["pairs"]), 5)
        self.assertTrue(all(p["input"].endswith("_Wet") and not p["output"].endswith("_Wet") for p in o["pairs"]))

    def test_construct_advanced_forge(self) -> None:
        self.assertEqual(R["Advanced_Forge"]["kind"], "build")
        self.assertEqual(R["Advanced_Forge"]["outputs"], [{"kind": "build", "object": "Advanced_Forge", "qty": 1}])

    def test_forge_bar_into_rod_two_mappers(self) -> None:
        keyed = [i for i in R["ForgeBarIntoRod"]["inputs"] if i.get("mappers")]
        self.assertEqual(len(keyed), 1)
        self.assertEqual(keyed[0]["mappers"], ["MetalType", "ScrapType"])
        metal, scrap = outputs("ForgeBarIntoRod", "mapped")
        self.assertEqual(pairs(metal)["Base.SteelBar"], "Base.MetalBar")
        self.assertEqual(pairs(scrap)["Base.SteelBar"], "Base.SteelChunk")
        self.assertEqual(pairs(metal)["Base.SteelBarHalf"], "Base.SteelRodHalf")
        self.assertEqual(pairs(scrap)["Base.SteelBarHalf"], "Base.SteelPiece")

    def test_dry_basil_variable_quantity(self) -> None:
        (o,) = outputs("DryBasil", "item")
        self.assertEqual(o["id"], "Base.BasilDried")
        self.assertEqual(o["qty"], {"min": 1, "max": 20})
        self.assertEqual(R["DryBasil"]["inputs"][0]["ids"], ["Base.Basil"])
        self.assertEqual(R["DryBasil"]["inputs"][0]["qty"], {"min": 1, "max": 20})

    def test_every_mapper_resolves(self) -> None:
        missing = [(rid, o["detail"]) for rid, r in R.items() for o in r["outputs"]
                   if o["kind"] == "unknown" and o["reason"] == "mapper_missing"]
        self.assertEqual(missing, [])

    def test_outputs_carry_flags(self) -> None:
        flagged = [o for r in R.values() for o in r["outputs"] if o["kind"] in ("item", "mapped") and o["flags"]]
        self.assertTrue(any("IsBlunt" in o["flags"] for o in flagged))
        self.assertTrue(any(o["kind"] == "mapped" and "DontInheritCondition" in o["flags"] for o in flagged))

    def test_outputs_never_empty_unless_none(self) -> None:
        self.assertEqual([rid for rid, r in R.items() if not r["outputs"]], [])


class LineParsing(unittest.TestCase):
    def parse(self, line: str) -> dict:
        rep = Report()
        out = parse_input(line, "test", rep)
        self.assertEqual(rep.sections, {}, rep.sections)
        assert out is not None
        return out

    def test_item_ids(self) -> None:
        self.assertEqual(item_id("10:Nails"), "Base.Nails")
        self.assertEqual(item_id("Base.Nails"), "Base.Nails")
        self.assertEqual(item_id("*"), "*")

    def test_tag_input_with_mappers_and_flags(self) -> None:
        i = self.parse("item 1 tags[base:CanBeDividedInBowls] mappers[bowlType;potType] flags[ItemCount]")
        self.assertEqual(i["kind"], "tag")
        self.assertEqual(i["tags"], ["base:canbedividedinbowls"])
        self.assertEqual(i["mappers"], ["bowlType", "potType"])
        self.assertEqual(i["flags"], ["ItemCount"])

    def test_variable_input(self) -> None:
        i = self.parse("item variable[1:20] [Base.PepperJalapeno] flags[ItemCount] mode:destroy")
        self.assertEqual(i["qty"], {"min": 1, "max": 20})
        self.assertEqual(i["mode"], "destroy")

    def test_fluid_category(self) -> None:
        i = self.parse("-fluid 1.0 categories[Water] mode:mixture")
        self.assertEqual(i, {"kind": "fluid", "amount": 1, "fluids": [], "categories": ["Water"],
                             "mode": "mixture", "flags": []})


if __name__ == "__main__":
    unittest.main()
