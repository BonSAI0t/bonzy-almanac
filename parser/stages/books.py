"""Books stage: the game's skill book table (server/XpSystem/XPSystem_SkillBook.lua, DATA.md, Skill books).

Each entry names the skill a book trains as items write it (`SkillTrained = Carpentry`), the skill's id
(`Perks.Woodwork`) and five multipliers, one per volume. ISReadABook picks the volume's multiplier by the book's
first level: 1, 3, 5, 7, 9 -> maxMultiplier1..5.
"""
from __future__ import annotations

import os
import re
from typing import Any

FILE = os.path.join("server", "XpSystem", "XPSystem_SkillBook.lua")
FIRST_LEVELS = (1, 3, 5, 7, 9)


def parse(text: str) -> dict[str, dict[str, Any]]:
    """`SkillBook["Carpentry"].perk = Perks.Woodwork;` and `.maxMultiplierN = M;` -> {name: {perk, multipliers}}."""
    books: dict[str, dict[str, Any]] = {}
    for name, field, value in re.findall(r'SkillBook\["([^"]+)"\]\.(\w+)\s*=\s*([^;\n]+)', text):
        book = books.setdefault(name, {"perk": None, "multipliers": [None] * 5})
        value = value.strip()
        if field == "perk":
            book["perk"] = value.removeprefix("Perks.")
        elif re.fullmatch(r"maxMultiplier[1-5]", field):
            book["multipliers"][int(field[-1]) - 1] = float(value) if "." in value else int(value)
    return {k: v for k, v in books.items() if v["perk"] and None not in v["multipliers"]}


def run(lua: str) -> dict[str, Any]:
    path = os.path.join(lua, FILE)
    with open(path, encoding="utf-8") as f:
        return {"files": [path], "books": parse(f.read())}


def trains(kv: dict[str, str], books: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    """What a skill book item trains: {skill, from, to, multiplier}, or None for any other item."""
    name = (kv.get("SkillTrained") or "").strip()
    if not name or name not in books or not kv.get("LvlSkillTrained"):
        return None
    first = int(float(kv["LvlSkillTrained"]))
    count = int(float(kv.get("NumLevelsTrained") or 1))
    book = books[name]
    multiplier = book["multipliers"][FIRST_LEVELS.index(first)] if first in FIRST_LEVELS else 1
    return {"skill": book["perk"], "from": first, "to": first + count - 1, "multiplier": multiplier}
