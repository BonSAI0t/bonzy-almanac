"""Obtain flags (DATA.md, Obtain flags) on the committed data: vehicle loot counts as loot; fishing is what a
line or net brings up, not tackle or bait; animals are not the items that lure them."""
import json
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ITEMS = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))["items"]


def flags(item: str) -> list[str]:
    return ITEMS[item]["obtain"]


class ObtainFlags(unittest.TestCase):
    def test_vehicle_loot_is_loot(self) -> None:
        self.assertIn("L", flags("Base.Book_Policing"))  # only in the vehicle tables

    def test_fishing_is_the_catch(self) -> None:
        for item in ("Base.LargemouthBass", "Base.BaitFish", "Base.Crayfish", "Base.Seaweed", "Base.TinCanEmpty"):
            self.assertIn("S", flags(item), item)
        for item in ("Base.Nails", "Base.Twine", "Base.Bread", "Base.FishingRod", "Base.FishingHook", "Base.Worm", "Base.JigLure"):
            self.assertNotIn("S", flags(item), item)

    def test_animals_are_not_their_bait(self) -> None:
        for item in ("Base.HayTuft", "Base.GrassTuft", "Base.AnimalFeedBag"):
            self.assertNotIn("A", flags(item), item)
        self.assertIn("A", flags("Base.Dung_Deer"))


if __name__ == "__main__":
    unittest.main()
