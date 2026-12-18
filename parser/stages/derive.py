"""Derive stage: assemble core.json from the other stages (SCHEMA.md, core.json).

Adds the derived indexes (research items, research from output, literature), chooses which items
ship, computes obtain flags C and G, and runs the mapper key checks for the report.
"""
from __future__ import annotations

from typing import Any

from common import Report, split_list
from stages.books import trains as book_trains

OBTAIN_ORDER = "CLFGAS"


def _trait_icon(trait_id: str) -> str:
    """The icon texture the game draws for a trait (CharacterTraitDefinition.java): media/ui/Traits/trait_<id>.png,
    the id lowercased, found in the texture packs by its bare name first. The game falls back to trait_generic."""
    return "trait_" + trait_id.lower()


def _icon(kv: dict[str, Any]) -> str | None:
    """The icon texture the game draws for the item (Item.java): "Item_" + Icon, or with no Icon the first of
    IconsForTexture. Whether the texture exists is the icons stage's business (parser/icons.py)."""
    icon = (kv.get("Icon") or "").strip()
    if icon:
        return "Item_" + icon.replace(".png", "")
    first = split_list(kv.get("IconsForTexture"))
    return "Item_" + first[0] if first else None


def _accepted_by(inp: dict[str, Any], tag_members: dict[str, list[str]]) -> set[str]:
    if inp["kind"] == "item":
        return set(inp["ids"])
    if inp["kind"] == "tag":
        return {i for t in inp["tags"] for i in tag_members.get(t, [])}
    return set()


def _mapper_checks(rid: str, r: dict[str, Any], tag_members: dict[str, list[str]], report: Report) -> None:
    for out in r["outputs"]:
        if out["kind"] != "mapped":
            continue
        name = out["mapper"]
        keyed = [i for i in r["inputs"] if name in i.get("mappers", [])]
        if not keyed:
            report.add("mapper_unkeyed", {"recipe": rid, "mapper": name})
            continue
        accepted: set[str] = set()
        for i in keyed:
            accepted |= _accepted_by(i, tag_members)
        pair_inputs = {p["input"] for p in out["pairs"]}
        if out["default"] is None:
            missing = sorted(accepted - pair_inputs)
            if missing:
                report.add("mapper_accepted_without_pair", {"recipe": rid, "mapper": name, "ids": missing})
        stray = sorted(pair_inputs - accepted)
        if stray:
            report.add("mapper_pair_not_accepted", {"recipe": rid, "mapper": name, "inputs": stray})


