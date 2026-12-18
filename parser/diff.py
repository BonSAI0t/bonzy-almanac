#!/usr/bin/env python3
"""Changelog stage: previous data vs data/ -> data/changes/<game_build>.json (DATA.md, Changelog; SCHEMA.md).

    python parser/diff.py --from <dir>                                  previous data/ (core.json, meta.json, lang/)
    python parser/diff.py --from-v1 <almanac.json> <sources.json>       v1's Nov 27, 2026 baseline

Compares by id, field by field. `change` is the core.json field path. Hand-written `notes` in an
existing changes file are kept. Output is sorted, so a re-run with the same inputs is byte-identical.
"""
from __future__ import annotations

import argparse
import glob
import importlib.util
import json
import os
import shutil
import sys
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import schema  # noqa: E402
from common import number  # noqa: E402

# v1's data was read from the same game files as the committed 42.22.2 baseline.
V1_BASELINE = {"game_build": "42.22.2", "parsed_at": "2026-11-27"}

RECIPE_FIELDS = ("kind", "cat", "learn", "skills", "autoLearn.all", "autoLearn.any", "research.mode",
                 "research.level", "research.any", "research.all", "research.items", "research.fromOutput",
                 "literature", "meta", "station", "time", "inputs", "outputs")
# Per kind: (core.json section, fields compared, fields v1's data can express).
KINDS: dict[str, tuple[str, tuple[str, ...], tuple[str, ...]]] = {
    "recipe": ("recipes", RECIPE_FIELDS, RECIPE_FIELDS),
    "item": ("items", ("cat", "type", "tags", "obtain"), ("obtain",)),
    "prof": ("profs", ("cost", "xp", "traits", "recipes"), ("cost", "xp", "traits", "recipes")),
    "trait": ("traits", ("cost", "profOnly", "mpDisabled", "xp", "recipes", "traits", "excludes"),
              ("cost", "profOnly", "mpDisabled", "xp", "recipes", "excludes")),
    "crop": ("crops", ("recipe", "produce", "seeds", "literature", "sow", "best", "risk", "bad", "hours", "cold"),
             ("produce", "literature", "sow", "best", "risk", "bad", "hours", "cold")),
}
OBTAIN_FACT = {"L": "loot", "F": "forage", "S": "fish", "A": "animal"}


# ---- loading ---------------------------------------------------------------------------------

def _read(path: str) -> Any:
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_dir(d: str) -> dict[str, Any]:
    """A v2 dataset: core.json, meta.json and lang/<code>.json."""
    lang = {os.path.splitext(os.path.basename(p))[0]: _read(p)
            for p in sorted(glob.glob(os.path.join(d, "lang", "*.json")))}
    return {"core": _read(os.path.join(d, "core.json")), "meta": _read(os.path.join(d, "meta.json")), "lang": lang}


def _full(x: str) -> str:
    x = x.split(":", 1)[-1] if x[:1].isdigit() and ":" in x else x
    return x if "." in x or x == "*" else "Base." + x


