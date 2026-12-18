"""Scripts stage: items, recipes, professions, traits and tag membership from the script dump."""
from __future__ import annotations

import re
from typing import Any

from common import Report, item_id, number, skill_levels, split_list, strip_base
from scriptfile import Block, parse_tree

DEBUG_MENU = "debugTest"

_QTY = r"(\d+(?:\.\d+)?|variable\[\d+(?:\.\d+)?:\d+(?:\.\d+)?\])"
_ITEM_IN = re.compile(r"^item\s+" + _QTY + r"\s+(tags\[[^\]]*\]|\[[^\]]*\])(.*)$")
_FLUID_IN = re.compile(r"^-fluid\s+(\d+(?:\.\d+)?)\s+(categories\[[^\]]*\]|\[[^\]]*\])(.*)$")
_ITEM_OUT = re.compile(r"^item\s+" + _QTY + r"\s+(mapper:\w+|[\w.]+)(.*)$")
_TOKEN = re.compile(r"(mode:\w+|flags\[[^\]]*\]|mappers\[[^\]]*\]|overlayMapper)")
_MAPPER_LINE = re.compile(r"^([\w.:]+)\s*=\s*([\w.:;]+)$")


def _qty(raw: str) -> Any:
    if raw.startswith("variable["):
        lo, hi = raw[9:-1].split(":")
        return {"min": number(lo), "max": number(hi)}
    return number(raw)


def _inside(raw: str) -> list[str]:
    return split_list(raw[raw.index("[") + 1 : -1])


def _tokens(rest: str, where: str, report: Report) -> dict[str, Any]:
    out: dict[str, Any] = {"mode": "", "flags": [], "mappers": []}
    leftover = _TOKEN.sub("", rest).strip()
    if leftover:
        report.add("unparsed_tokens", {"where": where, "text": leftover})
    for t in _TOKEN.findall(rest):
        if t.startswith("mode:"):
            out["mode"] = t[5:]
        elif t.startswith("flags["):
            out["flags"] = _inside(t)
        elif t.startswith("mappers["):
            out["mappers"] = _inside(t)
    return out


def parse_input(line: str, where: str, report: Report) -> dict[str, Any] | None:
    m = _ITEM_IN.match(line)
    if m:
        qty, what, rest = m.groups()
        tk = _tokens(rest, where, report)
        mode = {"": "use", "keep": "keep", "destroy": "destroy"}.get(tk["mode"])
        if mode is None:
            report.add("unparsed_tokens", {"where": where, "text": f"mode:{tk['mode']}"})
            mode = "use"
        base = {"qty": _qty(qty), "mode": mode, "flags": tk["flags"], "mappers": tk["mappers"]}
        if what.startswith("tags["):
            return {"kind": "tag", "tags": [t.lower() for t in _inside(what)], **base}
        return {"kind": "item", "ids": [item_id(x) for x in _inside(what)], **base}
    m = _FLUID_IN.match(line)
    if m:
        amount, what, rest = m.groups()
        tk = _tokens(rest, where, report)
        mode = {"": "use", "mixture": "mixture"}.get(tk["mode"])
        if mode is None:
            report.add("unparsed_tokens", {"where": where, "text": f"mode:{tk['mode']}"})
            mode = "use"
        names = _inside(what)
        is_cat = what.startswith("categories[")
        return {"kind": "fluid", "amount": number(amount), "fluids": [] if is_cat else names,
                "categories": names if is_cat else [], "mode": mode, "flags": tk["flags"]}
    report.add("unparsed_input_lines", {"where": where, "line": line})
    return None


def _recipe_blocks(roots: list[Block]):
    for root in roots:
        for b in root.walk():
            w = b.words
            if w[:1] == ["craftRecipe"] and len(w) >= 2:
                yield w[1], "craft", b
            elif w[:2] == ["component", "CraftRecipe"] and b.parent is not None:
                yield b.parent.words[-1], "build", b


def _module_of(b: Block) -> str:
    p: Block | None = b
    while p is not None:
        if p.words[:1] == ["module"] and len(p.words) >= 2:
            return p.words[1]
        p = p.parent
    return "Base"


