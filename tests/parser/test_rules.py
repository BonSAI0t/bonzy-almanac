"""The research rule as CraftRecipe.getResearchSkillLevel computes it (DATA.md, Research rule)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "parser"))
import rules  # noqa: E402


def recipe(skills=(), auto_all=(), auto_any=(), level=None, mode="normal"):
    return {"skills": [list(s) for s in skills], "autoLearn": {"all": [list(s) for s in auto_all], "any": [list(s) for s in auto_any]},
            "research": {"mode": mode, "level": level, "any": [], "all": []}}


class ResearchLevel(unittest.TestCase):
    def test_two_thirds_of_the_highest_craft_skill(self):
        self.assertEqual(rules.research_level(recipe(skills=[("Carpentry", 5), ("Woodwork", 2)])), 3)
        self.assertEqual(rules.research_level(recipe(skills=[("Carpentry", 9)])), 6)
        self.assertEqual(rules.research_level(recipe(skills=[("Carpentry", 1)])), 1)  # minimum 1

    def test_no_craft_skill_uses_two_thirds_of_auto_learn(self):
        self.assertEqual(rules.research_level(recipe(auto_any=[("Electricity", 8)])), 5)
        # AutoLearnAll counts only next to AutoLearnAny (CraftRecipe.getHighestSkillRequirement's null check)
        self.assertEqual(rules.research_level(recipe(auto_all=[("Fishing", 7), ("Spear", 2)])), 0)
        self.assertEqual(rules.research_level(recipe(auto_all=[("Fishing", 7)], auto_any=[("Spear", 2)])), 5)

    def test_craft_skill_wins_over_a_higher_auto_learn(self):
        self.assertEqual(rules.research_level(recipe(skills=[("Electricity", 2)], auto_any=[("Electricity", 8)])), 1)

    def test_no_skill_at_all_is_level_zero(self):
        self.assertEqual(rules.research_level(recipe()), 0)

    def test_inventive_two_lower_down_to_zero(self):
        self.assertEqual(rules.research_level(recipe(skills=[("Carpentry", 6)]), inventive=True), 2)
        self.assertEqual(rules.research_level(recipe(skills=[("Carpentry", 3)]), inventive=True), 0)

    def test_script_level_and_cannot(self):
        self.assertEqual(rules.research_level(recipe(skills=[("Carpentry", 9)], level=2)), 2)
        self.assertIsNone(rules.research_level(recipe(skills=[("Carpentry", 9)], mode="cannot")))
        self.assertEqual(rules.research_level(recipe(skills=[("Carpentry", 9)], mode="always")), 0)
        # a recipe nobody has to learn is never researched (CraftRecipe.canBeResearched)
        self.assertIsNone(rules.research_level({**recipe(skills=[("Carpentry", 2)]), "learn": False}))

    def test_rounding_is_half_up(self):
        # 4 * 2/3 = 2.67 -> 3; 7 * 2/3 = 4.67 -> 5; 10 * 2/3 = 6.67 -> 7
        self.assertEqual([rules.research_level(recipe(skills=[("A", n)])) for n in (4, 7, 10)], [3, 5, 7])


if __name__ == "__main__":
    unittest.main()