def run(scripts: dict[str, Any], farming: dict[str, Any], sources: dict[str, Any], skill_books: dict[str, Any],
        report: Report) -> dict[str, Any]:
    items_raw: dict[str, Any] = scripts["items"]
    tag_members: dict[str, list[str]] = scripts["tag_members"]
    recipes: dict[str, Any] = scripts["recipes"]
    crops: dict[str, Any] = farming["crops"]

    # Research and literature indexes from item definitions (per variant id, never merged).
    researches: dict[str, list[str]] = {}
    teaches: dict[str, list[str]] = {}
    research_by_recipe: dict[str, set[str]] = {}
    learned_by_recipe: dict[str, set[str]] = {}
    for iid, it in items_raw.items():
        researches[iid] = split_list(it["kv"].get("Researchablerecipes"))
        teaches[iid] = split_list(it["kv"].get("LearnedRecipes"))
        for rec in researches[iid]:
            research_by_recipe.setdefault(rec, set()).add(iid)
        for rec in teaches[iid]:
            learned_by_recipe.setdefault(rec, set()).add(iid)

    made: set[str] = set()
    used_tags: set[str] = set()
    refs: dict[str, str] = {}  # item id -> first place it was referenced (for the unresolved report)

    def ref(iid: str, where: str) -> None:
        refs.setdefault(iid, where)

    for rid, r in recipes.items():
        books = set(learned_by_recipe.get(rid, ()))
        if r["_metaRaw"]:
            books |= learned_by_recipe.get(r["_metaRaw"], set())
        r["literature"] = sorted(books)
        r["research"]["items"] = sorted(research_by_recipe.get(rid, ()))
        outs: set[str] = set()
        for o in r["outputs"]:
            if o["kind"] == "item":
                outs.add(o["id"])
            elif o["kind"] == "mapped":
                outs |= {p["output"] for p in o["pairs"]}
                if o["default"]:
                    outs.add(o["default"])
                for p in o["pairs"]:
                    ref(p["input"], f"recipe {rid} mapper {o['mapper']}")
        made |= outs
        r["research"]["fromOutput"] = [] if r["research"]["mode"] == "cannot" else sorted(outs)
        for iid in outs | set(r["literature"]) | set(r["research"]["items"]):
            ref(iid, f"recipe {rid}")
        for i in r["inputs"]:
            if i["kind"] == "item":
                for iid in i["ids"]:
                    if iid != "*":
                        ref(iid, f"recipe {rid} input")
            elif i["kind"] == "tag":
                used_tags |= set(i["tags"])
        _mapper_checks(rid, r, tag_members, report)

    for t in used_tags:
        for iid in tag_members.get(t, []):
            ref(iid, f"tag {t}")
        if t not in tag_members:
            report.add("empty_tags", {"tag": t})

    farmable: set[str] = set()
    for cid, c in crops.items():
        c["literature"] = sorted(learned_by_recipe.get(c["recipe"], ()))
        if c["produce"]:
            farmable.add(c["produce"])
            ref(c["produce"], f"crop {cid}")
        for iid in c["seeds"] + c["literature"]:
            ref(iid, f"crop {cid}")

    # Items that ship: every item a script defines, whether or not a recipe uses it (Rob, Dec 6, 2026:
    # Items and recipes lists all items). References to ids no script defines are reported, not shipped.
    for iid, where in sorted(refs.items()):
        if iid not in items_raw:
            report.add("unresolved_items", {"id": iid, "first_seen": where})
    flags: dict[str, set[str]] = sources["flags"]
    items: dict[str, Any] = {}
    for iid in sorted(items_raw):
        it = items_raw[iid]
        ob = set(flags.get(iid, set()))
        if iid in made:
            ob.add("C")
        if iid in farmable:
            ob.add("G")
        items[iid] = {
            "cat": it["kv"].get("DisplayCategory", ""),
            "type": it["kv"].get("ItemType", ""),
            "tags": sorted({t.lower() for t in split_list(it["kv"].get("Tags"))}),
            "obtain": [f for f in OBTAIN_ORDER if f in ob],
            "researches": researches.get(iid, []),
            "teaches": teaches.get(iid, []),
            "file": it["file"],
            "icon": _icon(it["kv"]),
            "trains": book_trains(it["kv"], skill_books["books"]),
        }

    tags = {t: {"items": sorted(set(tag_members.get(t, [])))} for t in sorted(used_tags)}

    skills: set[str] = set()
    for r in recipes.values():
        for s, _ in r["skills"] + r["xp"] + r["autoLearn"]["all"] + r["autoLearn"]["any"]:
            skills.add(s)
        skills |= set(r["research"]["any"]) | set(r["research"]["all"])
    for p in list(scripts["profs"].values()) + list(scripts["traits"].values()):
        for s, _ in p["xp"]:
            skills.add(s)

    core_recipes = {rid: {k: v for k, v in r.items() if not k.startswith("_")} for rid, r in recipes.items()}
    profs = {k: {f: v[f] for f in ("cost", "xp", "traits", "recipes")} for k, v in scripts["profs"].items()}
    traits = {k: {**{f: v[f] for f in ("cost", "profOnly", "mpDisabled", "xp", "recipes", "traits", "excludes")}, "icon": _trait_icon(k)}
              for k, v in scripts["traits"].items()}

    # Counts for the report.
    kinds: dict[str, dict[str, int]] = {}
    for rid, r in core_recipes.items():
        ks = sorted({o["kind"] for o in r["outputs"]}) or ["none"]
        key = "+".join(ks)
        bucket = kinds.setdefault(key, {"learnable": 0, "not_learnable": 0})
        bucket["learnable" if r["learn"] else "not_learnable"] += 1
        for o in r["outputs"]:
            if o["kind"] == "unknown":
                report.add("unknown_outputs", {"recipe": rid, "reason": o["reason"], "detail": o["detail"]})
    report.counts["outputs_by_kind"] = kinds
    report.counts["recipes"] = len(core_recipes)
    report.counts["items"] = len(items)
    report.counts["tags"] = len(tags)

    return {
        "items": items,
        "recipes": core_recipes,
        "tags": tags,
        "skills": sorted(skills),
        "profs": profs,
        "traits": traits,
        "crops": crops,
        # for the packs stage
        "_profs_raw": scripts["profs"],
        "_traits_raw": scripts["traits"],
    }

