# CLAUDE.md: working on The Bonzy Almanac v2

You are Claude (Opus or Fable), and you do all of v2: design, implementation, tests and review of your own work. Read `README.md`, then the docs it lists, before your first edit. `docs/CONVENTIONS.md` is binding. This file covers only what the docs don't: how to work here, where things stand, and what's next.

## Roles

- **Rob:** product calls, pushes and deploys. Any command you give him is **PowerShell**.
- **Claude (you; Opus or Fable):** everything else. There is no separate reviewer and there are no handoff files (D17). Decisions come from Rob in the session and are recorded in `docs/DECISIONS.md`.
- **Lab:** ClaudeBridge on BON-PLAY-01. It delivers exports to `C:\claudebridge-lab\exports\almanac\<game_build>\`. You never write mod code.

## Commands (PowerShell, from the repo root)

```powershell
npm install                                   # once
npm run check                                 # typecheck + data schema check + i18n check + data, i18n and rule tests
npm test                                      # browser tests (Playwright, Chromium) against a fresh build
npm run build                                 # dist/
npm run serve                                 # build, then http://127.0.0.1:4173/
npm run shots -- "#items"                     # screenshots/ at 420 and 1200 px, for Rob to look at
python parser/run.py --scripts C:\temp\Recipies\archive\42.23.0\scripts --translate C:\temp\Recipies\archive\42.23.0\translate --lua C:\temp\Recipies\archive\42.23.0\lua --game-build 42.23.0 --parsed-at 2026-12-15   # parse the current build from its archive
python parser/diff.py --from parser/out/prev/42.22.2   # rebuild data/changes/42.23.0.json (keeps its notes)
python parser/leather.py --csv \\BON-PLAY-01\almanacexports\almanac\42.23.0\map_leather.csv --game-build 42.23.0 --scanned-at 2026-12-20 --photos \\BON-PLAY-01\almanacexports\almanac\42.23.0\leather-photos --static C:\dev\bonzy-almanac-static   # leather map data and photos
python parser/greenhouses.py --csv \\BON-PLAY-01\almanacexports\almanac\42.23.0\map_greenhouses.csv --game-build 42.23.0 --scanned-at 2026-12-20 --photos \\BON-PLAY-01\almanacexports\almanac\42.23.0\greenhouse-photos --static C:\dev\bonzy-almanac-static   # greenhouse map data and photos
python parser/power.py --csv \\BON-PLAY-01\almanacexports\almanac\42.23.0\map_power.csv --game-build 42.23.0 --scanned-at 2026-12-21 --photos \\BON-PLAY-01\almanacexports\almanac\42.23.0\power-photos --static C:\dev\bonzy-almanac-static   # generators and propane map data and photos
python parser/zombies.py --tgsrr \\BON-PLAY-01\almanacexports\almanac\42.23.0\zpop\targets_tgsrr.csv --default \\BON-PLAY-01\almanacexports\almanac\42.23.0\zpop\targets_default.csv --game-build 42.23.0 --read-at 2026-12-22   # zombie population map data
python parser/traps.py --csv \\BON-PLAY-01\almanacexports\almanac\42.23.0\map_traps.csv --game-build 42.23.0 --scanned-at 2026-12-18 --photos \\BON-PLAY-01\almanacexports\almanac\42.23.0\trap-photos --static C:\dev\bonzy-almanac-static   # trap map data and photos
node tools/map-fetch.mjs http://127.0.0.1:8765 C:\dev\bonzy-almanac-static 42.22.2 C:\temp\map-42.22.2.json   # map tiles + labels from the lab dashboard
python parser/map.py --map C:\temp\map-42.22.2.json --game-build 42.22.2   # -> data/map.json
python parser/icons.py --game-build 42.23.0 --scripts C:\temp\Recipies\archive\42.23.0\scripts     # item, trait and build icons -> the static repo, and data/icons.json
python tools/lab-expected.py                  # lab/expected/<build>.json: expected values for the lab's datasets (after a parse)
node tools/bugs-check.mjs                     # the bug tracker's list, content/bugs.json (npm run check runs it too)
node tools/bug-issues.mjs                     # GitHub suggestions labeled bug-approved that aren't on the bug tracker yet
npx wrangler@4 deploy --config worker/wrangler.toml   # the vote Worker (worker/; D19), once Rob's Cloudflare login is set up
python parser/run.py --v1                     # v1's unchanged parser -> parser/out/v1/
python tools/data-diff.py C:\temp\Recipies\build\almanac.json C:\temp\Recipies\build\sources.json   # v1 parity; only meaningful on 42.22.2 data (later builds add game changes)
python parser/diff.py --from-v1 C:\temp\Recipies\build\almanac.json C:\temp\Recipies\build\sources.json   # regenerate the first changelog
```

- The parser is stdlib Python and must run on 3.10.
- If the input hashes haven't changed, it says so and leaves `data/` alone.
- Each run writes `parser/out/report.md`. Read it after every parse.
- A parse that writes data also writes or refreshes `data/changes/<game_build>.json` (DATA.md, Changelog).

## Inputs (never commit, never copy into the repo)

| Input | Path |
|---|---|
| Archived inputs, per build | `C:\temp\Recipies\archive\<build>\{scripts,translate,lua}` plus `manifest.json` (DATA.md, Input archive). 42.23.0 is complete; 42.22.2 has scripts and translations, and only the farming Lua |
| Live game | `C:\Program Files (x86)\Steam\steamapps\common\ProjectZomboid` (`media\scripts\generated`, `media\lua`, `media\lua\shared\Translate`); the build is in `%USERPROFILE%\Zomboid\console.txt` (`version=`) |
| Decompiled Java | `C:\dev\ZomboidDecompiler\bin\output-42.23.0\source` (Vineflower 1.11.2: `ZomboidDecompiler.bat <game folder> <out>`); 42.22.2 in `...\bin\output\source` |
| v1 data, for `data-diff.py` | `C:\temp\Recipies\build\almanac.json` and `sources.json` |
| v1 site repo | `C:\dev\bonzy-almanac` (live at https://bonsai0t.github.io/bonzy-almanac/) |

## State (18 Dec 2026)

- **Data contract:** `docs/SCHEMA.md`, reviewed on 5 Dec 2026 with its four conditions applied, and kept in step with `parser/schema.py` since.
- **Phase 0:** done.
- **Phase 1, done:**
  - the parser stages: `scripts`, `farming`, `sources`, `derive` and `packs`;
  - `schema.py`, which validates the data and generates `web/src/types/data.ts`;
  - `rules.py`, the research rule;
  - the lab ingest stage, with the stale-verify-file drop;
  - `tools/data-diff.py`;
  - `parser/diff.py`, the changelog, with its schema type;
  - tests in `tests/parser` and `tests/lab`;
  - UI strings in `i18n/<code>.json` (28 languages, 255 keys), imported once from v1 with `tools/i18n-import.mjs` and the mapping table `tools/i18n-map.json`;
  - `tools/i18n-check.mjs`, with tests in `tests/i18n`.
- **Hand-written content:** `content/credits.json` (7 texts), `content/metal.json` (118 texts: gates, steps, blockers), `content/xp.json` and `content/effects.json` (labels for the 38 recipes whose result the game's code decides, from the lab's code reading of Dec 18, 2026), each in 28 languages; credits and metal were imported from v1 by `tools/content-import.mjs`. Nothing is left in v1's language packs.
- **Phase 2, done:** the shell (`web/src/app`), the shared modules (`web/src/core`), and browser tests in `tests/web` covering all 28 languages at 420, 1200 and 1650 px.
- **Phase 3, done:** all six pages.
  - Metalworking path (`web/src/pages/metal`, `content/metal.json`, the shared tree parts in `web/src/widgets/tree` and `web/src/widgets/popup.ts`, `tests/web/metal.spec.ts`, parity tree in `tests/parity/metal.json`);
  - Build a character (`web/src/pages/build`: `model.ts` holds the rules, `index.ts` the page; `tests/web/build.spec.ts`, parity builds in `tests/parity/builds.json`);
  - Items and recipes (`web/src/pages/items`, the recipe and research blocks and how-to-get markers in `web/src/widgets`, the research rule in `web/src/core/rules.ts`, indexes in `web/src/core/derive.ts`, `tests/web/items.spec.ts`, parity lists in `tests/parity/search.json`). The craft path button already links to `#path:<id>`;
  - Credits (`web/src/pages/credits`, `content/credits.json`, `tests/web/credits.spec.ts`);
  - Craft path (`web/src/pages/path`: `model.ts` holds the path rules, `index.ts` the page; `tests/web/path.spec.ts`, parity paths in `tests/parity/paths.json`);
  - Growing seasons (`web/src/pages/seasons`, `web/src/widgets/season-table.ts`, `tests/web/seasons.spec.ts`, parity numbers in `tests/parity/seasons.json`). Build a character uses the same season table.
