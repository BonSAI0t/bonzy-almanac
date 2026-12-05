"""Farming stage: crops and growing seasons from the farming Lua (server/Farming/farming_vegetableconf*.lua)."""
from __future__ import annotations

import os
import re
from typing import Any

from common import Report, item_id

_PROPS = re.compile(r'farming_vegetableconf\.props(?:\.(\w+)|\["([^"]+)"\])\s*=\s*\{(.*?)\n\}', re.S)


def crop_files(lua_dir: str) -> list[str]:
    d = os.path.join(lua_dir, "server", "Farming")
    if not os.path.isdir(d):
        return []
    return [os.path.join(d, f) for f in sorted(os.listdir(d))
            if f.startswith("farming_vegetableconf") and "sprites" not in f and f.endswith(".lua")]


def run(lua_dir: str, report: Report) -> dict[str, Any]:
    crops: dict[str, Any] = {}
    files = crop_files(lua_dir)
    for path in files:
        fn = os.path.basename(path)
        txt = open(path, encoding="utf-8", errors="replace").read()
        for m in _PROPS.finditer(txt):
            key = m.group(1) or m.group(2)
            body = "\n".join(l for l in m.group(3).split("\n") if not l.strip().startswith("--"))

            def arr(k: str) -> list[int]:
                mm = re.search(r"\b" + k + r"\s*=\s*\{([^}]*)\}", body)
                return [int(x) for x in re.findall(r"\d+", mm.group(1))] if mm else []

            def val(k: str) -> str:
                mm = re.search(r"\b" + k + r'\s*=\s*("?)([^,\n"]*)\1', body)
                return mm.group(2).strip() if mm else ""

            veg = val("vegetableName")
            seeds = re.findall(r'"([\w.]+)"', (re.search(r"seedTypes\s*=\s*\{([^}]*)\}", body) or [None, ""])[1])
            if not veg:
                report.add("crops_without_produce", {"id": key, "file": fn})
            crops[key] = {
                "recipe": val("seasonRecipe"),
                "produce": item_id(veg) if veg else "",
                "seeds": [item_id(s) for s in seeds],
                "literature": [],
                "sow": arr("sowMonth"), "best": arr("bestMonth"), "risk": arr("riskMonth"), "bad": arr("badMonth"),
                "hours": int(val("timeToGrow") or 0),
                "cold": val("coldHardy") == "true",
                "file": fn,
            }
    return {"crops": crops, "files": files}
