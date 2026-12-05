"""Icons stage (parser/icons.py) and the icon rules in the derive stage (DATA.md, Icons)."""
import json
import os
import struct
import sys
import tempfile
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
sys.path.insert(0, os.path.join(ROOT, "parser"))
sys.path.insert(0, os.path.join(ROOT, "parser", "stages"))
import icons  # noqa: E402
import schema  # noqa: E402
from derive import _icon, _trait_icon  # noqa: E402


def pack(pages):
    """A version 1 texture pack: pages of (name, png bytes, [(entry, x, y, w, h, ox, oy, fw, fh)])."""
    s = lambda t: struct.pack("<i", len(t)) + t.encode("latin-1")  # noqa: E731
    out = b"PZPK" + struct.pack("<ii", 1, len(pages))
    for name, png, entries in pages:
        out += s(name) + struct.pack("<ii", len(entries), 1)
        for e in entries:
            out += s(e[0]) + struct.pack("<8i", *e[1:])
        out += struct.pack("<i", len(png)) + png
    return out


class Png(unittest.TestCase):
    def test_round_trip(self):
        px = bytes(range(256)) * 3 + bytes(range(48))  # 4 x 51 pixels... any RGBA rows
        w, h = 4, len(px) // 16
        self.assertEqual(icons.png_decode(icons.png_encode(w, h, px)), (w, h, bytearray(px)))

    def test_encode_is_byte_stable(self):
        px = b"\x10\x20\x30\x40" * 9
        self.assertEqual(icons.png_encode(3, 3, px), icons.png_encode(3, 3, px))


class Pack(unittest.TestCase):
    def test_cuts_the_entry_into_its_full_frame(self):
        page = bytearray(4 * 4 * 4)
        for i in range(16):
            page[i * 4:i * 4 + 4] = bytes([i, i, i, 255])
        png = icons.png_encode(4, 4, page)
        # a 2x2 sprite at (1, 1) of the page, drawn at offset (1, 0) of a 3x3 frame
        data = pack([("P0", png, [("Item_A", 1, 1, 2, 2, 1, 0, 3, 3), ("Item_B", 0, 0, 1, 1, 0, 0, 1, 1)])])
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "x.pack")
            open(path, "wb").write(data)
            found = icons.read_pack(path, {"Item_A"})
        self.assertEqual(list(found), ["Item_A"])
        fw, fh, rgba = found["Item_A"]
        self.assertEqual((fw, fh), (3, 3))
        alpha = [rgba[i * 4 + 3] for i in range(9)]
        self.assertEqual(alpha, [0, 255, 255, 0, 255, 255, 0, 0, 0])
        self.assertEqual(rgba[1 * 4], 5)  # page pixel (1, 1) -> frame (1, 0)


class Rule(unittest.TestCase):
    def test_icon_then_icons_for_texture(self):
        self.assertEqual(_icon({"Icon": "Headband_Cat"}), "Item_Headband_Cat")
        self.assertEqual(_icon({"Icon": "Bag.png"}), "Item_Bag")
        self.assertEqual(_icon({"IconsForTexture": "Shirt_White;Shirt_Blue"}), "Item_Shirt_White")
        self.assertIsNone(_icon({}))

    def test_trait_icon_is_trait_and_the_lowercased_id(self):
        self.assertEqual(_trait_icon("FastLearner"), "trait_fastlearner")
        self.assertEqual(_trait_icon("cook2"), "trait_cook2")


class BuildIcon(unittest.TestCase):
    CORE = {"recipes": {"B": {"inputs": [{"kind": "item", "ids": ["Base.Log"]}]},
                        "T": {"inputs": [{"kind": "tag", "tags": ["base:hammer"]}]}},
            "items": {"Base.Log": {"icon": "Item_Log"}}}

    def test_ui_style_icon_wins(self):
        entity = """component UiConfig {
            entityStyle = ES_B,
        }
        component CraftRecipe {
            icon = WaterTank,
        }"""
        self.assertEqual(icons.build_icon(self.CORE, "B", entity, {"ES_B": "Build_B"}), "Build_B")

    def test_then_the_recipes_own_icon_then_its_first_item(self):
        own = """component UiConfig {
            entityStyle = ES_X,
        }
        component CraftRecipe {
            icon = Haytuft.png,
        }"""
        self.assertEqual(icons.build_icon(self.CORE, "B", own, {}), "Item_Haytuft")
        self.assertEqual(icons.build_icon(self.CORE, "B", "component CraftRecipe { time = 1, }", {}), "Item_Log")
        self.assertIsNone(icons.build_icon(self.CORE, "T", "component CraftRecipe { time = 1, }", {}))

    def test_skin_styles_with_nested_blocks(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "a_xuiSkin.txt"), "w", encoding="utf-8") as f:
                f.write("""module Base {
                    xuiSkin default {
                        entity ES_T {
                            Icon = Build_T,
                            components { CraftLogic {
                                x = 1,
                            } }
                        }
                    }
                    xuiSkin other {
                        entity ES_O {
                            Icon = Build_O,
                        }
                    }
                }""")
            self.assertEqual(icons.skin_icons(d), {"ES_T": "Build_T"})


class Committed(unittest.TestCase):
    def test_icons_json(self):
        data = json.load(open(os.path.join(ROOT, "data", "icons.json"), encoding="utf-8"))
        self.assertEqual(schema.validate("Icons", data), [])
        self.assertEqual(data["icons"], sorted(set(data["icons"])))
        core = json.load(open(os.path.join(ROOT, "data", "core.json"), encoding="utf-8"))
        named = {it["icon"] for it in core["items"].values() if it["icon"]}
        traits = {tr["icon"] for tr in core["traits"].values()}
        self.assertTrue(set(data["icons"]) <= named | traits | set(data["builds"].values()))
        builds = {k for k, r in core["recipes"].items() if r["kind"] == "build"}
        self.assertEqual(set(data["builds"]), builds)  # every build has the build menu's icon in 42.22.2
        self.assertTrue(set(data["builds"].values()) <= set(data["icons"]))
        self.assertEqual(data["builds"]["SandbagWall"], "Build_SandbagWall")
        self.assertIn("Item_Headband_Cat", data["icons"])  # Furry Ears
        self.assertTrue(traits <= set(data["icons"]))  # every trait has its own icon in 42.22.2
        self.assertEqual({tr["icon"] for tr in core["traits"].values()}, {"trait_" + t for t in core["traits"]})
        self.assertGreater(len(data["icons"]), 3000)


if __name__ == "__main__":
    unittest.main()
