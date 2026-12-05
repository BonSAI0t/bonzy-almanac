"""Read Project Zomboid script files into a tree of blocks.

The dump's format is regular: a header line, then `{` and `}` on their own lines, `key = value,`
pairs and free lines (inputs/outputs) inside blocks, `//` line comments.
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import Iterator

_COMMENT = re.compile(r"//.*")
_KV = re.compile(r"^([A-Za-z_]\w*)\s*=\s*(.*?),?\s*$")


@dataclass
class Block:
    header: str
    file: str
    line: int
    kv: dict[str, str] = field(default_factory=dict)
    lines: list[str] = field(default_factory=list)  # every content line, comma stripped
    children: list["Block"] = field(default_factory=list)
    parent: "Block | None" = field(default=None, repr=False)

    @property
    def words(self) -> list[str]:
        return self.header.split()

    def child(self, name: str) -> "Block | None":
        for c in self.children:
            if c.words[:1] == [name]:
                return c
        return None

    def walk(self) -> Iterator["Block"]:
        for c in self.children:
            yield c
            yield from c.walk()


def parse_file(path: str, rel: str) -> Block:
    root = Block(header="", file=rel, line=0)
    stack = [root]
    pending: tuple[str, int] | None = None
    with open(path, encoding="utf-8", errors="replace") as f:
        for n, raw in enumerate(f, 1):
            s = _COMMENT.sub("", raw).strip()
            if not s:
                continue
            if s == "{":
                header, line = pending or ("", n)
                b = Block(header=header, file=rel, line=line, parent=stack[-1])
                stack[-1].children.append(b)
                stack.append(b)
                pending = None
                continue
            if s.startswith("}"):
                if len(stack) > 1:
                    stack.pop()
                pending = None
                continue
            top = stack[-1]
            body = s.rstrip(",").strip()
            top.lines.append(body)
            m = _KV.match(s)
            if m:
                top.kv[m.group(1)] = m.group(2).rstrip(",").strip()
            pending = (s, n)
    return root


def script_files(root: str, exclude_dirs: list[str]) -> list[str]:
    out = []
    for dp, ds, fs in os.walk(root):
        ds[:] = sorted(d for d in ds if d not in exclude_dirs)
        out.extend(os.path.join(dp, f) for f in sorted(fs) if f.endswith(".txt"))
    return out


def parse_tree(root: str, exclude_dirs: list[str]) -> tuple[list[Block], list[str]]:
    files = script_files(root, exclude_dirs)
    blocks = [parse_file(p, os.path.relpath(p, root).replace(os.sep, "/")) for p in files]
    return blocks, files