def run(scripts_dir: str, exclude_dirs: list[str], report: Report) -> dict[str, Any]:
    roots, files = parse_tree(scripts_dir, exclude_dirs)

    # Items (later definition wins; duplicates reported).
    items: dict[str, dict[str, Any]] = {}
    seen_at: dict[str, list[str]] = {}
    for root in roots:
        for b in root.walk():
            w = b.words
            if len(w) == 2 and w[0] == "item" and b.parent is not None and b.parent.words[:1] == ["module"]:
                iid = f"{_module_of(b)}.{w[1]}"
                seen_at.setdefault(iid, []).append(f"{b.file}:{b.line}")
                items[iid] = {"kv": b.kv, "file": b.file, "module": _module_of(b)}
    for iid, where in sorted(seen_at.items()):
        if len(where) > 1:
            report.add("duplicate_items", {"id": iid, "definitions": where, "kept": where[-1]})

    # Tag membership over every item.
    tag_members: dict[str, list[str]] = {}
    for iid, it in items.items():
        for t in split_list(it["kv"].get("Tags")):
            tag_members.setdefault(t.lower(), []).append(iid)

    # Recipes.
    recipes: dict[str, dict[str, Any]] = {}
    for rid, kind, b in _recipe_blocks(roots):
        kv = b.kv
        if kv.get("OnAddToMenu") == DEBUG_MENU or kv.get("category") == "Debug":
            report.add("excluded_debug_recipes", {"id": rid, "file": b.file})
            continue
        if rid in recipes:
            raise SystemExit(f"recipe id collision: {rid} ({recipes[rid]['file']} and {b.file})")
        module = _module_of(b)
        where = f"{b.file}:{b.line} {rid}"
        ins_block, outs_block = b.child("inputs"), b.child("outputs")
        inputs = [x for x in (parse_input(l, where, report) for l in (ins_block.lines if ins_block else [])) if x]
        mappers: dict[str, dict[str, Any]] = {}
        for c in b.children:
            if c.words[:1] == ["itemMapper"] and len(c.words) >= 2:
                pairs, default = [], None
                for l in c.lines:
                    m = _MAPPER_LINE.match(l)
                    if not m:
                        report.add("unparsed_mapper_lines", {"where": where, "mapper": c.words[1], "line": l})
                        continue
                    left, right = m.groups()
                    if left == "default":
                        default = item_id(right, module)
                    elif ":" in left or ":" in right:
                        report.add("unparsed_mapper_lines", {"where": where, "mapper": c.words[1], "line": l})
                    else:
                        # `<output> = <input>[;<input>...]`: several inputs can map to one output.
                        for inp in split_list(right):
                            pairs.append({"input": item_id(inp, module), "output": item_id(left, module)})
                mappers[c.words[1]] = {"pairs": pairs, "default": default}
        outputs: list[dict[str, Any]] = []
        for l in (outs_block.lines if outs_block else []):
            m = _ITEM_OUT.match(l)
            if not m:
                outputs.append({"kind": "unknown", "reason": "unparsed_line", "detail": l})
                continue
            qty, what, rest = m.groups()
            tk = _tokens(rest, where, report)
            if what.startswith("mapper:"):
                name = what[7:]
                mp = mappers.get(name)
                if mp is None:
                    outputs.append({"kind": "unknown", "reason": "mapper_missing", "detail": name})
                    continue
                outputs.append({"kind": "mapped", "qty": _qty(qty), "mapper": name, "pairs": mp["pairs"],
                                "default": mp["default"], "flags": tk["flags"]})
            else:
                outputs.append({"kind": "item", "id": item_id(what, module), "qty": _qty(qty), "flags": tk["flags"]})
        if not outputs:
            if kind == "build":
                outputs = [{"kind": "build", "object": rid, "qty": 1}]
            elif kv.get("OnCreate"):
                outputs = [{"kind": "unknown", "reason": "on_create", "detail": kv["OnCreate"]}]
            else:
                outputs = [{"kind": "unknown", "reason": "no_outputs", "detail": ""}]
        tags = split_list(kv.get("Tags"))
        recipes[rid] = {
            "kind": kind,
            "cat": kv.get("category", ""),
            "file": b.file,
            "time": number(kv["time"]) if kv.get("time") else None,
            "station": tags,
            "learn": kv.get("NeedToBeLearn", "").lower() == "true",
            "skills": skill_levels(kv.get("SkillRequired")),
            "xp": skill_levels(kv.get("xpAward")),
            "autoLearn": {"all": skill_levels(kv.get("AutoLearnAll")), "any": skill_levels(kv.get("AutoLearnAny"))},
            "research": {
                "mode": "cannot" if "CannotBeResearched" in tags else ("always" if "CanAlwaysBeResearched" in tags else "normal"),
                "level": number(kv["ResearchSkillLevel"]) if kv.get("ResearchSkillLevel") else None,
                "any": split_list(kv.get("ResearchAny")),
                "all": split_list(kv.get("ResearchAll")),
                "items": [],
                "fromOutput": [],
            },
            "literature": [],
            "meta": strip_base(kv["MetaRecipe"]) if kv.get("MetaRecipe") else None,
            "_metaRaw": kv.get("MetaRecipe"),
            "inputs": inputs,
            "outputs": outputs,
        }

    profs = {}
    traits = {}
    for root in roots:
        for b in root.walk():
            w = b.words
            if w[:1] == ["character_profession_definition"]:
                k = b.kv
                profs[strip_base(" ".join(w[1:]))] = {
                    "uiName": k.get("UIName", ""),
                    "cost": int(float(k.get("Cost", 0) or 0)),
                    "xp": skill_levels(k.get("XPBoosts"), "="),
                    "traits": [strip_base(x) for x in split_list(k.get("GrantedTraits"))],
                    "recipes": split_list(k.get("GrantedRecipes")),
                }
            elif w[:1] == ["character_trait_definition"]:
                k = b.kv
                traits[strip_base(" ".join(w[1:]))] = {
                    "uiName": k.get("UIName", ""),
                    "uiDesc": k.get("UIDescription", ""),
                    "cost": int(float(k.get("Cost", 0) or 0)),
                    "profOnly": k.get("IsProfessionTrait", "false").lower() == "true",
                    "mpDisabled": k.get("DisabledInMultiplayer", "false").lower() == "true",
                    "xp": skill_levels(k.get("XPBoosts"), "="),
                    "recipes": split_list(k.get("GrantedRecipes")),
                    "traits": [strip_base(x) for x in split_list(k.get("GrantedTraits"))],
                    "excludes": [strip_base(x) for x in split_list(k.get("MutuallyExclusiveTraits"))],
                }

    return {"items": items, "tag_members": tag_members, "recipes": recipes, "profs": profs,
            "traits": traits, "files": files}
