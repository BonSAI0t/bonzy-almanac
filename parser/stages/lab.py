"""Lab stage: ingest lab exports into data/verify/<game_build>.json (SCHEMA.md, Ingest).

Offline and deterministic. Never reads evidence files. Also drops a stale verify file whose
scripts or Lua hashes no longer match data/meta.json.
"""
from __future__ import annotations

import glob
import json
import os
import re
from typing import Any, Callable

import rules
import schema
from common import Report, sha256_file

FACT = re.compile(r"^(recipe|item):([^#]+)#(.+)$")
ROLLED_OPS = {"lootRoll", "forageRoll"}


def expected_value(fact: str, core: dict[str, Any], duplicates: dict[str, str]) -> tuple[bool, Any]:
    """(ok, value): the value the site claims for this fact, or ok=False if the fact is invalid."""
    m = FACT.match(fact)
    if not m:
        return False, "fact id doesn't parse"
    kind, sid, field = m.groups()
    if kind == "recipe":
        r = core["recipes"].get(sid)
        if r is None:
            return False, "recipe not in core.json"
        simple: dict[str, Callable[[], Any]] = {
            "research_level": lambda: rules.research_level(r),
            "research_level_inventive": lambda: rules.research_level(r, inventive=True),
            "auto_learn": lambda: rules.auto_learn(r),
            "outputs": lambda: [o for o in r["outputs"] if o["kind"] == "item"],
            "inputs": lambda: r["inputs"],
        }
        if field in simple:
            return True, simple[field]()
        if field == "build_object":
            objs = [o["object"] for o in r["outputs"] if o["kind"] == "build"]
            return (True, objs[0]) if objs else (False, "recipe has no build output")
        if field.startswith("research_item:"):
            iid = field.split(":", 1)[1]
            return (True, True) if iid in r["research"]["items"] else (False, "item is not a research item of the recipe")
        if field.startswith("research_from_output:"):
            iid = field.split(":", 1)[1]
            return (True, True) if iid in r["research"]["fromOutput"] else (False, "item is not a research output")
        if field.startswith("mapper:"):
            parts = field.split(":", 2)
            if len(parts) != 3:
                return False, "mapper fact must be mapper:<Mapper>:<input>"
            _, name, iid = parts
            for o in r["outputs"]:
                if o["kind"] == "mapped" and o["mapper"] == name:
                    for p in o["pairs"]:
                        if p["input"] == iid:
                            return True, p["output"]
                    return False, "input has no pair in that mapper"
            return False, "recipe has no such mapped output"
        return False, f"unlisted recipe field {field!r}"
    if field == "definition":  # duplicate definitions are checked whether or not the item ships
        return (True, duplicates[sid]) if sid in duplicates else (False, "item has one definition")
    it = core["items"].get(sid)
    if it is None:
        return False, "item not in core.json"
    flag = {"loot": "L", "forage": "F", "fish": "S", "animal": "A"}.get(field)
    if flag:
        return (True, True) if flag in it["obtain"] else (False, f"item is not marked {field}")
    return False, f"unlisted item field {field!r}"


def _empty_verify(meta: dict[str, Any], sandbox: str) -> dict[str, Any]:
    return {"schema": schema.SCHEMA_VERSION, "game_build": meta["game_build"], "sandbox_profile": sandbox,
            "inputs": {"scripts": meta["inputs"]["scripts"], "lua": meta["inputs"]["lua"]},
            "datasets": {}, "facts": {}}


def check_stale(verify_path: str, meta: dict[str, Any], report: Report) -> None:
    """Drop every record if the verify file's scripts or Lua hashes differ from meta.json."""
    if not os.path.exists(verify_path):
        return
    vf = json.load(open(verify_path, encoding="utf-8"))
    stale = [k for k in ("scripts", "lua") if vf.get("inputs", {}).get(k) != meta["inputs"][k]]
    if stale:
        for fact in sorted(vf.get("facts", {})):
            report.add("verify_dropped_stale", {"fact": fact, "inputs_changed": stale})
        vf["facts"], vf["datasets"] = {}, {}
        vf["inputs"] = {"scripts": meta["inputs"]["scripts"], "lua": meta["inputs"]["lua"]}
        _write(verify_path, vf)