def lift_v1(v1: dict[str, Any], src: dict[str, str], packs: dict[str, Any]) -> dict[str, Any]:
    """v1's almanac.json and sources.json in v2's shape, holding only what v1's data can express.

    Sub-fields v1 never had (`mappers`, output `flags`, fluid `mode` and `flags`) get their empty
    defaults here and are ignored when comparing against this baseline.
    """
    recipes: dict[str, Any] = {}
    made: set[str] = set()
    for r in v1["recipes"]:
        inputs: list[dict[str, Any]] = []
        for c in r["in"]:
            if c["t"] == "fluid":
                inputs.append({"kind": "fluid", "amount": number(str(c["n"])), "fluids": list(c["ids"]),
                               "categories": [], "mode": "use", "flags": []})
            elif c["t"] == "item":
                inputs.append({"kind": "item", "qty": number(str(c["n"])), "ids": [_full(i) for i in c["ids"]],
                               "mode": c["mode"] or "use", "flags": list(c["flags"]), "mappers": []})
            else:
                inputs.append({"kind": "tag", "qty": number(str(c["n"])), "tags": [i.lower() for i in c["ids"]],
                               "mode": c["mode"] or "use", "flags": list(c["flags"]), "mappers": []})
        outputs = [{"kind": "item", "id": _full(i), "qty": number(str(q)), "flags": []} for q, i in r["out"]]
        made |= {o["id"] for o in outputs}
        recipes[r["id"]] = {
            "kind": r["kind"].lower(), "cat": r["cat"], "file": r["file"],
            "time": number(str(r["time"])) if r["time"] else None,
            "station": [s for s in r["station"].split(";") if s], "learn": r["learn"], "skills": r["skill"],
            "autoLearn": {"all": r["all"], "any": r["any"]},
            "research": {"mode": {"": "normal", "Cannot": "cannot", "Always": "always"}[r["rtag"]],
                         "level": number(str(r["rlvl"])) if r["rlvl"] else None, "any": r["rany"], "all": r["rall"],
                         "items": sorted(_full(x) for x in r["rItems"]),
                         "fromOutput": sorted(_full(x) for x in r["rOut"])},
            "literature": sorted(_full(x) for x in r["books"]), "meta": r["meta"] or None,
            "inputs": inputs, "outputs": outputs,
        }
    profs = {p["id"]: {"cost": p["cost"], "xp": p["xp"], "traits": p["traits"], "recipes": p["recipes"]}
             for p in v1["profs"]}
    traits = {t["id"]: {"cost": t["cost"], "profOnly": t["prof"], "mpDisabled": t["mp_off"], "xp": t["xp"],
                        "recipes": t["recipes"], "excludes": t["excl"]} for t in v1["traits"]}
    crops = {c["id"]: {"produce": _full(c["veg"]) if c["veg"] else "", "literature": sorted(_full(b) for b in c["books"]),
                       "sow": c["sow"], "best": c["best"], "risk": c["risk"], "bad": c["bad"], "hours": c["hours"],
                       "cold": c["cold"]} for c in v1["crops"]}
    farmable = {c["produce"] for c in crops.values() if c["produce"]}
    # v1 computed C (craftable) and G (farmable) in the page from recipe outputs and crop produce.
    items: dict[str, Any] = {}
    for iid in sorted({_full(k) for k in v1["items"]} | set(src) | made | farmable):
        flags = set(src.get(iid, "")) | ({"C"} if iid in made else set()) | ({"G"} if iid in farmable else set())
        items[iid] = {"obtain": [f for f in "CLFGAS" if f in flags]}

    lang: dict[str, Any] = {}
    for code, pack in packs.items():
        lang[code] = {k: ({_full(i): n for i, n in v.items()} if k == "it" else v)
                      for k, v in pack.items() if k != "ui" and isinstance(v, dict)}
    lang["en"] = {
        "rn": {r["id"]: r["name"] for r in v1["recipes"]},
        "it": {_full(k): n for k, n in v1["items"].items()},
        "sk": dict(v1["skills"]),
        "pf": {p["id"]: p["name"] for p in v1["profs"]},
        "tr": {t["id"]: [t["name"], t["desc"]] for t in v1["traits"]},
        "cr": {c["id"]: c["name"] for c in v1["crops"]},
        "tg": {t: info["name"] for t, info in v1["tags"].items()},
    }
    core = {"recipes": recipes, "items": items, "profs": profs, "traits": traits, "crops": crops}
    return {"core": core, "meta": dict(V1_BASELINE), "lang": lang}


# ---- comparing -------------------------------------------------------------------------------

def _get(rec: dict[str, Any], path: str) -> Any:
    v: Any = rec
    for part in path.split("."):
        v = v[part]
    return v


def _v1_view(field: str, value: Any) -> Any:
    """The part of an inputs/outputs list that v1's data could express."""
    if field == "inputs":
        drop = {"fluid": ("mode", "flags")}
        return [{k: v for k, v in i.items() if k != "mappers" and k not in drop.get(i["kind"], ())} for i in value]
    if field == "outputs":
        return [{k: v for k, v in o.items() if k != "flags"} for o in value]
    return value


def _signature(r: dict[str, Any], with_inputs: bool) -> str:
    outs = [{**o, "object": ""} if o["kind"] == "build" else o for o in r["outputs"]]
    return json.dumps([r["kind"], r["inputs"] if with_inputs else None, outs], sort_keys=True)


def _unique_matches(removed: dict[str, str], added: dict[str, str]) -> list[tuple[str, str]]:
    """Pairs (old id, new id) whose signature occurs exactly once on each side."""
    by_old: dict[str, list[str]] = {}
    by_new: dict[str, list[str]] = {}
    for rid, sig in removed.items():
        by_old.setdefault(sig, []).append(rid)
    for rid, sig in added.items():
        by_new.setdefault(sig, []).append(rid)
    return sorted((ids[0], by_new[sig][0]) for sig, ids in by_old.items()
                  if len(ids) == 1 and len(by_new.get(sig, [])) == 1)


