#!/usr/bin/env python3
"""The data contract in code (SCHEMA.md): validates data/*.json and writes web/src/types/data.ts.

    python parser/schema.py            validate data/ and regenerate the TypeScript types
    python parser/schema.py --check    validate only

Types are a small DSL so the validator and the generated TypeScript come from one definition.
Every object is closed: unknown fields fail.
"""
from __future__ import annotations

import glob
import json
import os
import sys
from typing import Any

SCHEMA_VERSION = 1

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

STR, NUM, INT, BOOL = ("str",), ("num",), ("int",), ("bool",)



def _build_key(build: str) -> tuple[int, ...]:
    """A game build such as "42.23.0" as numbers, for comparing builds."""
    return tuple(int(n) for n in build.split(".") if n.isdigit())

def L(t):  # list
    return ("list", t)


def M(t):  # Record<string, t>
    return ("map", t)


def O(**fields):  # closed object
    return ("obj", fields)


def U(*ts):  # union
    return ("union", ts)


def N(t):  # nullable
    return ("nullable", t)


def E(*vals):  # string enum / literal
    return ("enum", vals)


def T(*ts):  # tuple
    return ("tuple", ts)


def R(name):  # named reference
    return ("ref", name)


TYPES: dict[str, Any] = {
    "ItemId": STR, "RecipeId": STR, "TagId": STR, "SkillId": STR, "FluidId": STR,
    "SkillLevel": T(R("SkillId"), INT),
    "Qty": U(NUM, O(min=NUM, max=NUM)),
    "Mode": E("use", "keep", "destroy"),
    "Obtain": E("C", "L", "F", "G", "A", "S"),
    "Item": O(cat=STR, type=STR, tags=L(R("TagId")), obtain=L(R("Obtain")), researches=L(R("RecipeId")),
              teaches=L(R("RecipeId")), file=STR, icon=N(STR),
              trains=N(O(skill=R("SkillId"), **{"from": INT}, to=INT, multiplier=NUM))),
    "Input": U(
        O(kind=E("item"), qty=R("Qty"), ids=L(R("ItemId")), mode=R("Mode"), flags=L(STR), mappers=L(STR)),
        O(kind=E("tag"), qty=R("Qty"), tags=L(R("TagId")), mode=R("Mode"), flags=L(STR), mappers=L(STR)),
        O(kind=E("fluid"), amount=NUM, fluids=L(R("FluidId")), categories=L(STR), mode=E("use", "mixture"),
          flags=L(STR)),
    ),
    "Reason": E("on_create", "no_outputs", "unparsed_line", "mapper_missing"),
    "Output": U(
        O(kind=E("item"), id=R("ItemId"), qty=R("Qty"), flags=L(STR)),
        O(kind=E("mapped"), qty=NUM, mapper=STR, pairs=L(O(input=R("ItemId"), output=R("ItemId"))),
          default=N(R("ItemId")), flags=L(STR)),
        O(kind=E("build"), object=R("RecipeId"), qty=E(1)),
        O(kind=E("unknown"), reason=R("Reason"), detail=STR),
    ),
    "Recipe": O(
        kind=E("craft", "build"), cat=STR, file=STR, time=N(NUM), station=L(STR), learn=BOOL,
        skills=L(R("SkillLevel")), xp=L(R("SkillLevel")),
        autoLearn=O(all=L(R("SkillLevel")), any=L(R("SkillLevel"))),
        research=O(mode=E("normal", "cannot", "always"), level=N(NUM), any=L(R("SkillId")), all=L(R("SkillId")),
                   items=L(R("ItemId")), fromOutput=L(R("ItemId"))),
        literature=L(R("ItemId")), meta=N(STR), inputs=L(R("Input")), outputs=L(R("Output")),
    ),
    "Tag": O(items=L(R("ItemId"))),
    "Prof": O(cost=INT, xp=L(R("SkillLevel")), traits=L(STR), recipes=L(R("RecipeId"))),
    "Trait": O(cost=INT, profOnly=BOOL, mpDisabled=BOOL, xp=L(R("SkillLevel")), recipes=L(R("RecipeId")),
               traits=L(STR), excludes=L(STR), icon=STR),
    "Crop": O(recipe=STR, produce=R("ItemId"), seeds=L(R("ItemId")), literature=L(R("ItemId")), sow=L(INT),
              best=L(INT), risk=L(INT), bad=L(INT), hours=INT, cold=BOOL, file=STR),
    "Core": O(schema=INT, items=M(R("Item")), recipes=M(R("Recipe")), tags=M(R("Tag")), skills=L(R("SkillId")),
              profs=M(R("Prof")), traits=M(R("Trait")), crops=M(R("Crop"))),
    "Meta": O(schema=INT, game_build=STR, parsed_at=STR, inputs=O(scripts=STR, translate=STR, lua=STR)),
    "Json": ("any",),
    "Roll": O(counts=M(INT), n=INT, seed=INT, tolerance=STR),
    "VerifyRecord": O(status=E("verified", "contradicted", "unreachable", "error"), dataset=STR, op=STR,
                      op_version=STR, bridge_version=STR, expected=R("Json"), observed=N(R("Json")),
                      roll=N(R("Roll")), run_date=STR, evidence_sha256=STR, note=N(STR)),
    "LabRecord": O(fact=STR, control=BOOL, status=E("verified", "contradicted", "unreachable", "error"), dataset=STR,
                   op=STR, op_version=STR, bridge_version=STR, expected=R("Json"), observed=N(R("Json")),
                   roll=N(R("Roll")), run_date=STR, evidence_sha256=STR, note=N(STR)),
    "LabMeta": O(schema=INT, dataset=STR, game_build=STR, run_date=STR, bridge_version=STR,
                 inputs=O(scripts=STR, translate=STR, lua=STR), sandbox_profile=STR, save=STR, seed=INT),
    "LabExport": O(meta=R("LabMeta"), records=L(R("LabRecord"))),
    "Stamp": O(game_build=STR, parsed_at=STR),
    "ChangeCounts": O(added=INT, removed=INT, renamed=INT, changed=INT),
    "Change": O(kind=E("recipe", "item", "prof", "trait", "crop"), id=STR, change=STR, source=E("game", "parser"),
                before=R("Json"), after=R("Json"), verify=L(STR)),
    "Changes": O(schema=INT, baseline=E("v1", "v2"), **{"from": R("Stamp")}, to=R("Stamp"),
                 summary=O(recipes=R("ChangeCounts"), items=R("ChangeCounts"), profs=R("ChangeCounts"),
                           traits=R("ChangeCounts"), crops=R("ChangeCounts"), translations=M(INT),
                           sources=O(game=INT, parser=INT)),
                 changes=L(R("Change")), notes=L(STR)),
    "Trap": O(x=INT, y=INT, z=INT, item=R("ItemId"), photo=BOOL),
    "Traps": O(schema=INT, game_build=STR, scanned_at=STR, scan=STR, left_out=O(basement=INT, decoration=INT),
               photos=N(STR), traps=L(R("Trap"))),
    "Rug": O(x=INT, y=INT, z=INT, item=R("ItemId"), tiles=E(1, 4, 9), photo=BOOL),
    "Rugs": O(schema=INT, game_build=STR, scanned_at=STR, scan=STR, left_out=O(basement=INT, decoration=INT),
              photos=N(STR), rugs=L(R("Rug"))),
    "Greenhouse": O(x=INT, y=INT, z=INT, x1=INT, y1=INT, x2=INT, y2=INT, squares=INT, photo=BOOL),
    "Greenhouses": O(schema=INT, game_build=STR, scanned_at=STR, scan=STR, left_out=O(basement=INT),
                     photos=N(STR), greenhouses=L(R("Greenhouse"))),
    "PowerThing": O(x=INT, y=INT, z=INT, kind=E("generator", "propane_tank", "propane_bbq"), item=N(R("ItemId")),
                    tank=N(BOOL), photo=BOOL),
    "Power": O(schema=INT, game_build=STR, scanned_at=STR, scan=STR, left_out=O(basement=INT), photos=N(STR),
               things=L(R("PowerThing"))),
    "ZombieCell": O(x=INT, y=INT, n=INT),
    "ZombieWorld": O(scan=STR, read=INT, total=INT, cells=L(R("ZombieCell"))),
    "Zombies": O(schema=INT, game_build=STR, read_at=STR, cell=INT, worlds=O(tgsrr=R("ZombieWorld"), default=R("ZombieWorld"))),
    "MapLabel": O(name=STR, kind=E("town", "place", "building", "forest", "water"), x=INT, y=INT),
    "MapData": O(schema=INT, game_build=STR, tile=INT, extent=O(x=INT, y=INT), labels=L(R("MapLabel")),
                 tiles=M(L(T(INT, INT)))),
    "Icons": O(schema=INT, game_build=STR, icons=L(STR), builds=M(STR)),
    "VerifyFile": O(schema=INT, game_build=STR, sandbox_profile=STR, inputs=O(scripts=STR, lua=STR),
                    datasets=M(O(run_date=STR, bridge_version=STR, file_sha256=STR)), facts=M(R("VerifyRecord"))),
}


