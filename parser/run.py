#!/usr/bin/env python3
"""Single entry point: game files -> data/*.json (DATA.md, SCHEMA.md).

    python parser/run.py --scripts <dump> --translate <Translate> --lua <media/lua> --game-build 42.22.2

Defaults come from parser/config.json. `--v1` runs v1's unchanged parser instead (Phase 0 baseline).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

from common import Report, hash_inputs, write_json_lines  # noqa: E402
from stages import books, derive, farming, lab, packs, scripts, sources  # noqa: E402
import diff  # noqa: E402
import schema  # noqa: E402


def load_config() -> dict:
    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        return json.load(f)


def args_from(argv: list[str] | None) -> argparse.Namespace:
    cfg = load_config()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scripts", default=cfg["scripts"], help="script dump (media/scripts/generated)")
    ap.add_argument("--translate", default=cfg["translate"], help="Translate folder with one folder per language")
    ap.add_argument("--lua", default=cfg["lua"], help="game media/lua folder")
    ap.add_argument("--game-build", default=cfg.get("game_build"), help="game version label, e.g. 42.22.2")
    ap.add_argument("--out", default=os.path.join(ROOT, "data"))
    ap.add_argument("--report", default=os.path.join(HERE, "out"))
    ap.add_argument("--parsed-at", default=None, help="override the parse date (YYYY-MM-DD)")
    ap.add_argument("--force", action="store_true", help="parse even if input hashes are unchanged")
    ap.add_argument("--allow-unknown-growth", default=None, metavar="NOTE",
                    help="accept more `unknown` outputs than the committed data, with this note")
    ap.add_argument("--lab", default=None, help="lab exports folder (holds <game_build>/<dataset>.json)")
    ap.add_argument("--v1", action="store_true", help="run v1's parser unchanged into parser/out/v1/")
    a = ap.parse_args(argv)
    a.exclude_dirs = cfg.get("exclude_dirs", [])
    a.v1_paths = (cfg.get("v1_almanac"), cfg.get("v1_sources"))
    return a


def run_v1(a: argparse.Namespace) -> int:
    out = os.path.join(a.report, "v1")
    os.makedirs(out, exist_ok=True)
    v1 = os.path.join(HERE, "v1")
    farming_dir = os.path.join(a.lua, "server", "Farming")
    subprocess.run([sys.executable, os.path.join(v1, "almanac_parse.py"), a.scripts,
                    os.path.join(a.translate, "EN"), os.path.join(out, "almanac.json"), farming_dir], check=True)
    subprocess.run([sys.executable, os.path.join(v1, "sources_parse.py"), a.lua, os.path.join(out, "sources.json")],
                   check=True)
    return 0


def verify_stage(a: argparse.Namespace, core: dict, meta: dict, duplicates: dict, report: Report) -> None:
    verify_path = os.path.join(a.out, "verify", f"{meta['game_build']}.json")
    lab.check_stale(verify_path, meta, report)
    if a.lab:
        lab.ingest(a.lab, core, meta, os.path.join(ROOT, "lab", "sandbox-profile.json"), duplicates,
                   verify_path, report)


def unknown_count(core: dict) -> int:
    return sum(1 for r in core.get("recipes", {}).values() for o in r["outputs"] if o["kind"] == "unknown")


def main(argv: list[str] | None = None) -> int:
    a = args_from(argv)
    if a.v1:
        return run_v1(a)
    if not a.game_build:
        sys.exit("--game-build is required (or set game_build in parser/config.json)")

    report = Report()
    sc = scripts.run(a.scripts, a.exclude_dirs, report)
    fa = farming.run(a.lua, report)
    so = sources.run(a.lua)
    bk = books.run(a.lua)

    inputs = {
        "scripts": hash_inputs(a.scripts, sc["files"]),
        "translate": hash_inputs(a.translate, packs.translation_files(a.translate)),
        "lua": hash_inputs(a.lua, sorted(set(fa["files"]) | set(so["files"]) | set(bk["files"]))),
    }
    meta_path = os.path.join(a.out, "meta.json")
    old_meta = json.load(open(meta_path, encoding="utf-8")) if os.path.exists(meta_path) else None
    duplicates = {d["id"]: d["kept"] for d in report.sections.get("duplicate_items", [])}
    if (old_meta and not a.force and old_meta.get("inputs") == inputs
            and old_meta.get("schema") == schema.SCHEMA_VERSION and old_meta.get("game_build") == a.game_build):
        print("inputs unchanged since", old_meta["parsed_at"], "- core.json left as is (use --force to re-parse)")
        verify_stage(a, json.load(open(os.path.join(a.out, "core.json"), encoding="utf-8")), old_meta,
                     duplicates, report)
        report.write(a.report)
        return 0

    core = derive.run(sc, fa, so, bk, report)
    profs_raw = core.pop("_profs_raw")
    traits_raw = core.pop("_traits_raw")
    core = {"schema": schema.SCHEMA_VERSION, **core}

    core_path = os.path.join(a.out, "core.json")
    old_core = json.load(open(core_path, encoding="utf-8")) if os.path.exists(core_path) else None
    if old_core is not None:
        before, after = unknown_count(old_core), unknown_count(core)
        if after > before:
            if not a.allow_unknown_growth:
                report.write(a.report)
                sys.exit(f"`unknown` outputs grew from {before} to {after}; see parser/out/report.md, "
                         "then re-run with --allow-unknown-growth \"<note>\"")
            report.add("unknown_growth_notes", {"before": before, "after": after, "note": a.allow_unknown_growth})

    errors = schema.validate_core(core)
    if errors:
        report.add("schema_errors", errors[:200])
        report.write(a.report)
        sys.exit(f"{len(errors)} schema errors; first: {errors[0]}")

    meta = {
        "schema": schema.SCHEMA_VERSION,
        "game_build": a.game_build,
        "parsed_at": a.parsed_at or dt.date.today().isoformat(),
        "inputs": inputs,
    }
    prev_dir = os.path.join(a.report, "prev")
    if old_core is not None and old_meta and old_meta["game_build"] != a.game_build:
        diff.snapshot(a.out, prev_dir, old_meta["game_build"])
    write_json_lines(core_path, core)
    with open(meta_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, indent=2, sort_keys=True)
        f.write("\n")
    pack_counts = packs.run(a.translate, {**core, "_profs_raw": profs_raw, "_traits_raw": traits_raw},
                            os.path.join(a.out, "lang"))
    verify_stage(a, core, meta, duplicates, report)
    report.counts["lang"] = pack_counts
    report.counts["unresolved_items"] = len(report.sections.get("unresolved_items", []))
    report.write(a.report)
    print(f"core.json: {len(core['recipes'])} recipes, {len(core['items'])} items, {len(core['tags'])} tags; "
          f"{len(pack_counts)} language packs; game build {a.game_build}, parsed {meta['parsed_at']}")
    print(diff.refresh(a.out, prev_dir, old_meta["game_build"] if old_meta and old_core is not None else None,
                       a.v1_paths))
    print("report: parser/out/report.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