def verify_ids(kind: str, sid: str, field: str, before: Any, after: Any, record: dict[str, Any] | None) -> list[str]:
    """Fact ids (SCHEMA.md, Fact ids) that check the new value of a changed field."""
    if record is None or after is None:
        return []
    if kind == "item":
        if field != "obtain":
            return []
        return [f"item:{sid}#{OBTAIN_FACT[f]}" for f in after if f in OBTAIN_FACT and f not in (before or [])]
    if kind != "recipe":
        return []
    pre = f"recipe:{sid}#"
    level = [pre + "research_level", pre + "research_level_inventive"]
    if field in ("autoLearn.all", "autoLearn.any"):
        return [pre + "auto_learn"] + ([] if record["skills"] else level)  # no craft skill: the level uses auto-learn
    if field in ("skills", "research.level", "research.mode"):
        return level
    if field == "research.items":
        return [f"{pre}research_item:{i}" for i in after if i not in (before or [])]
    if field == "research.fromOutput":
        return [f"{pre}research_from_output:{i}" for i in after if i not in (before or [])]
    if field == "inputs":
        return [pre + "inputs"]
    if field == "outputs":
        old = before or []
        out: list[str] = []
        if [o for o in after if o["kind"] == "item"] != [o for o in old if o["kind"] == "item"]:
            out.append(pre + "outputs")
        old_pairs = {(o["mapper"], p["input"], p["output"]) for o in old if o["kind"] == "mapped" for p in o["pairs"]}
        for o in after:
            if o["kind"] == "mapped":
                out += [f"{pre}mapper:{o['mapper']}:{p['input']}" for p in o["pairs"]
                        if (o["mapper"], p["input"], p["output"]) not in old_pairs]
            elif o["kind"] == "build" and o not in old:
                out.append(pre + "build_object")
        return out
    return []


def _translation_counts(old: dict[str, Any], new: dict[str, Any]) -> dict[str, int]:
    """Per language: names of things present on both sides whose text changed. Counted, not listed."""
    counts: dict[str, int] = {}
    for code in sorted(set(old) & set(new)):
        n = 0
        for section, names in new[code].items():
            before = old[code].get(section)
            if isinstance(names, dict) and isinstance(before, dict):
                n += sum(1 for k, v in names.items() if k in before and before[k] != v)
        if n:
            counts[code] = n
    return counts


def diff(old: dict[str, Any], new: dict[str, Any], v1: bool = False) -> dict[str, Any]:
    """The changes document for `old` -> `new` (two v2 datasets, or a lifted v1 baseline with v1=True)."""
    om, nm = old["meta"], new["meta"]
    same_files = v1 or all(om.get("inputs", {}).get(k) == nm["inputs"][k] for k in ("scripts", "lua"))
    source = "parser" if same_files else "game"
    changes: list[dict[str, Any]] = []
    summary: dict[str, Any] = {}

    def entry(kind: str, sid: str, change: str, before: Any, after: Any, record: dict[str, Any] | None = None) -> None:
        changes.append({"kind": kind, "id": sid, "change": change, "source": source, "before": before,
                        "after": after, "verify": verify_ids(kind, sid, change, before, after, record)})

    for kind, (section, fields_v2, fields_v1) in KINDS.items():
        fields = fields_v1 if v1 else fields_v2
        O, N = old["core"].get(section, {}), new["core"][section]
        removed, added = set(O) - set(N), set(N) - set(O)
        pairs = [(x, x) for x in sorted(set(O) & set(N))]
        counts = {"added": 0, "removed": 0, "renamed": 0, "changed": 0}
        if kind == "recipe":
            renames = _unique_matches({x: _signature(O[x], True) for x in removed},
                                      {x: _signature(N[x], True) for x in added})
            for a, b in renames:
                entry(kind, a, "renamed", a, b)
                removed.discard(a)
                added.discard(b)
            pairs += renames
            counts["renamed"] = len(renames)
            # Same outputs, different inputs: reported, never claimed.
            real = lambda r: any(o["kind"] in ("item", "mapped") for o in r["outputs"])  # noqa: E731
            for a, b in _unique_matches({x: _signature(O[x], False) for x in removed if real(O[x])},
                                        {x: _signature(N[x], False) for x in added if real(N[x])}):
                entry(kind, a, "possiblyRenamed", a, b)
        if kind == "item" and v1:
            # v1 listed a different set of items; that is shape, not a change. An item v1 never
            # listed had no how-to-get marker there, so it is compared as an item with none.
            O = {**O, **{x: {"obtain": []} for x in added}}
            pairs = [(x, x) for x in sorted(set(N) - removed)]
            removed, added = set(), set()
        for x in sorted(removed):
            entry(kind, x, "removed", O[x], None)
        for x in sorted(added):
            entry(kind, x, "added", None, None)
        counts["removed"], counts["added"] = len(removed), len(added)
        for a, b in pairs:
            hit = False
            for f in fields:
                if not v1 and f.split(".")[0] not in O[a]:
                    continue  # a field the older data didn't have yet is new data, not a change
                before, after = _get(O[a], f), _get(N[b], f)
                if (_v1_view(f, before) != _v1_view(f, after)) if v1 else (before != after):
                    entry(kind, b, f, before, after, N[b])
                    hit = True
            counts["changed"] += hit
        summary[section] = counts

    changes.sort(key=lambda c: (c["kind"], c["id"], c["change"]))
    summary["translations"] = _translation_counts(old["lang"], new["lang"])
    summary["sources"] = {s: sum(1 for c in changes if c["source"] == s) for s in ("game", "parser")}
    stamp = lambda m: {"game_build": m["game_build"], "parsed_at": m["parsed_at"]}  # noqa: E731
    return {"schema": schema.SCHEMA_VERSION, "baseline": "v1" if v1 else "v2", "from": stamp(om), "to": stamp(nm),
            "summary": summary, "changes": changes, "notes": []}