def _check(t: Any, v: Any, path: str, errs: list[str]) -> None:
    k = t[0]
    if k == "any":
        return
    if k == "ref":
        _check(TYPES[t[1]], v, path, errs)
    elif k == "str":
        if not isinstance(v, str):
            errs.append(f"{path}: expected string")
    elif k == "num":
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            errs.append(f"{path}: expected number")
    elif k == "int":
        if isinstance(v, bool) or not isinstance(v, int):
            errs.append(f"{path}: expected integer")
    elif k == "bool":
        if not isinstance(v, bool):
            errs.append(f"{path}: expected boolean")
    elif k == "enum":
        if v not in t[1] or isinstance(v, bool):
            errs.append(f"{path}: {v!r} not in {list(t[1])}")
    elif k == "nullable":
        if v is not None:
            _check(t[1], v, path, errs)
    elif k == "list":
        if not isinstance(v, list):
            errs.append(f"{path}: expected list")
        else:
            for i, x in enumerate(v):
                _check(t[1], x, f"{path}[{i}]", errs)
    elif k == "tuple":
        if not isinstance(v, list) or len(v) != len(t[1]):
            errs.append(f"{path}: expected {len(t[1])}-tuple")
        else:
            for i, (tt, x) in enumerate(zip(t[1], v)):
                _check(tt, x, f"{path}[{i}]", errs)
    elif k == "map":
        if not isinstance(v, dict):
            errs.append(f"{path}: expected object")
        else:
            for key, x in v.items():
                _check(t[1], x, f"{path}.{key}", errs)
    elif k == "obj":
        if not isinstance(v, dict):
            errs.append(f"{path}: expected object")
            return
        fields = t[1]
        for extra in sorted(set(v) - set(fields)):
            errs.append(f"{path}: unknown field {extra!r}")
        for name, ft in fields.items():
            if name not in v:
                errs.append(f"{path}: missing field {name!r}")
            else:
                _check(ft, v[name], f"{path}.{name}", errs)
    elif k == "union":
        options = t[1]
        if isinstance(v, dict) and all(o[0] == "obj" and "kind" in o[1] for o in options):
            for o in options:
                if v.get("kind") in o[1]["kind"][1]:
                    _check(o, v, path, errs)
                    return
            errs.append(f"{path}: unknown kind {v.get('kind')!r}")
            return
        for o in options:
            sub: list[str] = []
            _check(o, v, path, sub)
            if not sub:
                return
        errs.append(f"{path}: matches no option")
    else:
        raise ValueError(f"bad type {t!r}")


