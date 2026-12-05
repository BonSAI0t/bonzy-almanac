"""Packs stage: per-language game names, data/lang/<code>.json (DATA.md, Outputs).

Same lookups as v1's langpacks.py. English is complete (falls back to humanized ids); other
languages hold only what the game translates, and the site falls back to English.
"""
from __future__ import annotations

import json
import os
import re
from typing import Any

from common import humanize

SKILL_ALIAS = {"Sneak": "Sneaking", "Lightfoot": "Lightfooted", "PlantScavenging": "Foraging"}
FILES = ("Recipes.json", "ItemName.json", "UI.json", "IG_UI.json", "Entity.json", "Fluids.json", "language.json")
SKIP_LANGS = {"STREW"}
# The skill groups of the skills panel (PerkFactory.java), named by `IGUI_perks_<group>` like the skills.
SKILL_GROUPS = ("Combat", "Firearm", "Crafting", "Survivalist", "PhysicalCategory", "FarmingCategory")


def lang_dirs(translate: str) -> list[str]:
    return [l for l in sorted(os.listdir(translate))
            if os.path.isdir(os.path.join(translate, l)) and l not in SKIP_LANGS]


def translation_files(translate: str) -> list[str]:
    out = []
    for l in lang_dirs(translate):
        for f in FILES:
            p = os.path.join(translate, l, f)
            if os.path.isfile(p):
                out.append(p)
    return out


def _load(translate: str, lang: str, f: str) -> dict[str, Any]:
    try:
        with open(os.path.join(translate, lang, f), encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def _ok(v: Any) -> bool:
    return isinstance(v, str) and bool(v.strip()) and v.strip() != "Strewberrie"


def _tag_labeler(en_items: dict[str, Any], en_recipes: dict[str, Any]):
    """v1's English tag labels: split `pickaramidthread` into known words (`Pick Aramid Thread`)."""
    voc: set[str] = set()
    for v in list(en_items.values()) + list(en_recipes.values()):
        for w in re.findall(r"[A-Za-z]+", str(v)):
            if len(w) > 1:
                voc.add(w.lower())
    voc |= {"smeltable", "sealed", "refillable", "dyed", "divided", "dig", "grave", "peg", "misc", "start", "tiny",
            "masons", "into", "sharpen", "sharp", "crude", "sinew", "be", "can", "uses", "fat", "fiber", "binding",
            "gives", "normal", "hold", "sharpenable", "repairable", "uncut", "mixing", "utensil", "break", "pick"}

    def seg(word: str) -> str:
        w = word.lower()
        n = len(w)
        best: list[list[str] | None] = [None] * (n + 1)
        cost = [1e9] * (n + 1)
        best[0], cost[0] = [], 0
        for i in range(n):
            if best[i] is None:
                continue
            for j in range(i + 1, n + 1):
                p = w[i:j]
                c = 1 if p in voc else 10 * len(p)
                if cost[i] + c < cost[j]:
                    cost[j] = cost[i] + c
                    best[j] = best[i] + [p]  # type: ignore[operator]
        return " ".join(x.capitalize() for x in best[n] or []).replace("Misc", "Misc.")

    return seg


def run(translate: str, core: dict[str, Any], out_dir: str) -> dict[str, dict[str, int]]:
    recipes, items, tags = core["recipes"], core["items"], core["tags"]
    profs, traits = core["_profs_raw"], core["_traits_raw"]
    stations = sorted({s for r in recipes.values() for s in r["station"]})
    cats = sorted({r["cat"] for r in recipes.values() if r["cat"]})
    flags = sorted({f for r in recipes.values() for i in r["inputs"] for f in i.get("flags", [])})
    fluids = sorted({f for r in recipes.values() for i in r["inputs"] if i["kind"] == "fluid" for f in i["fluids"]})
    fcats = sorted({f for r in recipes.values() for i in r["inputs"] if i["kind"] == "fluid" for f in i["categories"]})

    summary: dict[str, dict[str, int]] = {}
    os.makedirs(out_dir, exist_ok=True)
    for lang in lang_dirs(translate):
        en = lang == "EN"
        REC, IT, UI, IG, ENT, FL = (_load(translate, lang, f) for f in FILES[:6])
        meta = _load(translate, lang, "language.json")

        def item(k: str) -> str | None:
            v = IT.get(k) or IT.get(k.split(".", 1)[-1])
            return v if _ok(v) else None

        p: dict[str, Any] = {"name": meta.get("language_name", lang)}
        sec: dict[str, dict[str, Any]] = {k: {} for k in ("rn", "it", "sk", "pf", "tr", "cr", "st", "cat", "fl", "tg", "fd", "fc")}

        for rid in recipes:
            v = REC.get(rid) or ENT.get(rid)
            if _ok(v):
                sec["rn"][rid] = v
            elif en:
                sec["rn"][rid] = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", rid).replace("_", " ")
        for iid in items:
            v = item(iid)
            if v:
                sec["it"][iid] = v
            elif en:
                sec["it"][iid] = humanize(iid.split(".", 1)[-1])
        for s in [*core["skills"], *SKILL_GROUPS]:
            v = IG.get("IGUI_perks_" + SKILL_ALIAS.get(s, s)) or IG.get("IGUI_perks_" + s)
            if _ok(v) or en:
                sec["sk"][s] = v if _ok(v) else s
        for pid, pr in profs.items():
            v = UI.get(pr["uiName"])
            if _ok(v) or en:
                sec["pf"][pid] = v if _ok(v) else pid
        for tid, t in traits.items():
            n, d = UI.get(t["uiName"]), UI.get(t["uiDesc"])
            if _ok(n) or _ok(d) or en:
                sec["tr"][tid] = [n if _ok(n) else (tid if en else None), d if _ok(d) else ("" if en else None)]
        for cid, c in core["crops"].items():
            v = item(c["produce"]) if c["produce"] else None
            if en:
                season = REC.get(c["recipe"], "").replace(" Growing Season", "")
                v = season or v or humanize(cid)
            if v:
                sec["cr"][cid] = v
        for s in stations:
            v = IG.get("IGUI_CraftingWindow_" + s)
            if _ok(v):
                sec["st"][s] = v
        for c in cats:
            v = IG.get("IGUI_CraftCategory_" + c)
            if _ok(v):
                sec["cat"][c] = v
        for f in flags:
            v = IG.get("IGUI_CraftingWindow_" + f)
            if _ok(v):
                sec["fl"][f] = v
        for f in fluids:
            v = FL.get("Fluid_Name_" + f)
            if _ok(v) or en:
                sec["fd"][f] = v if _ok(v) else humanize(f)
        for f in fcats:
            v = FL.get("Fluid_Category_" + f) or IG.get("IGUI_FluidCategory_" + f)
            if _ok(v) or en:
                sec["fc"][f] = v if _ok(v) else humanize(f)
        if en:
            seg = _tag_labeler(IT, REC)
            for t in tags:
                sec["tg"][t] = seg(t.split(":")[-1])
        else:
            for t, info in tags.items():
                names: list[str] = []
                for k in info["items"]:
                    v = item(k)
                    if v and v not in names:
                        names.append(v)
                    if len(names) >= 2:
                        break
                if names:
                    sec["tg"][t] = " / ".join(names) + (" …" if len(info["items"]) > 2 else "")

        p.update(sec)
        code = lang.lower().replace("_", "-")
        with open(os.path.join(out_dir, code + ".json"), "w", encoding="utf-8", newline="\n") as fh:
            json.dump(p, fh, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
            fh.write("\n")
        summary[code] = {k: len(v) for k, v in sec.items()}
    return summary