# ---- the v1 corrections guard ----------------------------------------------------------------

def load_corrections() -> dict[tuple[str, str], str]:
    spec = importlib.util.spec_from_file_location("data_diff", os.path.join(ROOT, "tools", "data-diff.py"))
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.CORRECTIONS


def classify_v1(doc: dict[str, Any], core: dict[str, Any], corrections: dict[tuple[str, str], str]
                ) -> tuple[dict[tuple[str, str], int], list[str]]:
    """Every difference from v1 must be a listed correction (tools/data-diff.py). Returns (counts, errors)."""
    counts: dict[tuple[str, str], int] = {}
    errors: list[str] = []

    def hit(key: tuple[str, str], where: str) -> None:
        if key in corrections:
            counts[key] = counts.get(key, 0) + 1
        else:
            errors.append(f"{where}: {key} is not a listed correction")

    for c in doc["changes"]:
        where = f"{c['kind']}:{c['id']} {c['change']}"
        before, after = c["before"], c["after"]
        if c["kind"] == "recipe" and c["change"] in ("inputs", "outputs"):
            b, a = _v1_view(c["change"], before), _v1_view(c["change"], after)
            if [x for x in b if x not in a]:
                errors.append(f"{where}: v2 lost {[x for x in b if x not in a]}")
            for x in (x for x in a if x not in b):
                if c["change"] == "outputs" and x["kind"] != "item":
                    hit(("recipe.outputs", f"added_{x['kind']}"), where)
                elif x["kind"] == "fluid":
                    hit(("recipe.inputs", "added_fluid_category" if x["categories"] else "added_fluid"), where)
                elif isinstance(x["qty"], dict):
                    hit((f"recipe.{c['change']}", "added_variable"), where)
                else:
                    errors.append(f"{where}: unexplained addition {x}")
        elif c["kind"] == "recipe" and c["change"] == "research.fromOutput":
            outs = core["recipes"][c["id"]]["outputs"]
            mapped = {p["output"] for o in outs if o["kind"] == "mapped" for p in o["pairs"]} | \
                     {o["default"] for o in outs if o["kind"] == "mapped" and o["default"]}
            variable = {o["id"] for o in outs if o["kind"] == "item" and isinstance(o["qty"], dict)}
            if set(before) - set(after):
                errors.append(f"{where}: v2 lost {sorted(set(before) - set(after))}")
            for x in sorted(set(after) - set(before)):
                if x in mapped:
                    hit(("recipe.fromOutput", "added_from_mapper"), where)
                elif x in variable:
                    hit(("recipe.fromOutput", "added_from_variable"), where)
                else:
                    errors.append(f"{where}: unexplained addition {x}")
        elif c["kind"] == "item" and c["change"] == "obtain" and set(after) - set(before) == {"C"} \
                and not set(before) - set(after):
            hit(("item.obtain", "added_craftable"), where)
        else:
            errors.append(f"{where}: not a listed correction")
    return counts, errors


# ---- writing ---------------------------------------------------------------------------------

def changes_path(data_dir: str, game_build: str) -> str:
    return os.path.join(data_dir, "changes", f"{game_build}.json")


def write(path: str, doc: dict[str, Any]) -> None:
    """Sorted keys, one change per line. Keeps the `notes` of an existing file."""
    if os.path.exists(path):
        doc = {**doc, "notes": _read(path).get("notes", [])}
    compact = lambda v: json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(",", ":"))  # noqa: E731
    parts = []
    for key in sorted(doc):
        if key == "changes" and doc[key]:
            parts.append('"changes":[\n' + ",\n".join("  " + compact(c) for c in doc[key]) + "\n ]")
        else:
            parts.append(f"{compact(key)}:{compact(doc[key])}")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("{\n " + ",\n ".join(parts) + "\n}\n")


