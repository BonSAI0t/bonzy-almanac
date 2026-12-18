#!/usr/bin/env python3
"""Expected values for the lab's fact-check datasets (DATA.md, Dataset order; SCHEMA.md, Fact ids).

    python tools/lab-expected.py            # -> lab/expected/<game_build>.json

Lists every fact the research_rule and mapper_outputs datasets check, with the value the site claims for it,
computed by the ingest stage's own expected_value() from data/core.json, so the lab need not reimplement the
site's rules and ingest accepts exactly these values. Duplicate item definitions come from the last parse's
report (parser/out/report.json), which must be of the same build. Output is sorted and byte-stable.
"""
from __future__ import annotations

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "parser"))
sys.path.insert(0, os.path.join(ROOT, "parser", "stages"))

from lab import expected_value  # noqa: E402


def facts(core: dict, duplicates: dict[str, str]) -> dict[str, list[str]]:
    """Fact ids per dataset, in a stable order."""
    research: list[str] = []
    mapper: list[str] = []
    for rid in sorted(core["recipes"]):
        r = core["recipes"][rid]
        if r["learn"]:
            research += [f"recipe:{rid}#research_level", f"recipe:{rid}#research_level_inventive", f"recipe:{rid}#auto_learn"]
            research += [f"recipe:{rid}#research_item:{i}" for i in sorted(r["research"]["items"])]
            research += [f"recipe:{rid}#research_from_output:{i}" for i in sorted(r["research"]["fromOutput"])]
        for o in r["outputs"]:
            if o["kind"] == "mapped":
                mapper += [f"recipe:{rid}#mapper:{o['mapper']}:{p['input']}" for p in o["pairs"]]
        if r["kind"] == "build" and any(o["kind"] == "build" for o in r["outputs"]):
            mapper.append(f"recipe:{rid}#build_object")
    research += [f"item:{iid}#definition" for iid in sorted(duplicates)]
    return {"research_rule": research, "mapper_outputs": sorted(set(mapper), key=mapper.index)}


def main() -> int:
    core = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))
    meta = json.load(open(os.path.join(ROOT, "data", "meta.json"), encoding="utf-8"))
    report = json.load(open(os.path.join(ROOT, "parser", "out", "report.json"), encoding="utf-8"))
    duplicates = {d["id"]: d["kept"] for d in report["sections"].get("duplicate_items", [])}
    out: dict = {"game_build": meta["game_build"], "inputs": meta["inputs"], "datasets": {}}
    for name, ids in facts(core, duplicates).items():
        values = {}
        for fact in ids:
            ok, value = expected_value(fact, core, duplicates)
            if not ok:
                print(f"{fact}: {value}")
                return 1
            values[fact] = value
        out["datasets"][name] = values
    path = os.path.join(ROOT, "lab", "expected", f"{meta['game_build']}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(", ".join(f"{k}: {len(v)} facts" for k, v in out["datasets"].items()), "->", os.path.relpath(path, ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
