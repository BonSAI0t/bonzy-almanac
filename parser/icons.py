"""Icons stage: the game's item, trait and build icons, cut from its texture packs, for the static repo (D7, D16).

    python parser/icons.py --game-build 42.22.2 [--media <game media folder>] [--static <static repo>] [--scripts <dump>]

For every icon texture named in data/core.json (`items[*].icon` and `traits[*].icon`) and every build recipe's icon
(build_icon: from the game's UI skins in media/scripts and the entity scripts of the dump; DATA.md, Icons), finds it
in the game's texture packs (media/texturepacks/*.pack, format read from TexturePackPage.java) or as a loose
media/**/Item_*.png or trait_*.png (the packs win, as in Texture.getSharedTexture), and writes it to
<static>/icons/<game_build>/<texture>.png at its full frame size (the game trims transparent edges in the pack and
keeps the offset). Writes data/icons.json: the textures that now exist there, sorted, and each build's icon.
Images never enter this repo. Stdlib only: PNGs are decoded and encoded here.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PACKS = ["UI2", "UI", "IconsMoveables", "RadioIcons", "ApComUI", "Mechanics"]  # small packs; the tile packs hold no icons
END = b"\xef\xbe\xad\xde"  # 0xDEADBEEF, the end of a page (TexturePackPage.loadFromPackFile)


# --- PNG ------------------------------------------------------------------------------------------

def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if pa <= pb and pa <= pc else (b if pb <= pc else c)


def png_decode(data: bytes) -> tuple[int, int, bytearray]:
    """8-bit RGBA or RGB, non-interlaced PNG -> (width, height, RGBA rows)."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    pos, idat, w = 8, [], 0
    h = depth = ctype = 0
    palette, trns = b"", b""
    while pos < len(data):
        n, kind = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + n]
        pos += 12 + n
        if kind == b"IHDR":
            w, h, depth, ctype, _, _, interlace = struct.unpack(">IIBBBBB", body)
            if depth != 8 or interlace or ctype not in (2, 3, 6):
                raise ValueError(f"unsupported PNG (depth {depth}, type {ctype}, interlace {interlace})")
        elif kind == b"PLTE":
            palette = body
        elif kind == b"tRNS":
            trns = body
        elif kind == b"IDAT":
            idat.append(body)
        elif kind == b"IEND":
            break
    raw = zlib.decompress(b"".join(idat))
    bpp = {2: 3, 3: 1, 6: 4}[ctype]
    stride = w * bpp
    out = bytearray(h * stride)
    prev = bytearray(stride)
    i = 0
    for y in range(h):
        f = raw[i]
        line = bytearray(raw[i + 1:i + 1 + stride])
        i += 1 + stride
        if f == 1:
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride):
                left = line[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + ((left + prev[x]) >> 1)) & 255
        elif f == 4:
            for x in range(stride):
                left = line[x - bpp] if x >= bpp else 0
                up_left = prev[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + _paeth(left, prev[x], up_left)) & 255
        out[y * stride:(y + 1) * stride] = line
        prev = line
    if ctype == 6:
        return w, h, out
    rgba = bytearray(w * h * 4)
    if ctype == 2:
        rgba[0::4], rgba[1::4], rgba[2::4] = out[0::3], out[1::3], out[2::3]
        rgba[3::4] = b"\xff" * (w * h)
    else:
        for k, idx in enumerate(out):
            rgba[k * 4:k * 4 + 3] = palette[idx * 3:idx * 3 + 3]
            rgba[k * 4 + 3] = trns[idx] if idx < len(trns) else 255
    return w, h, rgba


def png_encode(w: int, h: int, rgba: bytes) -> bytes:
    """RGBA rows -> PNG (filter 0 on every row; deterministic bytes)."""
    rows = b"".join(b"\x00" + bytes(rgba[y * w * 4:(y + 1) * w * 4]) for y in range(h))

    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


# --- texture packs --------------------------------------------------------------------------------

