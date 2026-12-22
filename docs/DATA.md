# Data

## Inputs (local only, never committed)

| Input | Default location | Used for |
|---|---|---|
| Script dump | `C:\temp\Recipies\archive\<build>\scripts` (the game's `media\scripts\generated`) | Recipes, items, entities, characters (profs/traits) |
| Game media | `C:\Program Files (x86)\Steam\steamapps\common\ProjectZomboid\media` | Texture packs and UI skins, read only by the icons stage |
| Translations | `C:\temp\Recipies\archive\<build>\translate\<LANG>` (the game's `media\lua\shared\Translate`) | Game names in 28 languages |
| Game Lua | `C:\temp\Recipies\archive\<build>\lua` (the game's `media\lua`) | Farming, loot distributions, foraging, animals, fishing, the skill book table |
| Decompiled source | `C:\dev\ZomboidDecompiler\bin\output-<build>\source` (42.22.2: `...\output\source`) | Reference only (rules the site states). Not parsed. |

Obtain flags (`parser/stages/sources.py`): **L** an item in the loot tables (`server/Items/*Distribution*.lua` and the vehicle tables `server/Vehicles/VehicleDistribution*.lua`); **F** in the foraging Lua; **A** in the animal definitions (parts, products, track items), except the items that lure an animal (`luredPossibleItems`); **S** what fishing brings up (`fishing_properties.lua`: each `FishConfig:new` fish, `trashItems`, `fishNet`, `fishNetWithBait`), not lures, lines, hooks or rods. **C** and **G** are derived from recipes and crops.

Paths are CLI arguments to `parser/run.py`; defaults live in `parser/config.json` (JSON, so the parser stays stdlib-only on Python 3.10).

### Input archive (start now, before v2 code)
Keep a hashed copy of the script dump, translations and game Lua for every game build, so `diff.py` can rebuild history later. Local only, never committed:

```
C:\temp\Recipies\archive\<game_build>\{scripts,translate,lua}\   + manifest.json (sha256 per folder and per file, game_build, date)
```

The patch-day pipeline is not built against v1 (D11); archiving is the only patch-day work that starts now.

## Licensing limits

Game files and anything substantially copied from them are The Indie Stone's. The repo may contain:
- **Derived data** in `data/` (names, numbers, relationships) as v1 already publishes.
- **The Inventive icon**, as in v1.
- **No other game images.** Trait icons, map tiles and similar live in the separate `bonzy-almanac-static` repo (D16) under D7: the page showing them carries The Indie Stone's credit sentence, copied exactly from their terms page (https://projectzomboid.com/blog/support/terms-conditions/), with a link to those terms; the site stays non-commercial; the images stay outside the MIT license. Every page carries the credit in its footer, since icons appear across the site; the map page also shows it under the map. Every feature must still work without the images; the trap map works as data alone.

It must never contain raw script dumps, Lua files, translation files or decompiled code.

## Outputs

Exact shapes, ids and fact ids are in SCHEMA.md.

- `data/core.json`: recipes, items, tags, skills, profs, traits, crops, sources (obtain flags).
- `data/lang/<code>.json`: per-language game names (`rn` recipes, `it` items, `sk` skills and the skills panel's six groups, `pf` profs, `tr` traits, `cr` crops, `st` stations, `cat` categories, `fl` flags, `tg` tags, `fd` fluids, `fc` fluid categories), v1's keys plus the two fluid keys, minus `ui` (UI strings move to `i18n/`). `en.json` is complete (missing translations fall back to readable ids, as v1 did); other languages hold only what the game translates, and the site falls back to English.
- `data/meta.json`: schema version, game build, parse date and input hashes (see below).
- `data/changes/<game_build>.json`: what changed since the previous parse (see Changelog).
- `data/verify/<game_build>.json`: engine verification records from the lab for that build (see Engine verification).
- `data/traps.json`: pre-placed traps, from the lab's offline scan of the map files (see Engine verification, Map export).
- `data/leather.json`: pre-placed animal-skin rugs, from the same kind of scan (Map export).
- `data/greenhouses.json`: the map's greenhouse rooms, from the same kind of scan (Map export).
- `data/power.json`: placed generators, standing propane tanks and propane barbecues, from the same kind of scan (Map export).
- `data/zombies.json`: each map cell's zombie population at the start of a new game, TGSRR and default, from the lab's reads (Map export).
- `data/map.json`: the map's place labels and the index of map tiles that exist, from the lab dashboard (Map export). The tiles themselves are in the static repo.
- `data/icons.json`: the item, trait and build icon textures the static repo has, and each build's icon (Icons).

### Icons
Each item's `icon` in core.json is the texture the game draws for it (`Item.java`): `"Item_" + Icon` (a trailing `.png` dropped), or with no `Icon` the first of `IconsForTexture`. Each trait's `icon` is `"trait_"` + its id, lowercased (`CharacterTraitDefinition.java`, which loads `media/ui/Traits/trait_<id>.png` and falls back to `trait_generic`). A build's icon is the one the build menu shows (`CraftRecipeComponentScript.getIconTexture`): the `Icon` of the entity's UI style (`entityStyle` in its `UiConfig`) in the game's `xuiSkin default` blocks (`media/scripts/**`, not in the script dump); else the recipe's own `icon` (`Item_` added); else, since builds make no item, the first input's icon when that input is a single item (for a tag, which item the game takes first isn't in the files). `python parser/icons.py --game-build <build>` cuts those textures out of the game's texture packs (`media/texturepacks/*.pack`; the format is in `TexturePackPage.java`: pages of named sub-images, each trimmed of transparent edges, with the offset and full frame size kept) or takes a loose `media/**/Item_*.png` or `trait_*.png` (the packs win, as in `Texture.getSharedTexture`), and writes each at its full frame size to the static repo as `icons/<game_build>/<texture>.png` (D16). It writes `data/icons.json` with the textures it found and each build's icon; the site shows an icon only when it is listed there. 42.22.2: 3,388 icons; all 201 builds have one (from their UI styles; 151 textures, nearly all 48 px), all 97 traits (83 from `UI2.pack`, 14 loose), and 4,561 of 5,092 items. The other items name no icon, or name `Item_default`, which the game lacks too (it shows a question mark). Stdlib only: the stage decodes and encodes PNG itself.

### Experience
Each recipe's `xp` is its `xpAward` (`Skill:amount`, the amount given per craft, before the multipliers; `CraftRecipe.addXP`). 42.22.2: 714 awards over 14 skills. Each skill book's `trains` comes from the item's `SkillTrained`, `LvlSkillTrained` and `NumLevelsTrained` and the game's table in `server/XpSystem/XPSystem_SkillBook.lua` (books stage, `parser/stages/books.py`), which maps the book's skill name to the skill id (`Carpentry` to `Woodwork`) and gives five multipliers, one per volume; `ISReadABook` picks the volume's by its first level (1, 3, 5, 7, 9). 42.22.2: 120 books, 5 for each of 24 skills. Every other way to earn XP lives in game code, not data; it is hand-written in `content/xp.json` with the file and line it comes from (ARCHITECTURE.md, Experience).

## meta.json

```json
{
  "schema": 1,
  "game_build": "42.22.2",
  "parsed_at": "2026-11-27",
  "inputs": { "scripts": "sha256:…", "translate": "sha256:…", "lua": "sha256:…" }
}
```

- `parsed_at`: the date the parser read the game files. It does not select which files are read (inputs are CLI paths) and is not the deploy date; site-only changes never touch it.
- `game_build`: read from the game's version on every run (or passed as `--game-build` if not readable). Phase 1 uses `--game-build`; where it is read from must be settled before the first lab export, because the parser and the lab must write the same string. This is the label players see. The Nov 27, 2026 baseline is **42.22.2**, the same build as the lab (the script files are byte-identical).
- `inputs`: content hashes of each input (SCHEMA.md, Input hashes). File modified dates are useless (copying or re-decompiling resets them); hashes tell the parser exactly which input changed, or that nothing did.

`parsed_at` is the single source for every "read from the game files as of" date. Used by:

| Where | When |
|---|---|
| Header subtitle, metalworking intro | Browser, localized with `Intl.DateTimeFormat` |
| No-JS text, `<meta description>`, JSON-LD `dateModified` | Build time |
| `sitemap.xml` `<lastmod>`, `llms.txt`, `llms-full.txt` | Generated at build time |
| Tech-tree image name | Build time, or the name drops the date |

Hand-written content (`content/metal.json` etc.) carries its own `reviewed_at`. The metalworking intro shows that date, and the build warns when `reviewed_at` is older than `parsed_at` so a new patch flags it for review. The build also fails if content references a recipe ID that no longer exists.

## Recipe outputs

### The v1 gap
`almanac_parse.py` (v1) leaves 474 of 1,166 recipes (85 of them learnable) with no output. They are exactly four kinds (42.22.2 counts):
1. **Mapper outputs** (202): the result depends on the input (Add Remote Trigger to Bomb, Assemble Mace, Dry Medium Leather). The `outs=` line in the recipe loop (~line 93) drops every output whose type is `mapper`.
2. **Builds** (201) that create a world object (Construct Advanced Forge, Barricade Planks).
3. **No outputs block** (38): the result is decided by a Lua `OnCreate` function (36) or the recipe changes its input in place (2).
4. **Variable quantity** (33): drying recipes write `item variable[1:20]` on input and output; v1's input and output regexes expect a number and drop both lines, so these recipes also lose an input.

The same filter also empties `rOut` (research from output) for mapper recipes, and the craftable flag `C` misses items reachable only through a mapper.

### Schema
`recipe.outputs` is a list. Each entry has a `kind`:

```json
{ "kind": "item",    "id": "Base.Nails", "qty": 10 }
{ "kind": "mapped",  "qty": 1, "mapper": "DryLeatherMedium",
  "pairs": [ { "input": "Base.Leather_Crude_Medium_Tan_Wet", "output": "Base.Leather_Crude_Medium_Tan" } ],
  "default": null }
{ "kind": "build",   "object": "<entity id>", "qty": 1 }
{ "kind": "unknown", "reason": "on_create", "detail": "RecipeCodeOnCreate.refillLighter" }
```

- **Mapped:** the recipe's output line is `item <qty> mapper:<Name>`; the recipe body has an `itemMapper <Name> { … }` block. In the script syntax each line is `<output> = <input>` (left side is what you get). Example from `recipes_leather_prep.txt`: `Base.Leather_Crude_Medium_Tan = Base.Leather_Crude_Medium_Tan_Wet`. A `default = <item>` line, where present, becomes `default`. `overlayMapper` blocks are visual only and ignored. Any line form the parser doesn't recognize (e.g. a tag on either side) goes to the report, not silently dropped. The `output = input` reading is from the script files; the lab confirms it (below).
- **Build:** recipes that place a world object (v1 `kind: Build`, defined inside an entity) get `{ kind: "build", object }` naming what is built; its display name is the recipe's name (Entity translations don't cover builds).
- **Unknown:** anything still unresolved is `unknown` with a reason code (SCHEMA.md, Outputs), never an empty list. Most are recipes whose result is decided by a Lua `OnCreate` function. A recipe has an empty `outputs` only if the parser positively determined it produces nothing, and that is counted as `none` in the report. The site shows a hand-written label for each of them from `content/effects.json` (keyed by recipe id, 28 languages), written from the lab's reading of `RecipeCodeOnCreate` (a Java class in 42.23.0, `zombie/scripting/logic/RecipeCodeOnCreate.java`; lab file `exports/almanac/<build>/oncreate/oncreate.json`, its hash in the file); like every fact, the block shows "Not yet checked in game" until the lab's in-game runs confirm it. A browser test fails if a recipe's output becomes or stops being `unknown` without the labels following.

### Parser report
Every run writes `parser/out/report.json` (and a readable `.md`), not committed to `data/`:
- Count of recipes per output kind (`item`, `mapped`, `build`, `unknown`, `none`), split by learnable / not.
- Every `unknown` recipe with its reason.
- Mapper blocks referenced but not found, and lines that didn't parse.
- Per mapped recipe: ids the keyed input (the input line whose `mappers[...]` names the mapper) accepts that have no pair and no default; and pairs whose input the keyed line doesn't accept.
- Duplicate item definitions (13 ids in 42.22.2; "later wins" is read from the code, checked against 42.23.0, and unverified in game; it goes into the lab's first dataset).

The run fails if `unknown` grows versus the previous run without a matching note.

### Research items (per variant)
- The parser keeps research items **per variant id** and never merges them by display name. Variants that share a display name do not all teach the same recipes, even within one class of item.
- The site groups them by display name for display only (see ARCHITECTURE.md, Layout); a group's count on a recipe covers only the variants that teach that recipe.
- Each item variant gets its own "Researching this teaches" list. The page shows only recipes the game lets it teach (`Item.getResearchableRecipes` keeps those `CraftRecipe.canResearch` allows), so recipes nobody has to learn are left out.

### Research rule
Read from the decompiled `CraftRecipe.java` (checked again against 42.23.0), **unverified** in game; the lab's first dataset checks it (Dataset order, below):
- Only a recipe that has to be learned can be researched (`canBeResearched`); one everyone knows never is.
- Research level = round(highest craft skill level × 2/3), minimum 1.
- With no craft skill, the same two thirds of the highest auto-learn level. With neither, the level is 0: anyone can research it. `getHighestSkillRequirement` reads the AutoLearnAll levels only when the recipe also has AutoLearnAny (its loop sits behind a null check of the AutoLearnAny list), so a recipe with only AutoLearnAll and no craft skill is researched at 0 (Forge_Spoons in 42.23.0).
- The `CanAlwaysBeResearched` tag means level 0.
- Inventive lowers the research level by 2 and the auto-learn level by 1.
- Meeting the level in any one of the recipe's skills is enough.

How `parser/rules.py` applies it (assumptions the lab checks with the rule): rounding is Java's half-up, not Python's; a script-set `ResearchSkillLevel` replaces the computed level; levels stay within 0 to 10, and Inventive can take a research level to 0 (auto-learn levels stay at least 1); `CannotBeResearched` means no level.

### Derived indexes
- **Made by** (item pages, recipe search, craft path) is built from all outputs, including every `output` in a mapper's `pairs`.
- **Used in** is built from every recipe's components, including "Any of" alternatives and tag groups (an item is "used in" a recipe if any of its tags or alternatives accept it). An item reachable only through a mapper shows as craftable and lists the mapper recipe under "made by", with the input that produces it.
- **Research from output** includes mapper outputs. That the game allows research from any recipe that outputs the item via its output mapper is read from code, **unverified**; it is part of the lab's research-rule dataset.
- Builds don't produce items, so they appear under "used in" for their inputs but never under "made by".

### Test cases (Rob's)
| Recipe | Id | Expectation |
|---|---|---|
| Add Remote Trigger to Bomb | `AddCraftedTriggerToBomb` | Mapped (`bobOmb`), 5 pairs: each bomb in → the same bomb with a remote trigger out (`Base.PipeBomb` → `Base.PipeBombRemote`) |
| Forge block from chunk | `Forge_Block_From_Chunk` | Mapped (`metalType`): `Base.IronChunk` → `Base.IronBlock`, `Base.SteelChunk` → `Base.SteelBlock`, default `Base.IronBlock` |
| Dry Medium Leather | `DryMediumLeather` | Mapped (`DryLeatherMedium`), 5 pairs (wet → dry) |
| Construct Advanced Forge | `Advanced_Forge` | Build, object `Advanced_Forge` |
| Forge bar into rod | `ForgeBarIntoRod` | Two mapped outputs keyed by one input (`mappers[MetalType;ScrapType]`): `Base.SteelBar` → `Base.MetalBar` + `Base.SteelChunk`, `Base.SteelBarHalf` → `Base.SteelRodHalf` + `Base.SteelPiece`. The report lists `ScrapType`'s pair `Base.IronChunk = Base.IronBar`, whose input the keyed line doesn't accept |
| Dry Basil | `DryBasil` | Item output `Base.BasilDried` with quantity `{ min: 1, max: 20 }`; the input `Base.Basil` has the same range |

## Schema rules

- `meta.schema` is an integer. Any breaking change bumps it; `schema.py` regenerates `web/src/types/data.ts`.
- Item IDs are always full types (`Base.Nails`). The parser normalizes count prefixes (`10:Base.Nails`) and missing modules, so the web code doesn't need `IID()`.
- Recipe outputs, component IDs and tag item lists all use the same ID form.
- Every recipe keeps `file` (source path) for traceability.

## Checks

- `parser/schema.py` validates types and required fields, fails on unknown fields.
- `tools/data-diff.py v1.json data/core.json` compares against v1 during Phases 1–4. Expected differences are listed in the script with a reason.

## Changelog

`parser/diff.py` compares the previous data with `data/` by id and writes `data/changes/<game_build>.json`. It compares field by field, so changes read as gameplay changes, not text diffs. The exact shape is in SCHEMA.md.

```powershell
python parser/diff.py --from <previous data folder>
python parser/diff.py --from-v1 C:\temp\Recipies\build\almanac.json C:\temp\Recipies\build\sources.json
```

`parser/run.py` runs it after every parse that writes data:
- **New game build:** the data being replaced is first copied to `parser/out/prev/<game_build>/` (local, not committed) and the new data is compared with it.
- **Re-parse of the same build:** the file is regenerated against its original `from` (v1's files, whose paths are in `parser/config.json`, or the snapshot), so a file always describes one step. If that `from` is not on the PC, the file is left alone and the run says so.

Detected:
- Recipes added, removed, renamed (same inputs and outputs, new id; uncertain matches are reported as "removed X / added Y, possibly renamed", never claimed)
- Unlock routes: auto-learn levels, research items/output/level, books, granted by occupation/trait
- Inputs, outputs, quantities, tools kept, station, time
- Traits and occupations: cost, XP, granted traits/recipes, exclusions
- Crops: seasons, best/bad months, cold hardiness
- Obtain sources (craftable, loot, forage, farming, animals, fishing) and, once parsed, foraging focus/zone changes
- Translation-only changes are counted per language, not listed
- Parser corrections: differences caused by a parser fix rather than a game change carry `"source": "parser"` (game changes carry `"source": "game"`). The site shows them as corrections ("now shown: Dry Medium Leather makes …"), never as regressions or patch changes. The rule: equal scripts and Lua hashes on both sides mean `parser`. A parser fix that lands with a game patch is not separated; re-parse the archived old inputs first if that matters.

```json
{
  "schema": 1,
  "baseline": "v2",
  "from": { "game_build": "42.22.2", "parsed_at": "2026-11-27" },
  "to":   { "game_build": "42.23.0", "parsed_at": "2026-12-15" },
  "summary": { "recipes": { "added": 8, "removed": 1, "renamed": 0, "changed": 23 }, "…": "…" },
  "changes": [
    { "kind": "recipe", "id": "Forge_Nails", "change": "autoLearn.any", "source": "game",
      "before": [["Blacksmith", 3]], "after": [["Blacksmith", 2]],
      "verify": ["recipe:Forge_Nails#auto_learn"] }
  ],
  "notes": []
}
```

- Structured, not prose: the site renders sentences in each language from translated names.
- `change` is the `core.json` field path; `before` and `after` are the whole values.
- `notes` are hand-written context; re-running the diff keeps them.
- `verify` lists fact ids in `data/verify/<game_build>.json`; the changelog never embeds verification results. One change can need several facts (a mapped output has one per pair).
- **Baseline: v1's data read Nov 27, 2026.** `data/changes/42.22.2.json` compares it with the committed 42.22.2 data. Both come from the same game files, so all 1,910 entries are corrections: outputs on 485 recipes, inputs on 58, research from output on 246, and 1,121 items that are now craftable. Each must be a correction listed in `tools/data-diff.py`, or the diff fails. The 38 recipes whose result is decided in Lua are included (before: nothing, after: `unknown`).
- Older builds can be backfilled later from Steam beta branches if wanted. Retanaru's 42.8.1 notes stay as hand-written history, marked as such.

## Engine verification (lab)

The lab's ClaudeBridge mod is the probe (D14). Almanac checks are a Lua file of ops added to ClaudeBridge on the lab PC. This repo holds only the **fact-check specs**, the **output schema**, the **sandbox profile** and an **ingest stage**; no mod code and no transport.

### Lab export (the contract)
- **Location (lab PC):** `C:\claudebridge-lab\exports\almanac\<game_build>\<dataset>.json`. Raw bridge outputs go beside it in `evidence\`, local only, never committed.
- **File:** a `meta` block and a `records` list (SCHEMA.md, Lab export file). The meta block:
```json
{ "schema": 1, "dataset": "mapper_outputs", "game_build": "42.22.2", "run_date": "2026-12-10",
  "bridge_version": "…", "inputs": { "scripts": "sha256:…", "translate": "sha256:…", "lua": "sha256:…" },
  "sandbox_profile": "sha256:…", "save": "…", "seed": 12345 }
```
- **Sandbox profile:** defined in this repo (`lab/sandbox-profile.json`); the lab records its hash. A file run under a different profile hash is rejected.
- **Ingest:** `parser/stages/lab.py` validates the schema and refuses a file whose `game_build`, scripts or Lua hashes, or sandbox profile differ from this repo's (a translations difference only warns), and any record whose `expected` no longer matches `core.json`. Accepted records are written to `data/verify/<game_build>.json`. Full rules: SCHEMA.md, Ingest.
- The local model never writes to `data/`; only the ingest stage does, from validated lab output. Nothing from the lab reaches the site without the diff review.

### Map export
The lab's map export has two parts:
- **Traps:** the lab scans the game's map files offline (no save, so no sandbox profile) and writes a CSV, one row per trap sprite: `x,y,z,type,sprite,cx,cy,map,kind,source`. `python parser/traps.py --csv <file> --game-build <build> --scanned-at <day>` turns it into `data/traps.json` (SCHEMA.md) and refuses a scan of another game build or an item `core.json` does not have. Published: trap objects placed in the map itself (`kind` `object`, `source` `map`). Left out and counted in `left_out`: traps in seeded basements (`source` `basement`; their place differs per save, so the count is that of the lab save the scan read) and trap sprites with no trap object (`kind` `floor_decal`: the mouse traps, which the lab checked in game are decoration). Traps rolled into floors or containers are per-save and never shown as fixed.
- **Map tiles and labels:** `node tools/map-fetch.mjs <dashboard> <static repo dir> <game_build> <map json>` copies them from the lab dashboard's trap map (it serves the game's own map pyramid). Tiles go to the static repo as `map/tiles/<game_build>/<level>/tile<x>x<y>.png` (256 px; level 0 is one pixel per square, each level up halves that; D16). `python parser/map.py --map <map json> --game-build <build>` writes `data/map.json` (SCHEMA.md): the 64 place labels (town, place, building, forest, water) and, per level, the tiles that exist, so the site asks only for those. Rob pushes the static repo; tiles never enter this repo.
- **Trap photos:** one in-game screenshot per published trap, taken by the lab in a debug game of the scan's build: the trap at the center, the player, cursor, UI and zombies hidden, midday, clear weather, room lights on, and lighting switched off (full-bright) so squares the player never saw still show. Delivered to `C:\claudebridge-lab\exports\almanac\<game_build>\trap-photos\` as `<x>_<y>_<z>.jpg` (1280×720) plus `trap-photos.json` (a `meta` block with `game_build`, and `photos`: one record per trap with `x, y, z, item, file, width, height, sha256, taken_at, note`; `file` is null for a trap the lab could not photograph). `parser/traps.py --photos <folder> --static <static repo>` refuses an index of another build, a record whose square and item are not a published trap, a wrong size or file name, a hash that does not match, or a trap listed twice; it copies the photos to the static repo as `traps/photos/<game_build>/<x>_<y>_<z>.jpg` and marks each trap that has one (SCHEMA.md). The lab's notes stay in its index; the site shows only the photo. Rob pushes the static repo.
- **Leather rugs:** the same scan with the rug sprites (`rugs_animals_*`) writes `map_leather.csv`, one row per rug tile, with three more columns: `anchor` (the rug's north corner tile as `x_y_z`; a rug is a whole sprite grid of 1, 4 or 9 tiles), `tiles` and `photo`. `type` is the tile's `CustomItem`, the item a pickup gives; picking up any tile takes the whole rug as one item, and the lab checked in game (Dec 20, 2026) that the pickup gives that item and needs no tool. `floor_decal` rows are loose pieces of incomplete rugs, which can't be picked up. `python parser/leather.py --csv <file> --game-build <build> --scanned-at <day> [--photos <leather-photos> --static <static repo>]` writes `data/leather.json` (SCHEMA.md): one entry per published rug at its anchor; basement rugs (counted by rug) and loose pieces (by tile) go into `left_out`. It refuses a rug whose tiles don't add up (count, item or anchor row). Photos: one per rug, centered on it, named after its anchor, indexed by `leather-photos.json` like the trap photos, checked the same way and copied to `leather/photos/<game_build>/`; `HIDDEN_PHOTOS` in the stage lists photos the site leaves out because the rug can't be seen, with why.
- **Greenhouses:** the scan's rooms whose RoomDef name, lowercased, contains "greenhouse" (the test in `SFarmingSystem:changeHealth`, which also needs the square to be indoors) write `map_greenhouses.csv`, one row per room: `room,z,x1,y1,x2,y2,squares,cx,cy,source` (bounds, floor squares, a floor square near the middle that is inside the room, and `map` or `basement`). The lab checked all 26 of 42.23.0 in game (Dec 20, 2026): the room name is "greenhouse" and the middle square is not outside. Player-built rooms have no RoomDef, so only the map's own greenhouses count. `python parser/greenhouses.py --csv <file> --game-build <build> --scanned-at <day> [--photos <greenhouse-photos> --static <static repo>]` writes `data/greenhouses.json` (SCHEMA.md); basement rooms go into `left_out`. It refuses a room not named greenhouse, a middle outside the bounds, squares that don't fit, or two rooms with one middle. Photos: one per room, centered on its middle, indexed by `greenhouse-photos.json` like the trap photos, checked the same way and copied to `greenhouses/photos/<game_build>/`.
- **Power:** the same scan with the generator, propane tank and propane barbecue tiles writes `map_power.csv`, one row per object: `x,y,z,kind,type,has_tank,sprite,source`. Generators are the tiles whose pickup gives one of the four generator items (`appliances_misc_01_0` to `_15`), standing tanks those giving `Base.PropaneTank`, barbecues those with the `propaneTank` property (`appliances_cooking_01_36` to `39` with their tank, `44` to `47` without, as `IsoBarbecue.isSpriteWithPropaneTank` decides). From the game code, checked in game on all 750 by the lab (Dec 22, 2026): a map generator becomes a real one when its square first loads (`MOGenerator.lua`) with no fuel and condition 100, except the old generator, whose condition is rolled 1 to 100 per save; a barbecue's tank fuel is rolled 0 to 1,200 minutes per save. Not in the scan: the generators the game adds per save the first time a garage, storage unit, shed, garage storage or farm storage room is seen (`IsoCell`, chance 1 in 7 or 1 in 4, shifted by the GeneratorSpawning option: about 440 per save at 4, the Apocalypse preset), and loot. `python parser/power.py --csv <file> --game-build <build> --scanned-at <day> [--photos <power-photos> --static <static repo>]` writes `data/power.json` (SCHEMA.md); basement objects go into `left_out`. It refuses an unknown kind, a generator or tank whose item doesn't fit, a barbecue sprite it doesn't know or whose `has_tank` disagrees with it, an item `core.json` lacks, or two objects on one square. Photos: one per object, indexed by `power-photos.json` like the trap photos, checked the same way (with the kind) and copied to `power/photos/<game_build>/`; `HIDDEN_PHOTOS` lists the barbecue whose building had burned in the lab's save.
- **Zombie population:** the lab reads, in a new world, each map cell's Target population from the game's debug population window ("Effective / Target") at the cell's first load, for all 4,065 cells, under Rob's TGSRR sandbox settings and under the default ones (Rob's method, Dec 21, 2026). It writes `zpop/targets_tgsrr.csv` and `zpop/targets_default.csv` (`cell_x,cell_y,target,effective`) with `notes_targets.md`. `python parser/zombies.py --tgsrr <file> --default <file> --game-build <build> --read-at <day>` writes `data/zombies.json` (SCHEMA.md) with the cells above 0; nothing is computed from the reads, and the site says nothing about how the game arrives at them (Rob's call, Dec 22, 2026), only, per Rob the same day, that they are the zombies in the cell, not counting the zombies inside buildings. It refuses a repeated cell, a value that isn't a whole number from 0 up, or worlds of different sizes.
- **Tiles:** a `map/tiles/<game_build>/` folder in the static repo's layout (D16). Rob copies it into `bonzy-almanac-static` and pushes. Tiles never enter the site repo or the v2 build.

### Verification record
`data/verify/<game_build>.json` has a header (game build, sandbox profile, ingested datasets) and a `facts` map keyed by fact id (`<kind>:<id>#<field>`, e.g. `recipe:Forge_Nails#research_level`, `recipe:<id>#mapper:<Mapper>:<input>`; the full list is in SCHEMA.md). One record:

```json
"recipe:DryMediumLeather#mapper:DryLeatherMedium:Base.SheepLeather_Fur_Tan_Wet": {
  "status": "verified", "dataset": "mapper_outputs",
  "op": "craft", "op_version": "1.0", "bridge_version": "…",
  "expected": "Base.SheepLeather_Fur_Tan", "observed": "Base.SheepLeather_Fur_Tan", "roll": null,
  "run_date": "2026-12-10", "evidence_sha256": "…", "note": null
}
```

- `status`: `verified`, `contradicted`, `unreachable` (the bridge can't do it) or `error` (the run failed). Never a boolean.
- **Rolled ops** (`lootRoll`, `forageRoll`) store `roll` (`counts`, `n`, `seed` and the `tolerance` rule used), not a single observed value.
- A record counts **only for the game build and game files it ran on**. A new build, or changed scripts or Lua, starts with nothing verified (SCHEMA.md, Ingest).
- The site shows each fact's state; anything without a `verified` record shows "Not yet checked in game".

### Ops
| Op | Checks |
|---|---|
| `skills` + learn/research checks | research and auto-learn levels, Inventive, research from mapper outputs |
| `craft` | mapper outputs, components, quantities, kept tools |
| `place` | builds (may be `unreachable`) |
| `lootRoll` | lootable flags, spawn odds |
| `forageRoll` | foraging focus/zone data |
| `teleport` + `inspect` | location facts |
| `animal` | genes |

The engine functions behind the learn/research checks (assumed names `canLearn` / `canResearch`) must be **confirmed in the decompiled source for the lab's build and shown to return a value in game** before any spec names them.

### Dataset order
1. **Research/auto-learn rule check** (Research rule, above), including research from mapper outputs. The same first run also checks which definition the game uses for each of the 13 duplicate item ids.
2. **Mapper outputs:** for every `mapped` recipe, `craft` once per `pairs` input and report the actual output. Each recipe's run includes **one deliberately wrong expected output, which must come back `contradicted`**; if it doesn't, the whole recipe's results are discarded as unreliable. Builds: `place` once and confirm the object, or record `unreachable`.
   Variable-quantity recipes: one `craft` check with `flags[ItemCount] mode:destroy` on the input and one without (Basil, Sage or Thyme).
3. Everything else (loot, forage, animals, locations).

The expected value of every fact in datasets 1 and 2 is in `lab/expected/<game_build>.json`, written by `tools/lab-expected.py` with the ingest stage's own `expected_value`; the lab copies these into its records' `expected`.

### Scheduling and rules
- Almanac ops enter the lab's queue as ordinary spec-to-mod tasks after the lab's first pipeline mod. They are not a parallel project.
- Debug mode, the repo's sandbox profile, throwaway saves only; never a stream save.
- Anything not reachable from Lua is `unreachable`, never guessed.
- Map-wide sweeps run as overnight batches.

## Game patches

1. Archive the new build's inputs (Input archive, above).
2. Run the parser. It records `game_build`, `parsed_at` and input hashes, and skips work if the hashes are unchanged.
3. `diff.py` writes `data/changes/<game_build>.json`; review it and add `notes`.
4. Queue lab checks for changed rules; ingest the lab export for the new build.
5. Review `content/` flagged by the `reviewed_at` warning.

Patch-day automation (D11, later): the lab writes a branch and a diff summary locally; Rob pushes and opens the pull request. No GitHub token on the lab PC.
