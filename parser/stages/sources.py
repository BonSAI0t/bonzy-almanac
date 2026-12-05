"""Sources stage: obtain flags L (loot), F (forage), A (animals), S (fishing) from the game Lua.

Same regex scan as v1's sources_parse.py. C (craftable) and G (farmable) are derived later.
"""
from __future__ import annotations

import glob
import os
import re

from common import item_id

_LINE_COMMENT = re.compile(r"--[^\n]*")
_BLOCK_COMMENT = re.compile(r"--\[\[.*?\]\]", re.S)
_QUOTED_BASE = re.compile(r'"(Base\.[A-Za-z0-9_]+)"')


def _strip(s: str) -> str:
    return _BLOCK_COMMENT.sub("", _LINE_COMMENT.sub("", s))


def _globs(lua: str) -> dict[str, list[str]]:
    return {
        "L": sorted(glob.glob(os.path.join(lua, "server", "Items", "*Distribution*.lua"))),
        "F": sorted(glob.glob(os.path.join(lua, "shared", "Foraging", "**", "*.lua"), recursive=True)),
        "A": sorted(glob.glob(os.path.join(lua, "shared", "Definitions", "animal", "*.lua"))),
        "S": sorted(glob.glob(os.path.join(lua, "shared", "Fishing", "*.lua"))),
    }


def run(lua: str) -> dict[str, object]:
    flags: dict[str, set[str]] = {}

    def add(raw: str, f: str) -> None:
        if raw and not raw.startswith("--"):
            flags.setdefault(item_id(raw), set()).add(f)

    files: list[str] = []
    for flag, paths in _globs(lua).items():
        files.extend(paths)
        for p in paths:
            s = _strip(open(p, encoding="utf-8", errors="ignore").read())
            if flag == "L":
                for m in re.finditer(r'"([A-Za-z0-9_.]+)"\s*,\s*[\d.]+', s):
                    add(m.group(1), "L")
                for m in re.finditer(r'\bitem\s*=\s*"([A-Za-z0-9_.]+)"', s):
                    add(m.group(1), "L")
            else:
                for m in _QUOTED_BASE.finditer(s):
                    add(m.group(1), flag)
    return {"flags": flags, "files": files}