def validate(type_name: str, value: Any) -> list[str]:
    errs: list[str] = []
    _check(TYPES[type_name], value, type_name, errs)
    return errs


def validate_core(core: dict) -> list[str]:
    errs = validate("Core", core)
    if errs:
        return errs
    # Referential checks: every id a recipe names exists where the contract says it must.
    recipes, items, tags = core["recipes"], core["items"], core["tags"]
    for rid, r in recipes.items():
        for o in r["outputs"]:
            if o["kind"] == "build" and o["object"] != rid:
                errs.append(f"recipes.{rid}: build object {o['object']!r} is not the recipe id")
        for i in r["inputs"]:
            if i["kind"] == "tag":
                for t in i["tags"]:
                    if t not in tags:
                        errs.append(f"recipes.{rid}: tag {t!r} missing from tags")
        if not r["outputs"]:
            pass  # positively nothing; counted as `none` in the report
    for t, info in tags.items():
        for iid in info["items"]:
            if iid not in items:
                errs.append(f"tags.{t}: member {iid!r} missing from items")
    return errs


# ---- TypeScript generation -------------------------------------------------------------------

def _ts(t: Any) -> str:
    k = t[0]
    if k == "any":
        return "unknown"
    if k == "ref":
        return t[1]
    if k == "str":
        return "string"
    if k in ("num", "int"):
        return "number"
    if k == "bool":
        return "boolean"
    if k == "enum":
        return " | ".join(json.dumps(x) for x in t[1])
    if k == "nullable":
        return f"{_ts(t[1])} | null"
    if k == "list":
        inner = _ts(t[1])
        return f"({inner})[]" if "|" in inner else f"{inner}[]"
    if k == "tuple":
        return "[" + ", ".join(_ts(x) for x in t[1]) + "]"
    if k == "map":
        return f"Record<string, {_ts(t[1])}>"
    if k == "obj":
        return "{ " + " ".join(f"{n}: {_ts(ft)};" for n, ft in t[1].items()) + " }"
    if k == "union":
        return "\n  | " + "\n  | ".join(_ts(x) for x in t[1])
    raise ValueError(t)


def typescript() -> str:
    lines = ["// Generated by parser/schema.py from the data contract (docs/SCHEMA.md). Do not edit.",
             f"export const SCHEMA_VERSION = {SCHEMA_VERSION};", ""]
    for name, t in TYPES.items():
        lines.append(f"export type {name} = {_ts(t)};")
    return "\n".join(lines) + "\n"


