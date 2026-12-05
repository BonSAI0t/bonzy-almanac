"""Experience data: recipe XP awards (scripts stage) and skill books (books stage); DATA.md, Experience."""
import json
import os
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
sys.path.insert(0, os.path.join(ROOT, "parser"))
from stages import books  # noqa: E402

TABLE = '''SkillBook = {};
SkillBook["Carpentry"] = {};
SkillBook["Carpentry"].perk = Perks.Woodwork;
SkillBook["Carpentry"].maxMultiplier1 = 3;
SkillBook["Carpentry"].maxMultiplier2 = 5;
SkillBook["Carpentry"].maxMultiplier3 = 8;
SkillBook["Carpentry"].maxMultiplier4 = 12;
SkillBook["Carpentry"].maxMultiplier5 = 16;
SkillBook["Aiming"] = {};
SkillBook["Aiming"].perk = Perks.Aiming;
SkillBook["Aiming"].maxMultiplier1 = 1.5;
'''


class Books(unittest.TestCase):
    def test_table_needs_a_perk_and_all_five_multipliers(self):
        self.assertEqual(books.parse(TABLE), {"Carpentry": {"perk": "Woodwork", "multipliers": [3, 5, 8, 12, 16]}})

    def test_a_volume_takes_the_multiplier_of_its_first_level(self):
        table = books.parse(TABLE)
        kv = {"SkillTrained": "Carpentry", "LvlSkillTrained": "5", "NumLevelsTrained": "2"}
        self.assertEqual(books.trains(kv, table), {"skill": "Woodwork", "from": 5, "to": 6, "multiplier": 8})
        self.assertIsNone(books.trains({"SkillTrained": "Cooking", "LvlSkillTrained": "1"}, table))
        self.assertIsNone(books.trains({}, table))


class Committed(unittest.TestCase):
    core = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))

    def test_recipe_xp_awards(self):
        r = self.core["recipes"]
        awarded = [rid for rid, rec in r.items() if rec["xp"]]
        self.assertGreater(len(awarded), 600)
        for rec in r.values():
            for skill, amount in rec["xp"]:
                self.assertIn(skill, self.core["skills"])
                self.assertGreater(amount, 0)

    def test_skill_books(self):
        trained = {k: v["trains"] for k, v in self.core["items"].items() if v["trains"]}
        self.assertEqual(len(trained), 120)  # 24 skills, 5 volumes each
        self.assertEqual(trained["Base.BookCarpentry1"], {"skill": "Woodwork", "from": 1, "to": 2, "multiplier": 3})
        self.assertEqual(trained["Base.BookCarpentry5"]["multiplier"], 16)


if __name__ == "__main__":
    unittest.main()