def read_pack(path: str, wanted: set[str]) -> dict[str, tuple[int, int, bytes]]:
    """The wanted sub-textures of one .pack, each as (frame width, frame height, RGBA)."""
    d = open(path, "rb").read()
    if d[:4] != b"PZPK":
        raise ValueError(f"{path}: not a texture pack")
    pos = 8  # magic, version

    def ri() -> int:
        nonlocal pos
        v = struct.unpack_from("<i", d, pos)[0]
        pos += 4
        return v

    def rs() -> str:
        nonlocal pos
        n = ri()
        s = d[pos:pos + n].decode("latin-1")
        pos += n
        return s

    found: dict[str, tuple[int, int, bytes]] = {}
    for _ in range(ri()):  # pages
        rs()  # page name
        count = ri()
        ri()  # mask flag
        entries = []
        for _ in range(count):
            name = rs()
            x, y, w, h, ox, oy, fw, fh = (ri() for _ in range(8))
            entries.append((name, x, y, w, h, ox, oy, fw, fh))
        size = ri()
        png = d[pos:pos + size]
        pos += size  # version 1 packs give the size; only version 0 ends a page with END
        mine = [e for e in entries if e[0] in wanted]
        if not mine:
            continue
        pw, _, page = png_decode(png)
        for name, x, y, w, h, ox, oy, fw, fh in mine:
            frame = bytearray(fw * fh * 4)
            for row in range(h):
                src = ((y + row) * pw + x) * 4
                dst = ((oy + row) * fw + ox) * 4
                frame[dst:dst + w * 4] = page[src:src + w * 4]
            found[name] = (fw, fh, bytes(frame))
    return found


LOOSE = ["Item_*.png", "trait_*.png"]


def loose_icons(media: str, wanted: set[str]) -> dict[str, tuple[int, int, bytes]]:
    found = {}
    paths = [p for pat in LOOSE for p in glob.glob(os.path.join(media, "**", pat), recursive=True)]
    for path in sorted(paths):
        name = os.path.splitext(os.path.basename(path))[0]
        if name in wanted and name not in found:
            w, h, rgba = png_decode(open(path, "rb").read())
            found[name] = (w, h, bytes(rgba))
    return found


def _blocks(text: str, head: str) -> list[tuple[str, str]]:
    """Every `<head> <name> { ... }` block in a script text, as (name, body), braces matched."""
    out = []
    for m in re.finditer(r"\b" + head + r"\s+(\S+)\s*\{", text):
        depth, i = 1, m.end()
        while depth and i < len(text):
            depth += {"{": 1, "}": -1}.get(text[i], 0)
            i += 1
        out.append((m.group(1), text[m.end():i - 1]))
    return out


def _value(body: str, key: str) -> str | None:
    m = re.search(r"^\s*" + key + r"\s*=\s*([^,\s]+)", body, re.M | re.I)
    return m.group(1) if m else None


def skin_icons(game_scripts: str) -> dict[str, str]:
    """Entity UI style -> its icon, from the game's `xuiSkin default` blocks (XuiSkin.EntityUiStyle)."""
    icons: dict[str, str] = {}
    for path in sorted(glob.glob(os.path.join(game_scripts, "**", "*.txt"), recursive=True)):
        with open(path, encoding="utf-8", errors="replace") as f:
            text = f.read()
        if "xuiSkin" not in text:
            continue
        for skin, body in _blocks(text, "xuiSkin"):
            if skin != "default":
                continue
            for style, inner in _blocks(body, "entity"):
                icon = _value(inner, "Icon")
                if icon:
                    icons.setdefault(style, icon)
    return icons


def build_icon(core: dict, rid: str, entity: str, styles: dict[str, str]) -> str | None:
    """The icon the build menu shows (CraftRecipeComponentScript.getIconTexture, CraftRecipe): the entity's UI style
    icon; else the recipe's own `icon` ("Item_" added); else, as builds make no item, the first input's icon. A tag
    input is skipped there: which of its items the game takes first is not in the files."""
    style = _value(entity, "entityStyle")
    if style and style in styles:
        return styles[style]
    recipe_part = dict(_blocks(entity, "component")).get("CraftRecipe", "")
    own = _value(recipe_part, "icon")
    if own:
        own = own.replace(".png", "")
        return own if own.startswith("Item_") else "Item_" + own
    first = (core["recipes"][rid]["inputs"] or [None])[0]
    if first and first["kind"] == "item" and first["ids"]:
        return (core["items"].get(first["ids"][0]) or {}).get("icon")
    return None