def main(argv: list[str]) -> int:
    data = os.path.join(ROOT, "data")
    errs: list[str] = []
    core_p, meta_p = os.path.join(data, "core.json"), os.path.join(data, "meta.json")
    if os.path.exists(core_p):
        errs += validate_core(json.load(open(core_p, encoding="utf-8")))
    if os.path.exists(meta_p):
        errs += validate("Meta", json.load(open(meta_p, encoding="utf-8")))
    for p in sorted(glob.glob(os.path.join(data, "changes", "*.json"))):
        errs += validate("Changes", json.load(open(p, encoding="utf-8")))
    traps_p = os.path.join(data, "traps.json")
    if os.path.exists(traps_p):
        traps = json.load(open(traps_p, encoding="utf-8"))
        errs += validate("Traps", traps)
        if os.path.exists(core_p) and os.path.exists(meta_p) and not errs:
            items = json.load(open(core_p, encoding="utf-8"))["items"]
            build = json.load(open(meta_p, encoding="utf-8"))["game_build"]
            errs += [f"traps.json: {t['item']} is not an item" for t in traps["traps"] if t["item"] not in items]
            if _build_key(traps["game_build"]) > _build_key(build):
                errs.append(f"traps.json is of {traps['game_build']}, newer than meta.json's {build}")
    leather_p = os.path.join(data, "leather.json")
    if os.path.exists(leather_p):
        leather = json.load(open(leather_p, encoding="utf-8"))
        errs += validate("Rugs", leather)
        if os.path.exists(core_p) and os.path.exists(meta_p) and not errs:
            items = json.load(open(core_p, encoding="utf-8"))["items"]
            build = json.load(open(meta_p, encoding="utf-8"))["game_build"]
            errs += [f"leather.json: {r['item']} is not an item" for r in leather["rugs"] if r["item"] not in items]
            if _build_key(leather["game_build"]) > _build_key(build):
                errs.append(f"leather.json is of {leather['game_build']}, newer than meta.json's {build}")
    green_p = os.path.join(data, "greenhouses.json")
    if os.path.exists(green_p):
        green = json.load(open(green_p, encoding="utf-8"))
        errs += validate("Greenhouses", green)
        if os.path.exists(meta_p) and not errs:
            build = json.load(open(meta_p, encoding="utf-8"))["game_build"]
            if _build_key(green["game_build"]) > _build_key(build):
                errs.append(f"greenhouses.json is of {green['game_build']}, newer than meta.json's {build}")
    power_p = os.path.join(data, "power.json")
    if os.path.exists(power_p):
        power = json.load(open(power_p, encoding="utf-8"))
        errs += validate("Power", power)
        if os.path.exists(core_p) and os.path.exists(meta_p) and not errs:
            items = json.load(open(core_p, encoding="utf-8"))["items"]
            build = json.load(open(meta_p, encoding="utf-8"))["game_build"]
            errs += [f"power.json: {t['item']} is not an item" for t in power["things"] if t["item"] is not None and t["item"] not in items]
            if _build_key(power["game_build"]) > _build_key(build):
                errs.append(f"power.json is of {power['game_build']}, newer than meta.json's {build}")
    zombies_p = os.path.join(data, "zombies.json")
    if os.path.exists(zombies_p):
        zombies = json.load(open(zombies_p, encoding="utf-8"))
        errs += validate("Zombies", zombies)
        if os.path.exists(meta_p) and not errs:
            build = json.load(open(meta_p, encoding="utf-8"))["game_build"]
            if _build_key(zombies["game_build"]) > _build_key(build):
                errs.append(f"zombies.json is of {zombies['game_build']}, newer than meta.json's {build}")
    map_p = os.path.join(data, "map.json")
    if os.path.exists(map_p):
        mapdata = json.load(open(map_p, encoding="utf-8"))
        errs += validate("MapData", mapdata)
        if os.path.exists(meta_p) and _build_key(mapdata.get("game_build", "")) > _build_key(json.load(open(meta_p, encoding="utf-8"))["game_build"]):
            errs.append("map.json is of a newer game build than meta.json")
    icons_p = os.path.join(data, "icons.json")
    if os.path.exists(icons_p):
        icons = json.load(open(icons_p, encoding="utf-8"))
        errs += validate("Icons", icons)
        if os.path.exists(meta_p) and icons.get("game_build") != json.load(open(meta_p, encoding="utf-8"))["game_build"]:
            errs.append("icons.json is of another game build than meta.json")
    for e in errs[:50]:
        print(e)
    if "--check" not in argv:
        out = os.path.join(ROOT, "web", "src", "types", "data.ts")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "w", encoding="utf-8", newline="\n") as f:
            f.write(typescript())
    print(f"{len(errs)} schema errors")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