- **Trap map, done** (Rob approved it on Dec 6, 2026): `parser/traps.py` turns the lab's offline map scan into `data/traps.json` (79 placed traps; basement traps, which differ per save, and 13 decorative mouse traps left out), and `web/src/pages/traps` draws them over the game's map, shows the lab's in-game photo of a chosen trap (79 of 79, in the static repo under `traps/photos/42.23.0/`),, in the lab dashboard's colors, with labels, a Near column, wheel and keyboard zoom, search, and the view kept in the address. Map tiles (6,577) are in the static repo, `C:\dev\bonzy-almanac-static`, on GitHub as BonSAI0t/bonzy-almanac-static with Pages on; labels and the tile index are in `data/map.json`. The Indie Stone's credit sentence shows under the map (D7). Tests: `tests/parser/test_traps.py`, `tests/parser/test_map.py`, `tests/web/traps.spec.ts`. 
- **Leather map, done** (Rob's calls on Dec 19-20, 2026; D20): `parser/leather.py` turns the lab's rug scan into `data/leather.json` (133 placed animal-skin rugs, each picking up as one tanned fur leather; 3 basement rugs and 96 loose pieces left out), and `web/src/pages/leather` shows them with the trap map's widget (`web/src/widgets/point-map.ts`), filtered and colored by animal, with the lab's photos (132; one, behind a glass door, left out in `HIDDEN_PHOTOS`) in the static repo under `leather/photos/42.23.0/`. Tests: `tests/parser/test_leather.py`, `tests/web/leather.spec.ts`.
- **Greenhouse map, done** (Rob's request, Dec 20, 2026; D20): `parser/greenhouses.py` turns the lab's scan of rooms named "greenhouse" (the room test in `SFarmingSystem:changeHealth`, checked in game on all 26) into `data/greenhouses.json` (26 rooms, 803 squares, none in basements), and `web/src/pages/greenhouses` shows them with the same widget, filtered by size, with the farming rules under the intro and the lab's 26 photos in the static repo under `greenhouses/photos/42.23.0/`. Tests: `tests/parser/test_greenhouses.py`, `tests/web/greenhouses.spec.ts`.
- **Maps page, done** (Rob's call, Dec 21, 2026; D20): the trap, leather and greenhouse maps are layers of one page, `web/src/pages/maps` on `widgets/point-map.ts`, turned on and off with buttons and kept in the address (`#maps:<layer>+<layer>:<x>,<y>,<width>`); the old `#traps`, `#leather` and `#greenhouses` addresses open it with that layer. Generators and propane joined on Dec 22, 2026: `parser/power.py` turns the lab's power scan into `data/power.json` (74 generators, 100 standing propane tanks, 576 propane barbecues, 511 with their tank; all checked in game), shown as two layers from `web/src/pages/power`, with 749 photos in the static repo under `power/photos/42.23.0/` (one barbecue, whose building had burned in the lab's save, left out in `HIDDEN_PHOTOS`). The zombie population joined the same day as two cell layers, TGSRR and default (`parser/zombies.py`, `data/zombies.json`, `web/src/pages/zombies`): each map cell's Target population at the start of a new game, as the lab read it from the game's debug population window, all 4,065 cells per world; they start off. Only the numbers are shown, nothing about how the game arrives at them (Rob's call, Dec 22, 2026). Tests: `tests/web/maps.spec.ts`, `tests/parser/test_power.py`, `tests/web/power.spec.ts`, `tests/parser/test_zombies.py`, `tests/web/zombies.spec.ts`.
- **Game code:** decompiled Java and archived Lua per build (Inputs table).
- **Lab share:** `\\BON-PLAY-01\almanacexports` is `C:\claudebridge-lab\exports`, read-only. Its `_found` folder holds the trap scan.
- **Committed `data/`** is build 42.23.0 (Steam patch of Dec 15, 2026), parsed with `--parsed-at 2026-12-15`: every item the scripts define (5,093), 1,166 recipes. `data/changes/42.23.0.json` lists its 45 game changes from 42.22.2, with notes. `data/traps.json` is the lab's 42.23.0 rescan of Dec 18, 2026 (the map's traps are unchanged); `data/map.json` and its tiles stay 42.22.2, since the patch left the map images and labels alone (allowed: never newer than the data).
  - Output is byte-identical whatever the Python hash seed, and the same on the cloud copy as on Rob's PC.
- **Committed `data/changes/42.22.2.json`** is the first changelog: v1's Nov 27 data against the baseline. 1,910 entries, all `"source": "parser"`, each a listed correction.
- **Bug tracker** (D19, Rob's call on Dec 18, 2026): `web/src/pages/bugs`, `content/bugs.json` (the debug Ctrl-key crash, fixed in 42.23.0; the ground-target outline miss, not checked yet, lab clip queued (Rob's go, Dec 18, 2026); the controller-aim cross deadzone (identified by somewhatfrog), not checked yet, lab check with a virtual gamepad (ViGEmBus) and somewhatfrog's class swapped in and out queued after it; and a test bug that stays up for good, Rob's call), the vote Worker in `worker/`, deployed Dec 18, 2026 on Rob's Cloudflare account at https://bonzy-almanac-votes.bonzy-almanac-v2.workers.dev (D1 `bonzy-almanac-votes`, `VOTER_SECRET` set, never written down), `tools/bugs-check.mjs`, `tools/bug-issues.mjs`. Tests: `tests/web/bugs.spec.ts`, `tests/worker`, `tests/content`. The privacy page (`web/src/pages/privacy`, `content/privacy.json`, `/privacy/`) is the YouTube app's privacy link; keep it true when a service changes. Browser tests stub every workers.dev request (`stubVotes` in `tests/web/helpers.ts`). The Google upload app is set up (Dec 18, 2026; D19) and its client JSON is in the lab's `secrets` folder. Rob greenlit the lab's uploader and per-patch bug checks the same day, after its race-track work; the lab rule now lets bug-check clips go to his channel, unlisted. Waiting on Rob: more approved bugs. When the lab's `bug-checks.json` arrives, write the ingest (into each bug's `checks`) and show Rob first.
- **Waiting on the lab:** in-game checks of the 38 effect labels (`oncreate.json` records move from "code" to "code+game"); the research_rule and mapper_outputs datasets (Rob confirmed Dec 18, 2026; expected values in `lab/expected/42.23.0.json`), whose files ingest with `--lab`. A second TGSRR world's population read (about 3.6 h of lab time) waits for Rob's call; parts 1-3 are delivered and on the Maps page. Push-dodge for a planned Combat page: the lab's controlled sweep came in on Dec 20, 2026 (from behind, a plain shove landing about 0.2-0.6 s before the bite's hit check dodged 34 of 90; the aimed shove never did), and Rob parked it the same day; no clips are uploaded. Lab requests go to the lab's architect session (SendMessage); the overseer renews daily.