def from_v1(almanac: str, sources: str, lang_dir: str | None, data_dir: str) -> tuple[dict[str, Any], list[str]]:
    """The changes document against v1's baseline, and the guard's errors (empty when it passes)."""
    new = load_dir(data_dir)
    if new["meta"]["game_build"] != V1_BASELINE["game_build"]:
        return {}, [f"v1's baseline is game build {V1_BASELINE['game_build']}; data/ is {new['meta']['game_build']}"]
    lang_dir = lang_dir or os.path.join(os.path.dirname(almanac), "lang")
    packs = {os.path.splitext(os.path.basename(p))[0]: _read(p)
             for p in sorted(glob.glob(os.path.join(lang_dir, "*.json")))}
    doc = diff(lift_v1(_read(almanac), _read(sources), packs), new, v1=True)
    counts, errors = classify_v1(doc, new["core"], load_corrections())
    for (area, kind), n in sorted(counts.items()):
        print(f"  correction {area} {kind}: {n}")
    return doc, errors


# ---- called by run.py ------------------------------------------------------------------------

def snapshot(data_dir: str, prev_dir: str, game_build: str) -> None:
    """Copy the data about to be replaced to parser/out/prev/<game_build>/ (local, not committed)."""
    dest = os.path.join(prev_dir, game_build)
    shutil.rmtree(dest, ignore_errors=True)
    os.makedirs(dest)
    for name in ("core.json", "meta.json"):
        shutil.copy(os.path.join(data_dir, name), dest)
    shutil.copytree(os.path.join(data_dir, "lang"), os.path.join(dest, "lang"))


def refresh(data_dir: str, prev_dir: str, old_build: str | None, v1_paths: tuple[str | None, str | None]) -> str:
    """After a parse: write or refresh the changes file for the new build. Returns a line for the console.

    A new build is compared with the snapshot of the previous one. A re-parse of the same build is
    compared again with the file's original `from`, so the file always describes one step.
    """
    build = _read(os.path.join(data_dir, "meta.json"))["game_build"]
    path = changes_path(data_dir, build)
    if old_build is None:
        return "changelog: no previous data, nothing written"
    if old_build != build:
        base, v1 = os.path.join(prev_dir, old_build), False
    elif not os.path.exists(path):
        return f"changelog: no data/changes/{build}.json to refresh"
    else:
        existing = _read(path)
        v1 = existing["baseline"] == "v1"
        base = os.path.join(prev_dir, existing["from"]["game_build"])
    if v1:
        almanac, sources = v1_paths
        if not (almanac and sources and os.path.exists(almanac) and os.path.exists(sources)):
            return f"changelog: data/changes/{build}.json NOT refreshed; run parser/diff.py --from-v1"
        doc, errors = from_v1(almanac, sources, None, data_dir)
        if errors:
            sys.exit(f"changelog: {len(errors)} differences from v1 are not listed corrections; first: {errors[0]}")
    else:
        if not os.path.exists(os.path.join(base, "core.json")):
            return f"changelog: data/changes/{build}.json NOT refreshed; no snapshot at {base} (use parser/diff.py --from)"
        doc = diff(load_dir(base), load_dir(data_dir))
    write(path, doc)
    return f"changelog: data/changes/{build}.json, {len(doc['changes'])} changes"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--from", dest="base", metavar="DIR", help="previous data folder")
    g.add_argument("--from-v1", nargs=2, metavar=("ALMANAC", "SOURCES"), help="v1's almanac.json and sources.json")
    ap.add_argument("--v1-lang", default=None, help="v1's lang folder (default: beside almanac.json)")
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    a = ap.parse_args(argv)
    if a.from_v1:
        doc, errors = from_v1(a.from_v1[0], a.from_v1[1], a.v1_lang, a.data)
        if errors:
            for e in errors[:20]:
                print(e)
            print(f"{len(errors)} differences from v1 are not listed corrections (tools/data-diff.py); nothing written")
            return 1
    else:
        doc = diff(load_dir(a.base), load_dir(a.data))
    errs = schema.validate("Changes", doc)
    if errs:
        print(f"{len(errs)} schema errors; first: {errs[0]}")
        return 1
    path = changes_path(a.data, doc["to"]["game_build"])
    write(path, doc)
    print(f"{os.path.relpath(path, ROOT)}: {len(doc['changes'])} changes; summary {json.dumps(doc['summary'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
