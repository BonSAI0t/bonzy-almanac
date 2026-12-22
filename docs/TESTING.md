# Testing

## Commands

| Command | Runs |
|---|---|
| `npm run check` | `tsc --noEmit`, data schema check, i18n check, data tests, i18n tests, rule tests. No browser needed |
| `npm run test:rules` | `tests/rules/`: `web/src/core/rules.ts` gives what `parser/rules.py` gives for every recipe |
| `npm run i18n:check` | `tools/i18n-check.mjs` on `i18n/` (rules in I18N.md, Tooling) |
| `npm run test:i18n` | `tests/i18n/`, Node's built-in test runner: each checker rule on small made-up files, the committed `i18n/` folder, and the mapping table |
| `npm test` | The Playwright suite in `tests/web/`: builds the site, serves `dist/` with `tools/serve.mjs` and runs Chromium against it. Once per machine: `npx playwright install chromium` |
| `npm run shots -- "#items"` | Screenshots of the given pages into `screenshots/` (not committed): 420 and 1200 px, light and dark, in en, fr, th and ru |
| `python parser/schema.py` | Data schema validation; regenerates `web/src/types/data.ts` |
| `npm run test:data` | Parser output, changelog, research rule (`tests/parser/test_rules.py`), item and trait icons (`tests/parser/test_icons.py`: PNG round trip, cutting a sprite from a pack into its frame, the item, trait and build icon rules, UI skins read with nested blocks, the committed `icons.json`, which covers every trait and build), trap and map tests (`tests/parser/`) and lab ingest tests (`tests/lab/`), Python stdlib `unittest`, run against committed `data/` |
| `python tools/data-diff.py <v1 almanac.json> <v1 sources.json>` | v1 vs v2 data comparison (Phases 1–4); every difference is a listed correction or fails |
| `python parser/diff.py --from-v1 <v1 almanac.json> <v1 sources.json>` | Regenerates the first changelog; fails on a difference that is not a listed correction |

## Playwright matrix

- **Widths:** 420, 1200, 1650 px.
- **Themes:** light, dark.
- **Languages:** the shell in all 28 at all three widths (loads, no JS errors, no overflow, no missing strings, the language list stays on screen); page suites in en, de, jp, th, ru, ar (covers Latin, CJK, Thai script, Cyrillic, regional variant).
- **Network:** Twitch calls, the view counter's total and every static-repo image are stubbed, so tests are deterministic and never count a visit.

## Every page must pass

1. No uncaught JS errors or console errors.
2. No horizontal page scroll at any width.
3. Every visible string is translated (no raw keys, no `data-i18n-missing` in non-English builds).
4. Keyboard: tab order reaches all controls; Esc closes popups.

## Information-parity checklist (Phase 3/4, D13)

v2 must show every piece of information v1 shows, in the new layout. Layout, position and wording may differ; information may not go missing. For each page, compare v1 and v2 with the same stored settings:

- **Items and recipes** (replaces recipe search):
  - Search: result counts for 10 fixed queries/filter combos; "steel bar" ranks Cast Steel Bar first; clicking a component opens it; the craft path button routes. Builds and unknown-output recipes are findable by name.
  - Every recipe block shows: craft needs (all skills), auto-learn all/any with the Inventive level, literature name and id, components with quantity, "Any of" alternatives, kept/destroyed/wear flags, how-to-get markers (v1's icons) on every component, what it makes, source file, craft path button, verification state.
  - Research block: needed skills joined by "or" with the Inventive level; items to hold grouped by display name with variant counts that cover only the variants teaching that recipe; an expander listing variant ids.
  - Item pages: "Researching this teaches" per variant id; "Used in" with a count, the first ten and "show all", including "Any of" and tag matches.
  - Kept from v1: how-to-get legend, "include recipes everyone knows", unlock-route filter, "my skill" highlighting, caveat line.
  - Done: `tests/web/items.spec.ts` against `tests/parity/search.json` (the recipes v1 lists for 16 fixed searches and filters, recorded by `tests/parity/record-search.mjs`). Differences from v1: "Researchable", "steel bar" and "Park Ranger" list more recipes because of mapper outputs; "Profession / trait" and "No listed route" match v1: a grant covers only the recipe it names, as in the game, which compares the names exactly (`IsoGameCharacter.isRecipeKnown`; checked against 42.23.0); the Inventive level is labeled with the trait's name, not its icon (game images wait for the static repo, D16).
- **Build a character:** points, chosen traits, build line and auto-learned counts for 5 fixed builds; build line import round-trips. Done: `tests/web/build.spec.ts` against `tests/parity/builds.json` (points, starting skills, build line, known and auto-learned recipes, other knowledge, known seasons; recorded by `tests/parity/record-builds.mjs`). Differences from v1: with Inventive, an auto-learn level of 1 stays 1 (v1 made it 0), following `parser/rules.py`, so one recipe is no longer auto-learned at skill 0; a result row links to the recipe instead of carrying a collapsed component list. Trait icons show in both lists and the chips, and none when `icons.json` can't be read.
- **Growing seasons:** crop counts per month with and without bad months; known-by filter. Done: `tests/web/seasons.spec.ts` against `tests/parity/seasons.json` (every crop's twelve months, counts per month, counts per known-by choice), recorded by `tests/parity/record-seasons.mjs` from v1's `almanac.json`. One difference: crops are listed by name in the page's language; v1 kept the English order.
- **Metalworking path:** node count, edges per node, hover highlight sets, popup content for 5 nodes. Done: `tests/web/metal.spec.ts` against `tests/parity/metal.json` (every step's gate, needs, skills and badges; a line per need; the highlight sets and details of 5 steps; recorded by `tests/parity/record-metal.mjs` from v1's page code and data). Differences from v1: the details box shows each recipe as the full recipe block, which adds the station ("at Primitive or better Forge") to every recipe block on the site; the notes of "Maintenance 1", "Simple wooden tongs" and "Simple furnace", and the first gate's blocker, were corrected after the 42.23.0 check (only assembled tools need Maintenance 1; nails need pliers or metal tongs; either furnace casts the anvil), so the test reads those three notes from `content/metal.json`. The tree was redrawn to match (Rob, Dec 18, 2026): knapped tools, carved tools and the wooden tongs no longer need Maintenance 1, while Level Masonry (the stone maul) and the smithing hammer (assembled) do; the test patches those five steps' needs into v1's tree and derives the unlocks and highlight sets from them.
- **Craft path:** node count and recipe picks for 5 fixed recipes; "Use this" / "get it another way" change the graph as in v1. Done: `tests/web/path.spec.ts` against `tests/parity/paths.json` (every box, its recipe, ingredients, tools and column, before and after "Use this" and "Don't craft it"; recorded by `tests/parity/record-paths.mjs`, which runs v1's path rules on v1's data). Five recipes match v1 exactly. Two more (Construct Advanced Forge, Cast Blacksmith Anvil) are kept to show the allowed difference: v2 crafts a box through a recipe whose output comes from a mapper (Mix Bucket of Concrete, Extract Iron from Iron Ore), which v1 could not see; the test lists those boxes and checks the rest against v1. A box lists each alternative name once (v1 showed "Bucket / Bucket / Bucket").
- **Credits:** entries and links. Done: `tests/web/credits.spec.ts` checks names, link addresses, every idea's text, the live indicators, and the six test languages at all three widths. One deliberate difference: v1 ran the last word into the video link in translated languages ("dem VideoFrom Stone…"); v2 puts a space there.
- **Shell:** language picker, theme toggle, live indicator, home reset, the footer build stamp (commit count and id, linked).

Parity cases are recorded as fixtures in `tests/parity/` from v1 once, each by a `record-*.mjs` script beside it, then run against v2.

**Allowed differences:** recipe outputs, craftable flags, research-from-output and made-by/used-in lists may differ from v1 where v1 dropped mapper outputs or variable-quantity lines (DATA.md, Recipe outputs). These are listed in `tools/data-diff.py` as corrections and appear in the changelog with `source: "parser"`; they do not fail parity.

**Verification tests (`tests/lab/`):** one test per ingest rule in SCHEMA.md (Ingest): lab export schema; mismatched `game_build`, scripts or Lua hashes, or sandbox profile reject the file, and the rejection names the differing input; a translations mismatch only warns; a verify file whose header scripts or Lua hashes differ from `data/meta.json` has all its records dropped; unknown fact fields, missing subjects and stale `expected` values reject the record; a recipe group whose control isn't `contradicted` is dropped; rolled-op records carry `roll`.

**Output tests (`tests/parser/`):** the cases in DATA.md (Add Remote Trigger to Bomb, forge block from chunk, Dry Medium Leather, Construct Advanced Forge, Forge bar into rod, Dry Basil), plus: inputs carry `mappers` and outputs carry `flags`; every `mapper:` reference resolves to a block; `unknown` count doesn't rise without a note.

**Changelog tests (`tests/parser/test_diff.py`):**
- The committed `data/changes/42.22.2.json`: passes the schema; every entry is `parser`; the counts in SCHEMA.md hold; the DATA.md cases appear (Dry Medium Leather, Construct Advanced Forge, Dry Basil); every `verify` id is a fact of `core.json`.
- `parser/diff.py` on small made-up changes: nothing changed gives no entries; changed game files give `game`, equal ones `parser`; added and removed; a rename claimed only when certain, otherwise `possiblyRenamed`; translations counted, not listed; `notes` survive and output is byte-stable; the v1 guard rejects a difference that is not a listed correction.

**Experience:** `tests/web/xp.spec.ts` (every skill listed once under the six groups; a skill's address opens its ways, every awarding recipe largest first with the right link, its five books and multipliers, and the level table; Fitness and Strength totals; skills without recipes or ways say so; every skill opens and has some way to earn XP; each hand-written way names a game file and line; a recipe's XP links to its skill; the training plan's picks, crafts at two multipliers, choices kept between skills, recipes that cost nothing, per-use materials; the phone layout; six languages). New in v2, so there is no v1 parity.

**Bug tracker:** `tests/web/bugs.spec.ts`, with the list and the vote Worker stubbed (the warning; the empty committed list; sorting by votes and newest, kept after a reload; fixed bugs hidden until asked for, with no vote button; voting once, the pressed button, a bug already voted for today; votes unreachable; a video only after Watch, from `youtube-nocookie.com`; `#bug:<id>` highlighting, a fixed bug included, and an unknown id; a list that fails to load; six languages at two widths). `tests/worker/votes.test.mjs` runs the Worker against `node:sqlite` standing in for D1 (voter ids one-way and daily; one vote per bug per day, adding up across days; the daily fold keeps totals and drops ids; no IP stored; only listed bugs; refused origins). `tests/content/bugs.test.mjs` runs `tools/bugs-check.mjs` on the committed list and on each kind of mistake.

**Privacy:** `tests/web/privacy.spec.ts` (the footer link, hidden from the tabs, every section and policy link, `/privacy/` forwarding, four languages at two widths).

**Suggestions:** `tests/web/suggest.spec.ts` (the issue address, title and body from the form, with `window.open` caught; a title is needed; the link to earlier suggestions; six languages at two widths).

**Building:** `tests/web/buildings.spec.ts` (every build recipe listed and nothing else, uncategorized last; category, unlock, skill and search filters; filters kept across a reload and cleared by the logo; a build's address opens its recipe, the phone layout and the back link, an unknown id; a tag opens Items and recipes searching for it; build icons in the list and the recipe block, and none without `icons.json`; six languages at three widths). Links to builds: `tests/web/items.spec.ts` ("used in" links go to Building for builds and Items and recipes otherwise; the Build pill) and `tests/web/metal.spec.ts` (a step's builds link to Building). New in v2, so there is no v1 parity.

**Search and AI files, view counter:** `tests/web/seo.spec.ts` (head tags and structured data dated from `meta.json`, the no-JavaScript text, robots, sitemap, the llms files with one line per learnable recipe, the files kept from v1, the footer view total and its hidden state, and no counting off the live site).

**Lab expected values:** `tests/parser/test_lab_expected.py` (every value in `lab/expected/<build>.json` is what ingest expects from the committed `data/core.json`; every learnable recipe and every mapped pair is listed).

**Trap map:** `tests/parser/test_map.py` (labels and tiles read, sorted and once; water kinds merged; unknown kind refused; byte-stable; the committed file), `tests/parser/test_traps.py` (placed traps listed once and in order; seeded basements and floor decoration counted, not listed; unknown item, kind or source refused; byte-stable; photos matched to traps and refused on another build, square, item, size, hash or a repeat; the committed file, every trap with a photo) and `tests/web/traps.spec.ts` (a dot and a row per trap of `data/traps.json`, a color per type, type filter and search, selection both ways, the popup a chosen trap opens (its photo from the static repo, fitting the screen, closing by ×, Escape or a press outside, one photo at a time for traps on one spot, a photo that fails to load), overlapping traps, zoom by buttons, wheel and keys, drag, the view in the address and after a language switch, tiles from the static repo by zoom level and only those that exist, labels by zoom, the credit, the page with no images and with no map data, load failure, six languages at three widths). Browser tests never fetch game images: `tests/web/helpers.ts` answers every static-repo address with a 1×1 PNG. It is new in v2, so there is no v1 parity.

**Leather map:** `tests/parser/test_leather.py` (one entry per whole rug at its anchor, in order; basement rugs counted by rug and loose pieces by tile; a rug with a missing tile, mixed items, no anchor row, an unknown item or kind refused; byte-stable; photos matched to rugs, the hidden one left out, and refused on another square, item, size, hash or a repeat; the committed file) and `tests/web/leather.spec.ts` (the committed rugs; a dot at each rug's middle and a row; animal filters in the dots' colors; the popup's photo from the static repo, none for the rug without one; load failure; six languages at two widths). The map mechanics are tested once, in `traps.spec.ts`.

**Greenhouse map:** `tests/parser/test_greenhouses.py` (one entry per room at its middle, in order; basement rooms counted; a room not named greenhouse, an unknown source, a middle outside the room, squares that don't fit and two rooms with one middle refused; byte-stable; photos matched to rooms and refused on another square, size, hash or a repeat; the committed file) and `tests/web/greenhouses.spec.ts` (a dot at each middle square and a row named by size, with no item link; size filters in the dots' colors; the crop rules in its notes; the popup's photo from the static repo; load failure; six languages at two widths).

**Generators and propane:** `tests/parser/test_power.py` (one entry per object in order, generator and tank by item, barbecue by its tank; basement objects counted; an item that doesn't fit, an unknown barbecue sprite or a tank flag against it, an unknown kind or source and two objects on one square refused; byte-stable; photos matched to objects by square and kind, the hidden one left out, and refused on another square, kind, size, hash or a repeat; the committed file) and `tests/web/power.spec.ts` (the committed counts; generators named and linked by item, filtered by kind; propane filtered three ways, barbecues named by their tank and not linked, tanks linked; photos from the static repo, none for the burned-down barbecue; six languages at two widths).

**Zombie population:** `tests/parser/test_zombies.py` (cells above 0 in order with totals; a repeated cell, a negative or non-number value and worlds of different sizes refused; byte-stable; the committed file) and `tests/web/zombies.spec.ts` (the committed counts; TGSRR cells and rows, most populous first, the four bands; the default world's own bands and "1 zombie"; a press inside a cell chooses it, a dot near the press wins; six languages at two widths).

**Maps page:** `tests/web/maps.spec.ts` (the five point layers on from the Maps tab and the two zombie layers off; the list hidden and brought back, the map then taking the full width; one color each, no filters, notes closed; layers turned on and off and kept in the address with the view, the last one staying on, a layer alone bringing its filters, words and open notes; chosen things of a layer turned off let go; the old `#traps`, `#leather` and `#greenhouses` addresses, with a view; a layer that fails to load, and all of them; six languages at two widths). Each layer's own data, filters and photos are tested in its spec above.

## CI gates (GitHub Actions, D8)

Pull request: `npm run check` and `npm test`. Main branch: the same, then build and deploy. Deploy never runs if any test fails.
