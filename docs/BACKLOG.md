# Backlog

Features for after parity (Phase 5), from `suggestions-to-add.txt` in v1. Cheapest first within each group.

## Ready after parity

| Feature | From | Needs |
|---|---|---|
| "What's changed" page, inline "changed in" badges, feed | Bonzy | Changelog data from Phase 1 (D10) |
| Building: a picture of each build, as placed in the world | Rob | Its sprites from `SpriteConfig` (parser), cut from `Tiles2x.pack` and assembled for multi-tile objects into the static repo (D16) |
| "What's changed": show the 38 "result decided in Lua" corrections as one collapsed line, not 38 | Bonzy | Part of the page above; filter on `outputs` entries whose new value is `unknown` |
| Per-recipe effect labels for those 38 recipes ("repairs the item", "opens the can") in place of the generic "the game decides" line | Bonzy | The lab's reading of the `RecipeCodeOnCreate` functions, then a hand-written file in `content/` keyed by recipe id |
| Engine verification labels on the site | Bonzy | Lab datasets via ClaudeBridge (D11, D14); runs alongside the phases |
| Patch-day automation (lab branch + diff summary; Rob opens the PR) | Bonzy | After fact checks (D11) |
| Trap map: an in-game photo of each trap's spot, shown when the trap is chosen | Bonzy | The lab takes the photos (DATA.md, Map export, Trap photos); then a parser stage and the page |
| Book map links (each book links to its place on the almanac's own map) | bringr | The map page (it reads position from the URL) and book locations from a lab dataset |
| Foraging tab: search an item, items per category | Bonzy | Parser stage for foraging categories, zones and chances. Run the game's foraging Lua with a stubbed `forageSystem.addForageDef` (e.g. via `lupa`), not regex, because the Lua builds defs in loops; `lupa` needs a DECISIONS.md entry since the parser is stdlib only. Hidden categories (DeadAnimals, FishBait, ForestGoods, ForestRarities, Junk) must be mapped to the visible focuses. |
| Foraging: floor-item bonuses (wood finds sticks more often, etc.) | Bonzy | Research in decompiled source first, then parser stage |
| Genes and propane spawns | bringr | Two parser stages (animal genetics, propane in loot tables) |
| Guides: combat, how to play, with YouTube links | SoGoodBonzy | `content/guides/` Markdown + renderer, D6 decision |

## Parked

| Feature | Blocker |
|---|---|
| Tips box (rotating tip of the day, from the Inventive/Caveat box) | Waiting on tips |

## Moved into the port

- Full item list (bringr): now the "Items and recipes" page itself (D13, Phase 3).
- Recipe search "see all": settled by D13. Each component shows its full "Any of" list, and each item page lists every recipe that makes or uses it.

## v1 fixes to carry over

(Add an entry whenever v1 gets a logic fix during the rework.)
- v1 parser leaves 474 of 1,166 recipes with no output (85 learnable): it drops `mapper` outputs (also emptying research-from-output and missing mapper-only items in "craftable") and drops `item variable[1:20]` lines on both inputs and outputs (33 drying recipes). Not fixed in v1; fixed in v2 Phase 1 (D12, SCHEMA.md).
- GoatCounter (site code `bonalmanac`): carried over (`app/views.ts`, footer `footer.views`).
- Research level with no craft skill: v1 used two thirds of the auto-learn level, as the game does; v2 had drifted and was fixed to match (DATA.md, Research rule).