def build_icons(core: dict, scripts: str, game_scripts: str) -> dict[str, str]:
    """Build recipe id -> icon texture, for builds that have one."""
    styles = skin_icons(game_scripts)
    out: dict[str, str] = {}
    for rid, recipe in sorted(core["recipes"].items()):
        if recipe["kind"] != "build":
            continue
        with open(os.path.join(scripts, recipe["file"]), encoding="utf-8") as f:
            text = f.read()
        entity = dict(_blocks(text, "entity")).get(rid)
        icon = build_icon(core, rid, entity, styles) if entity is not None else None
        if icon:
            out[rid] = icon
    return out


def run(media: str, static: str, game_build: str, scripts: str) -> dict[str, object]:
    core = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))
    meta = json.load(open(os.path.join(ROOT, "data", "meta.json"), encoding="utf-8"))
    if meta["game_build"] != game_build:
        raise SystemExit(f"--game-build {game_build} but data/ is {meta['game_build']}")
    wanted = {it["icon"] for it in core["items"].values() if it.get("icon")}
    wanted |= {tr["icon"] for tr in core["traits"].values()}
    builds = build_icons(core, scripts, os.path.join(media, "scripts"))
    wanted |= set(builds.values())
    found: dict[str, tuple[int, int, bytes]] = {}
    for pack in PACKS:
        path = os.path.join(media, "texturepacks", pack + ".pack")
        if os.path.exists(path):
            for name, img in read_pack(path, wanted - set(found)).items():
                found.setdefault(name, img)
    for name, img in loose_icons(media, wanted - set(found)).items():
        found.setdefault(name, img)

    out = os.path.join(static, "icons", game_build)
    os.makedirs(out, exist_ok=True)
    for name, (w, h, rgba) in sorted(found.items()):
        data = png_encode(w, h, rgba)
        path = os.path.join(out, name + ".png")
        if not os.path.exists(path) or open(path, "rb").read() != data:
            open(path, "wb").write(data)
    index = {"schema": 1, "game_build": game_build, "icons": sorted(found),
             "builds": {rid: icon for rid, icon in builds.items() if icon in found}}
    with open(os.path.join(ROOT, "data", "icons.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    missing = sorted(wanted - set(found))
    items_without = sum(1 for it in core["items"].values() if not it.get("icon") or it["icon"] not in found)
    traits_without = sum(1 for tr in core["traits"].values() if tr["icon"] not in found)
    builds_without = sum(1 for r in core["recipes"].values() if r["kind"] == "build") - len(index["builds"])
    return {"icons": len(found), "missing": missing, "items_without_icon": items_without, "traits_without_icon": traits_without,
            "builds_without_icon": builds_without}


def main(argv: list[str]) -> int:
    cfg = json.load(open(os.path.join(HERE, "config.json"), encoding="utf-8"))
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--game-build", required=True)
    ap.add_argument("--media", default=os.path.dirname(cfg.get("lua", cfg.get("game_lua", ""))))
    ap.add_argument("--static", default=r"C:\dev\bonzy-almanac-static")
    ap.add_argument("--scripts", default=cfg.get("scripts", ""))
    a = ap.parse_args(argv)
    res = run(a.media, a.static, a.game_build, a.scripts)
    print(f"icons: {res['icons']} written to {a.static}; without an icon: {res['items_without_icon']} items, "
          f"{res['traits_without_icon']} traits, {res['builds_without_icon']} builds")
    if res["missing"]:
        print(f"{len(res['missing'])} icon textures not found, e.g. {', '.join(res['missing'][:8])}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
