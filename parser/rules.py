"""Game rules the site states, computed from core.json (DATA.md, Research rule).

Read from the decompiled CraftRecipe.java and unverified in game; the lab's first dataset checks
them. The web code implements the same functions; tests keep the two in step.
"""
from __future__ import annotations

import math
from typing import Any


def _round_half_up(x: float) -> int:
    return int(math.floor(x + 0.5))  # Java Math.round, not Python's banker's rounding


def research_level(recipe: dict[str, Any], inventive: bool = False) -> int | None:
    """Skill level needed to research the recipe, or None if it can't be researched."""
    r = recipe["research"]
    # CraftRecipe.canBeResearched: never with CannotBeResearched, and never for a recipe nobody has to learn.
    if r["mode"] == "cannot" or not recipe.get("learn", True):
        return None
    # CraftRecipe.canAlwaysBeResearched: the CanAlwaysBeResearched tag means at any level.
    if r["mode"] == "always":
        return 0
    # CraftRecipe.getResearchSkillLevel: two thirds of the highest craft skill; with none, of the highest
    # skill including auto-learn; with neither, 0 (anyone can research it). Kept within 0..10.
    # getHighestSkillRequirement reads AutoLearnAll only when the recipe also has AutoLearnAny (its loop
    # is behind a null check of the AutoLearnAny list), so AutoLearnAll alone counts for nothing.
    if r["level"] is not None:
        level = int(r["level"])
    else:
        craft = max((l for _, l in recipe["skills"]), default=0)
        auto = recipe["autoLearn"]["any"] + (recipe["autoLearn"]["all"] if recipe["autoLearn"]["any"] else [])
        every = max([craft] + [l for _, l in auto])
        highest = craft or every
        level = max(1, _round_half_up(highest * 2 / 3)) if highest > 0 else 0
    level = min(10, max(0, level))
    return max(0, level - 2) if inventive else level


def auto_learn(recipe: dict[str, Any], inventive: bool = False) -> dict[str, Any]:
    d = 1 if inventive else 0
    return {k: [[s, max(1, l - d)] for s, l in recipe["autoLearn"][k]] for k in ("all", "any")}