## Next, in order

1. **Phase 5: features** (PLAN.md, BACKLOG.md). Done so far: item and trait icons, The Indie Stone's credit in every footer, the Building page (`web/src/pages/buildings`, `tests/web/buildings.spec.ts`), build icons, and the Experience page (`web/src/pages/xp`, `content/xp.json`, `tests/web/xp.spec.ts`). Phase 4 is done: v2 went live on Dec 6, 2026 at https://bonsai0t.github.io/bonzy-almanac/, as commits on top of v1's history in `bonzy-almanac` (`C:\dev\bonzy-almanac`), published by its GitHub Actions workflow. `almanac-v2` still holds the full v2 history; which repo later work happens in is Rob's call (until then, mirror each change into `bonzy-almanac` as one commit with the same tree).

Show Rob screenshots at 420 and 1200 px when a phase or a page is done; layout and wording are his call.
Not yours to start:
- The fact-check specs come from the lab side. `lab/sandbox-profile.json` (approved Dec 18, 2026) is the lab's file, committed byte-for-byte: never edit it.
- The patch-day pipeline (D11).

## Rules that bite

- **Docs:** they show the current state only. Rewrite, never append. A changed decision gets its entry rewritten plus one line under Superseded (CONVENTIONS.md, Docs). If code and a doc disagree, fix the doc in the same commit.
- **Contract changes:** change `docs/SCHEMA.md` and `parser/schema.py` together, and run `python parser/schema.py` to regenerate the TypeScript types.
- **Corrections:** every new difference from v1 goes into `CORRECTIONS` in `tools/data-diff.py` with a reason, or the diff fails.
- **Python:** stdlib only. A new dependency needs a DECISIONS.md entry (`lupa` for the foraging stage is the known future case).
- **Licensing:** never commit game files, Lua, translation files or decompiled code. Game images go only in the separate `bonzy-almanac-static` repo (D7, D16).
- **Commits:** you commit (Rob's call, Dec 6, 2026): one commit per concern, a page per commit, once `npm run check` and `npm test` pass. Never push; Rob pushes and deploys.
- **Spelling:** US spelling. English dates are written "Nov 27, 2026".
