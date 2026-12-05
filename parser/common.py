"""Shared helpers: id normalization, list parsing, input hashing, the run report."""
from __future__ import annotations

import hashlib
import json
import os
import re
from dataclasses import dataclass, field
from typing import Any, Iterable

MODULE = "Base"
ANY_ITEM = "*"  # `item 1 [*]`: any item

_COUNT_PREFIX = re.compile(r"^\d+:")


def item_id(raw: str, module: str = MODULE) -> str:
    """Normalize an item reference to `Module.Name` (strips `10:` count prefixes)."""
    s = _COUNT_PREFIX.sub("", raw.strip())
    if s == ANY_ITEM:
        return s
    return s if "." in s else f"{module}.{s}"


def split_list(value: str | None) -> list[str]:
    """`a;b;c` -> ['a', 'b', 'c'] (empty parts dropped)."""
    return [x.strip() for x in (value or "").split(";") if x.strip()]


def skill_levels(value: str | None, sep: str = ":") -> list[list[Any]]:
    """`Blacksmith:3;Tailoring:2` -> [['Blacksmith', 3], ['Tailoring', 2]]."""
    out: list[list[Any]] = []
    for part in split_list(value):
        if sep in part:
            name, lvl = part.split(sep, 1)
            out.append([name.strip(), int(float(lvl))])
    return out


def number(value: str) -> int | float:
    f = float(value)
    return int(f) if f.is_integer() else f


def strip_base(x: str) -> str:
    return x[5:] if x.startswith("base:") else x


def humanize(x: str) -> str:
    return re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", x).replace("_", " ").strip()


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def hash_inputs(root: str, files: Iterable[str]) -> str:
    """SCHEMA.md, Input hashes: sha256 over sorted `<relative path>\\t<sha256>` lines."""
    lines = sorted(
        f"{os.path.relpath(p, root).replace(os.sep, '/')}\t{sha256_file(p)}" for p in files
    )
    return "sha256:" + hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


@dataclass
class Report:
    """Collects findings during a run; written to parser/out/report.{json,md}."""

    sections: dict[str, list[Any]] = field(default_factory=dict)
    counts: dict[str, Any] = field(default_factory=dict)

    def add(self, section: str, entry: Any) -> None:
        self.sections.setdefault(section, []).append(entry)

    def write(self, out_dir: str) -> None:
        os.makedirs(out_dir, exist_ok=True)
        data = {"counts": self.counts, "sections": self.sections}
        with open(os.path.join(out_dir, "report.json"), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1, sort_keys=True)
        with open(os.path.join(out_dir, "report.md"), "w", encoding="utf-8") as f:
            f.write("# Parser report\n\n## Counts\n\n")
            f.write("```json\n" + json.dumps(self.counts, indent=1, sort_keys=True) + "\n```\n")
            for name in sorted(self.sections):
                entries = self.sections[name]
                f.write(f"\n## {name} ({len(entries)})\n\n")
                for e in entries:
                    f.write(f"- {json.dumps(e, ensure_ascii=False)}\n")


def write_json_lines(path: str, data: dict[str, Any]) -> None:
    """Write a JSON object with sorted keys, one map entry per line, for readable diffs.

    Top-level keys whose value is a dict get one line per entry; everything else is compact.
    """
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)

    def compact(v: Any) -> str:
        return json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(",", ":"))

    parts = []
    for key in sorted(data):
        value = data[key]
        if isinstance(value, dict) and value:
            inner = ",\n".join(f"  {compact(k)}:{compact(value[k])}" for k in sorted(value))
            parts.append(f"{compact(key)}:{{\n{inner}\n }}")
        else:
            parts.append(f"{compact(key)}:{compact(value)}")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("{\n " + ",\n ".join(parts) + "\n}\n")
