#!/usr/bin/env python3
"""Compare v1's data with v2's, field by field (TESTING.md, PLAN.md Phase 1 exit).

    python tools/data-diff.py <v1 almanac.json> <v1 sources.json> [data dir]

Every difference is either an expected correction (listed below, with the reason) or unexpected.
Exits 1 if any difference is unexpected.
"""
from __future__ import annotations

import json
import os
import sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Expected corrections: (area, kind) -> reason. Keep this list current; it is the record of
# where v2 knowingly differs from v1.
CORRECTIONS = {
    ("recipe.outputs", "added_mapped"): "v1 dropped mapper outputs (D12)",
    ("recipe.outputs", "added_build"): "v1 gave builds no output kind (D12)",
    ("recipe.outputs", "added_unknown"): "v1 showed no output where the result is decided in Lua (D12)",
    ("recipe.outputs", "added_variable"): "v1 dropped `item variable[a:b]` output lines (SCHEMA.md, Inputs)",
    ("recipe.inputs", "added_variable"): "v1 dropped `item variable[a:b]` input lines (SCHEMA.md, Inputs)",
    ("recipe.inputs", "added_fluid_category"): "v1 dropped `-fluid N categories[...]` input lines",
    ("recipe.fromOutput", "added_from_mapper"): "research from output now includes mapper outputs (D12)",
    ("recipe.fromOutput", "added_from_variable"): "research from output now includes variable-quantity outputs",
    ("item.obtain", "added_craftable"): "items made only through a mapper or variable-quantity output now count as craftable (D12)",
    ("item", "v1_unresolved"): "v1 listed ids that no script defines; v2 reports them instead of shipping them",
}


def bare(x: str) -> str:
    return x.split(".", 1)[-1]