def _write(path: str, vf: dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(vf, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")


def ingest(lab_dir: str, core: dict[str, Any], meta: dict[str, Any], sandbox_path: str,
           duplicates: dict[str, str], verify_path: str, report: Report) -> None:
    build = meta["game_build"]
    files = sorted(glob.glob(os.path.join(lab_dir, build, "*.json")))
    if not files:
        report.add("lab_files", {"note": f"no lab exports in {os.path.join(lab_dir, build)}"})
        return
    sandbox = ("sha256:" + sha256_file(sandbox_path)) if os.path.exists(sandbox_path) else None
    vf = json.load(open(verify_path, encoding="utf-8")) if os.path.exists(verify_path) else _empty_verify(meta, sandbox or "")

    for path in files:
        name = os.path.basename(path)
        try:
            with open(path, encoding="utf-8") as fh:
                ex = json.load(fh)
        except ValueError as e:
            report.add("lab_rejected_files", {"file": name, "reason": f"not JSON: {e}"})
            continue
        errs = schema.validate("LabExport", ex)
        if errs:
            report.add("lab_rejected_files", {"file": name, "reason": "schema", "errors": errs[:20]})
            continue
        m = ex["meta"]
        if m["game_build"] != build:
            report.add("lab_rejected_files", {"file": name, "reason": f"game_build {m['game_build']} != {build}",
                                              "fix": "run the lab on this build, or re-parse for the lab's build"})
            continue
        diff = [k for k in ("scripts", "lua") if m["inputs"][k] != meta["inputs"][k]]
        if diff:
            report.add("lab_rejected_files", {
                "file": name, "reason": "input hashes differ", "inputs": diff,
                "fix": "one side is stale: re-parse if the game updated, otherwise re-run the lab "
                       "(compare the archive manifests to see which files differ)"})
            continue
        if m["inputs"]["translate"] != meta["inputs"]["translate"]:
            report.add("lab_warnings", {"file": name, "warning": "translate hash differs (accepted)"})
        if sandbox is None or m["sandbox_profile"] != sandbox:
            report.add("lab_rejected_files", {"file": name, "reason": "sandbox profile differs or lab/sandbox-profile.json missing"})
            continue

        accepted: dict[str, dict[str, Any]] = {}
        groups: dict[str, list[dict[str, Any]]] = {}
        for rec in ex["records"]:
            fact = rec["fact"]
            ok, exp = expected_value(fact, core, duplicates)
            if not ok:
                report.add("lab_rejected_records", {"file": name, "fact": fact, "reason": exp})
                continue
            rolled = rec["op"] in ROLLED_OPS
            if rolled != (rec["roll"] is not None):
                report.add("lab_rejected_records", {"file": name, "fact": fact,
                                                    "reason": "rolled op without roll, or roll on a single-value op"})
                continue
            if rec["control"]:
                groups.setdefault(fact.split("#", 1)[0], []).append(rec)
                continue
            if rec["expected"] != exp:
                report.add("lab_rejected_records", {"file": name, "fact": fact, "reason": "stale expectation",
                                                    "lab": rec["expected"], "core": exp})
                continue
            accepted[fact] = rec
        # Controls: a recipe whose deliberately wrong expectation wasn't `contradicted` loses every record.
        for subject, ctrls in groups.items():
            if any(c["status"] != "contradicted" for c in ctrls):
                dropped = [f for f in accepted if f.split("#", 1)[0] == subject]
                for f in dropped:
                    del accepted[f]
                report.add("lab_control_failed", {"file": name, "subject": subject, "dropped": dropped})
        for fact, rec in accepted.items():
            old = vf["facts"].get(fact)
            if old is None or rec["run_date"] >= old["run_date"]:
                vf["facts"][fact] = {k: v for k, v in rec.items() if k not in ("fact", "control")}
        vf["datasets"][m["dataset"]] = {"run_date": m["run_date"], "bridge_version": m["bridge_version"],
                                        "file_sha256": "sha256:" + sha256_file(path)}
        vf["sandbox_profile"] = sandbox
        report.add("lab_accepted", {"file": name, "records": len(accepted)})

    errs = schema.validate("VerifyFile", vf)
    if errs:
        raise SystemExit(f"verify file failed its schema: {errs[0]}")
    _write(verify_path, vf)