def full(x: str) -> str:
    x = x.split(":", 1)[-1] if x[:1].isdigit() and ":" in x else x
    return x if "." in x or x == "*" else "Base." + x


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    v1 = json.load(open(argv[0], encoding="utf-8"))
    v1src = json.load(open(argv[1], encoding="utf-8"))
    data = argv[2] if len(argv) > 2 else os.path.join(ROOT, "data")
    core = json.load(open(os.path.join(data, "core.json"), encoding="utf-8"))
    en = json.load(open(os.path.join(data, "lang", "en.json"), encoding="utf-8"))

    expected: Counter = Counter()
    unexpected: dict[str, list[str]] = defaultdict(list)

    def bad(area: str, msg: str) -> None:
        unexpected[area].append(msg)

    R = core["recipes"]
    v1ids = {r["id"] for r in v1["recipes"]}
    for x in sorted(v1ids - set(R)):
        bad("recipe.missing", x)
    for x in sorted(set(R) - v1ids):
        bad("recipe.extra", x)

    for r in v1["recipes"]:
        rid = r["id"]
        n = R.get(rid)
        if n is None:
            continue
        chk = [
            ("name", r["name"], en["rn"].get(rid)),
            ("kind", r["kind"].lower(), n["kind"]),
            ("cat", r["cat"], n["cat"]),
            ("learn", r["learn"], n["learn"]),
            ("skills", r["skill"], n["skills"]),
            ("autoLearn.any", r["any"], n["autoLearn"]["any"]),
            ("autoLearn.all", r["all"], n["autoLearn"]["all"]),
            ("research.level", float(r["rlvl"]) if r["rlvl"] else None, n["research"]["level"]),
            ("research.any", r["rany"], n["research"]["any"]),
            ("research.all", r["rall"], n["research"]["all"]),
            ("research.mode", {"": "normal", "Cannot": "cannot", "Always": "always"}[r["rtag"]], n["research"]["mode"]),
            ("research.items", sorted(full(x) for x in r["rItems"]), n["research"]["items"]),
            ("literature", sorted(full(x) for x in r["books"]), n["literature"]),
            ("meta", r["meta"] or None, n["meta"]),
            ("file", r["file"], n["file"]),
            ("time", float(r["time"]) if r["time"] else None, n["time"]),
            ("station", [s for s in r["station"].split(";") if s], n["station"]),
        ]
        for field, a, b in chk:
            if a != b:
                bad(f"recipe.{field}", f"{rid}: v1 {a!r} != v2 {b!r}")

        # Inputs: every v1 input must appear in v2, in order; v2 may add only the corrected kinds.
        v2in = list(n["inputs"])
        v1in_conv = []
        for c in r["in"]:
            if c["t"] == "fluid":
                v1in_conv.append(("fluid", float(c["n"]), tuple(c["ids"])))
            else:
                v1in_conv.append((c["t"], float(c["n"]), tuple(full(i) if c["t"] == "item" else i.lower() for i in c["ids"]),
                                  {"": "use"}.get(c["mode"], c["mode"]), tuple(c["flags"])))
        v2in_conv, added = [], []
        for i in v2in:
            if i["kind"] == "fluid":
                if i["categories"]:
                    added.append("added_fluid_category")
                    continue
                v2in_conv.append(("fluid", float(i["amount"]), tuple(i["fluids"])))
            else:
                if isinstance(i["qty"], dict):
                    added.append("added_variable")
                    continue
                v2in_conv.append((i["kind"], float(i["qty"]), tuple(i["ids"] if i["kind"] == "item" else i["tags"]),
                                  i["mode"], tuple(i["flags"])))
        if v1in_conv != v2in_conv:
            bad("recipe.inputs", f"{rid}: v1 {v1in_conv} != v2 {v2in_conv}")
        for a in added:
            expected[("recipe.inputs", a)] += 1

        # Outputs.
        v1out = [(float(q), full(i)) for q, i in r["out"]]
        v2items = [(float(o["qty"]), o["id"]) for o in n["outputs"] if o["kind"] == "item" and not isinstance(o["qty"], dict)]
        if v1out != v2items:
            bad("recipe.outputs", f"{rid}: v1 {v1out} != v2 item outputs {v2items}")
        for o in n["outputs"]:
            if o["kind"] in ("mapped", "build", "unknown"):
                expected[("recipe.outputs", f"added_{o['kind']}")] += 1
            elif isinstance(o["qty"], dict):
                expected[("recipe.outputs", "added_variable")] += 1

        # Research from output: v1's list must be kept; additions must come from corrected outputs.
        v1ro = {full(x) for x in r["rOut"]}
        v2ro = set(n["research"]["fromOutput"])
        if not v1ro <= v2ro:
            bad("recipe.fromOutput", f"{rid}: v2 lost {sorted(v1ro - v2ro)}")
        mapped_outs = {p["output"] for o in n["outputs"] if o["kind"] == "mapped" for p in o["pairs"]} | \
                      {o["default"] for o in n["outputs"] if o["kind"] == "mapped" and o["default"]}
        var_outs = {o["id"] for o in n["outputs"] if o["kind"] == "item" and isinstance(o["qty"], dict)}
        for x in v2ro - v1ro:
            if x in mapped_outs:
                expected[("recipe.fromOutput", "added_from_mapper")] += 1
            elif x in var_outs:
                expected[("recipe.fromOutput", "added_from_variable")] += 1
            else:
                bad("recipe.fromOutput", f"{rid}: unexplained addition {x}")

    # Professions and traits.
    P = core["profs"]
    for p in v1["profs"]:
        n = P.get(p["id"])
        if n is None:
            bad("prof.missing", p["id"])
            continue
        for field, a, b in [("name", p["name"], en["pf"].get(p["id"])), ("cost", p["cost"], n["cost"]),
                            ("xp", p["xp"], n["xp"]), ("traits", p["traits"], n["traits"]),
                            ("recipes", p["recipes"], n["recipes"])]:
            if a != b:
                bad(f"prof.{field}", f"{p['id']}: v1 {a!r} != v2 {b!r}")
    Tr = core["traits"]
    for t in v1["traits"]:
        n = Tr.get(t["id"])
        if n is None:
            bad("trait.missing", t["id"])
            continue
        for field, a, b in [("name", [t["name"], t["desc"]], en["tr"].get(t["id"])), ("cost", t["cost"], n["cost"]),
                            ("profOnly", t["prof"], n["profOnly"]), ("mpDisabled", t["mp_off"], n["mpDisabled"]),
                            ("xp", t["xp"], n["xp"]), ("recipes", t["recipes"], n["recipes"]),
                            ("excludes", t["excl"], n["excludes"])]:
            if a != b:
                bad(f"trait.{field}", f"{t['id']}: v1 {a!r} != v2 {b!r}")

    # Crops.
    C = core["crops"]
    for c in v1["crops"]:
        n = C.get(c["id"])
        if n is None:
            bad("crop.missing", c["id"])
            continue
        seeds = [en["it"].get(s, s) for s in n["seeds"]]
        for field, a, b in [("name", c["name"], en["cr"].get(c["id"])), ("sow", c["sow"], n["sow"]),
                            ("best", c["best"], n["best"]), ("risk", c["risk"], n["risk"]), ("bad", c["bad"], n["bad"]),
                            ("hours", c["hours"], n["hours"]), ("cold", c["cold"], n["cold"]),
                            ("produce", full(c["veg"]) if c["veg"] else "", n["produce"]),
                            ("seeds", c["seeds"], seeds), ("literature", sorted(full(b) for b in c["books"]), n["literature"])]:
            if a != b:
                bad(f"crop.{field}", f"{c['id']}: v1 {a!r} != v2 {b!r}")

    # Items: v1 names, and obtain flags (minus C/G, which v1 computed in its build step).
    I = core["items"]
    for k, name in v1["items"].items():
        iid = full(k)
        if iid not in I:
            expected[("item", "v1_unresolved")] += 1
            continue
        if en["it"].get(iid) != name:
            bad("item.name", f"{iid}: v1 {name!r} != v2 {en['it'].get(iid)!r}")
    for iid, it in I.items():
        a = "".join(sorted(v1src.get(iid, "")))
        b = "".join(sorted(f for f in it["obtain"] if f in "LFAS"))
        if a != b:
            bad("item.obtain", f"{iid}: v1 {a!r} != v2 {b!r}")

    # Craftable (C): v1's page computed it from recipe outputs. v2 may add only items made by corrected outputs.
    v1made = {full(i) for r in v1["recipes"] for _, i in r["out"]}
    corrected: set[str] = set()
    for n in R.values():
        for o in n["outputs"]:
            if o["kind"] == "mapped":
                corrected |= {p["output"] for p in o["pairs"]} | ({o["default"]} if o["default"] else set())
            elif o["kind"] == "item" and isinstance(o["qty"], dict):
                corrected.add(o["id"])
    for iid, it in I.items():
        if "C" in it["obtain"] and iid not in v1made:
            if iid in corrected:
                expected[("item.obtain", "added_craftable")] += 1
            else:
                bad("item.obtain", f"{iid}: craftable in v2 with no corrected output that makes it")
        elif "C" not in it["obtain"] and iid in v1made:
            bad("item.obtain", f"{iid}: craftable in v1, not in v2")

    # Tags and skills.
    T = core["tags"]
    for t, info in v1["tags"].items():
        n = T.get(t)
        if n is None:
            bad("tag.missing", t)
            continue
        if info["name"] != en["tg"].get(t):
            bad("tag.name", f"{t}: v1 {info['name']!r} != v2 {en['tg'].get(t)!r}")
        lost = [x for x in (full(i) for i in info["ik"]) if x not in n["items"]]
        if lost:
            bad("tag.items", f"{t}: v2 lost {lost}")
        if len(n["items"]) != len(set(full(i) for i in info["ik"])) + info["more"] and len(info["ik"]) < 40:
            bad("tag.items", f"{t}: member count v1 {len(info['ik']) + info['more']} != v2 {len(n['items'])}")
    for s, name in v1["skills"].items():
        if s not in core["skills"]:
            bad("skill.missing", s)
        elif en["sk"].get(s) != name:
            bad("skill.name", f"{s}: v1 {name!r} != v2 {en['sk'].get(s)!r}")

    print("Expected corrections:")
    for (area, kind), cnt in sorted(expected.items()):
        print(f"  {area} {kind}: {cnt}  ({CORRECTIONS[(area, kind)]})")
    total = sum(len(v) for v in unexpected.values())
    print(f"\nUnexpected differences: {total}")
    for area in sorted(unexpected):
        rows = unexpected[area]
        print(f"  {area}: {len(rows)}")
        for row in rows[:5]:
            print(f"    {row}")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
