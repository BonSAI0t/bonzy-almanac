# Architecture

## Repo layout

```
almanac-v2/
  parser/               Python. Game files -> data/*.json. Runs locally only.
    run.py              Single entry point: python parser/run.py --scripts <dump> --translate <path> --lua <path> --game-build <build> [--lab <dir>]
    config.json         Default input paths, and v1's data files for the first changelog
    scriptfile.py       Script dump reader (block tree)
    stages/             scripts.py, farming.py, sources.py, derive.py (assembles core.json), packs.py (language packs), lab.py (ingests lab exports)
    rules.py            Research and auto-learn rules (DATA.md, Research rule)
    v1/                 v1's parser, unchanged; `run.py --v1` reproduces v1's data for tools/data-diff.py
    schema.py           Validates output; writes web/src/types/data.ts
    diff.py             Previous vs new data -> data/changes/<game_build>.json
  data/                 Generated, committed. Input to the web build. Never hand-edited.
    core.json           Recipes, items, tags, skills, profs, traits, crops, sources
    meta.json           Schema version, game build, parse date
    lang/<code>.json    Game-name translations per language
    changes/<build>.json  Changelog per game build
    verify/<build>.json   Engine verification records per game build (from the lab)
  i18n/                 Hand-maintained UI strings
    en.json             Source of truth
    <code>.json         One per language
  content/              Hand-authored data: metalworking gates/nodes, blockers, credits, ways to earn XP, recipe effect labels, the bug tracker's list (bugs.json), the privacy page (privacy.json), tips, guides
  web/
    index.html          Static shell, no inline JS
    src/
      main.ts           Boot: load data, init i18n, mount shell, start router
      config.ts         Site name, addresses, staticBase
      app/              shell.ts, router.ts, theme.ts, live.ts, lang-picker.ts, context.ts (what a page is given)
      core/             i18n.ts, langs.ts, content.ts, data.ts, store.ts, dom.ts, format.ts, text.ts, names.ts (display names), derive.ts (made by, used in, taught by, granted by), recipe-index.ts (what a search matches a recipe by), rules.ts (the research rule)
      widgets/          season-table.ts, recipe-block.ts, research-block.ts, obtain.ts, popup.ts (the details dialog over a tree), tree/ (edges.ts, highlight.ts)
      pages/            index.ts (the page table), items/ ("Items and recipes"), buildings/, build/, xp/ ("Experience"), seasons/, metal/, path/, maps/ (the Maps page), traps/, leather/, greenhouses/, power/ and zombies/ (its layers), bugs/ ("Bug tracker"), changes/, credits/, suggest/, privacy/  (one folder each)
      styles/           main.css (imports the rest in order), tokens.css, base.css, one .css per widget and page
    public/             logo/, flags/ (one PNG per language), fonts/ and fonts.css (self-hosted, D18), theme-init.js, robots.txt, og-image.png, Google's verification file, and v1's metalworking chart PNG (kept at its address)
  worker/               The bug tracker's vote Worker (Cloudflare): src/index.js (plain JavaScript, no build step), schema.sql (D1), wrangler.toml
  lab/                  Fact-check specs, lab export schema, sandbox profile. No mod code (the mod is ClaudeBridge on the lab PC).
  tools/                build.mjs (esbuild), seo.ts (search and AI files, run by build.mjs), serve.mjs (serves dist/ locally), screenshots.mjs, i18n-check.mjs, bugs-check.mjs (the bug list's fields), bug-issues.mjs (approved GitHub suggestions not on the list yet), i18n-add.mjs (adds a string to all 28 files), i18n-import.mjs and i18n-map.json (the one-time v1 import), content-import.mjs (v1's hand-written content), data-diff.py, translate-todo.mjs
  tests/                parser/ and lab/ (Python unittest), i18n/, worker/ and content/ (Node test runner), web/ (Playwright), parity/ (what v1 shows, recorded from v1's data)
  docs/
```

## Data flow

```
game files (local, not in git)
  -> parser/run.py
  -> data/*.json  (committed)
  -> tools/build.mjs (esbuild bundles web/src, copies data/, i18n/, public/; tools/seo.ts writes sitemap.xml, llms.txt and llms-full.txt and fills the page head and no-JavaScript text from data/, with the site's own name and rule code)
  -> dist/        (static site, any host)
```

CI starts from committed `data/`, so it never needs the game files.

## Runtime design

- **Boot:** `main.ts` fetches `data/core.json` and `data/meta.json` in parallel with the chosen language (`data/lang/<code>.json` + `i18n/<code>.json`), and checks `meta.schema` against the schema version compiled into the bundle. A mismatched schema or a failed load shows an error banner and mounts no page. English UI strings are compiled into the bundle, so a language that fails to load, or lacks a key, shows English.
- **Language choice:** the saved one (`bz_lang`), else the first browser language the site has, else English.
- **State:** no globals. Each page module exports a function returning `{ mount(root, ctx, route), unmount() }`; `pages/index.ts` is the table of them. `ctx` carries `data`, `names` (game names in the current language), `lang`, `t()` and `tHtml()`, `store` and `live`. Pages don't import each other.
- **Twitch live state:** one watcher (`app/live.ts`) asks Twitch every two minutes about the site's channel and any channel a page has asked it to watch. The header and the Credits page subscribe to it.
- **Router:** hash-based (`#items`, `#item:<id>`, `#recipe:<id>`, `#buildings`, `#building:<id>`, `#path:<id>`, `#build`, `#seasons`, `#metal`, `#maps` or `#maps:<layer>+<layer>:<x>,<y>,<width>` (either part left out when it is the default: the layers last on, else all, and the whole map), `#credits`). v1's `#recipes` and any unknown hash are rewritten to `#items`, and the old `#traps`, `#leather` and `#greenhouses` (with or without a view) to `#maps:<that layer>`, so old links keep working. Router calls `unmount` on the old page and `mount` on the new one.
- **Language switch:** loads the new language, re-mounts the shell and the current page with a new `ctx`. No page holds translated strings across a switch; pages read game names from `ctx.names`.
- **Game names:** a language's pack holds only what the game translates, so `ctx.names` is English with that language laid over it (`withEnglish` in `core/data.ts`). `ctx.namesEn` is English alone, so a search also finds the English name.
- **Filters:** Items and recipes and Build a character keep their filters and the build in storage under v1's keys (`rf`, `build`, `bf`), so they survive a reload and carry over from v1; Building keeps its own under `bdf`; the logo link clears them, as in v1. Growing seasons keeps its filters in memory between visits and forgets them on reload, as v1's form fields did; the logo link calls each page's `reset()`.
- **Opening an item:** a page may have `update(route)`. When the address changes but the page does not (`#items` to `#item:<id>`), the page is told and keeps its list and search; without `update` it is mounted again.
- **Items and recipes on a phone:** the list and the chosen item take turns; the chosen item has a link back to the list. On a wide screen both show, and with nothing chosen the first result is open.
- **Building:** `pages/buildings`, the sister of Items and recipes, with the same layout and phone behavior. It lists every build recipe (`kind: "build"`: what the build menu places), sorted by category and name (the two builds the game gives no category last), each with its category and craft skills; filters for search, category, skill and level, and unlock route (shared with Items and recipes through `skillAndViaPass` in `pages/items/search.ts`). The chosen build shows its recipe block. A tag in it ("Any hammer") opens Items and recipes searching for that tag. Build recipes are still found on Items and recipes too, but every link to a build opens it on Building (`recipeHref` in `core/links.ts`): Items and recipes' list and its "used in" and teaches lists, Build a character's results, and the Build pill on any recipe block. A metalworking step with builds lists them under "Building:" in its details box.
- **Experience:** `pages/xp`, how each skill earns XP, with the Items and recipes layout and phone behavior. A big tilted BETA stamp, "Expect inaccuracies" and "(AI slop warning)" under it, sits by its title (Rob's call, Dec 6, 2026). The list is the skills under the skills panel's six groups (`GROUPS` in `pages/xp/model.ts`, each skill's parent in `PerkFactory`; the group names come from the language packs). The chosen skill (`#xp:<skill>`) shows: the ways to earn it other than recipes, each with its XP (`content/xp.json`, hand-written from the game's Lua and Java with the file and line); every recipe that awards it, largest award first, linking to the recipe or build; a training plan (`picks`, `climb` in `pages/xp/model.ts`) that ranks those recipes by what a craft uses up (inputs in use or destroy mode and fluids; tools kept are free; an item the game uses up a use at a time, or a tag of only such items, is shown as uses): for each level the recipe open at that level with the most XP per item used up and how many crafts reach the next level at a chosen starting bonus and trait (Fast or Slow Learner, or Crafty: the game rules out Crafty with either, so picking one clears the other), a “learn it first” mark on picks that have to be learned (recipe XP takes every multiplier, `CraftRecipe.addXP`, checked against 42.23.0), plus the recipes whose materials are all renewable; repairs and sharpenings (an input flagged `IsDamaged` or `IsSharpenable`) can only be made when an item needs it, so they stay out of the plan and are listed apart (an obtain flag of foraged, farmed, animals or fishing, or water); its skill books with their levels and multipliers; the XP for each level and the running total (the values in `PerkFactory.init` times 1.5, as `PerkFactory.AddPerk` stores them; Fitness and Strength need far more); and the multipliers that apply to all XP (occupation and trait bonus, Fast and Slow Learner, Pacifist, Crafty, protein, the Fitness weight limit, books, sandbox settings, sleep; `IsoGameCharacter.XP.AddXP`). A recipe block lists the XP a recipe gives, each skill linking here.
- **Suggestions:** `pages/suggest`, a short form (which page, idea or error, a title, details) whose button opens a new issue on the site's GitHub repo (`config.repoUrl`) with the text filled in, plus the game build and site language. The site is static and stores nothing; the visitor posts it on GitHub, with a GitHub account (Rob's choice, Dec 6, 2026).
- **Privacy:** `pages/privacy`, from `content/privacy.json`: what stays on the device (local storage), and what each outside service receives (GitHub Pages, GoatCounter, Twitch and decapi.me, the vote Worker on Cloudflare, YouTube), plus the lab's YouTube uploads, each with its policy link. It is not a tab: every footer links it, and `web/public/privacy/index.html` forwards `/privacy/` to `#privacy`, the address the lab's YouTube upload app gives Google as its privacy policy (D19). A new service or a new kind of stored data means rewriting this page in the same commit.
- **Bug tracker:** `pages/bugs` (D19) fetches `content/bugs.json` when opened (copied into `dist/` by `build.mjs`, and read by the vote Worker from the live site, so only listed bugs can be voted for). A warning box says the bugs are not confirmed by The Indie Stone. The intro says the list is mainly for bugs the lab can recheck automatically after each patch (Rob, Dec 18, 2026). Each bug is one row: a still (`<staticBase>bugs/<id>.jpg` when its `image` is true, a "?" without one or when it fails to load), the title, the status and the vote button; the title or the still opens the rest below it in place (what happens, how to reproduce it, the build it was first seen in, when it was approved, links to an official report, a community fix (a mod, credited) and its GitHub suggestion, and its patch checks, newest build first, each with a result (still there, fixed, unclear) and a Watch button that puts a `youtube-nocookie.com` player in the card; nothing loads from YouTube before that), plus a link to the bug itself. The latest check's result is the bug's status. Fixed bugs are hidden until "Show fixed bugs" is ticked (when every listed bug is fixed, the list says so); the list sorts by votes or newest (both kept, and cleared by the logo link). `#bug:<id>` opens one bug highlighted, even a fixed one. Votes: when the list's `votes_api` is set, the page reads `GET <api>/votes` (every count, and which bugs this visitor voted for today) and votes with `POST <api>/votes/<id>`; a voted button stays pressed for the day, and the order doesn't change under the pointer. If the Worker can't be reached, counts and buttons are hidden with a note. `worker/src/index.js` checks the Origin (`ALLOWED_ORIGINS`), turns `CF-Connecting-IP` into the day's voter id (D19), keeps one row per day, voter and bug in `ballots`, and folds finished days into `totals` at 00:05 UTC.
- **Shared tree:** metalworking and craft path both use `widgets/tree/` for column layout, SVG edges and hover/selection highlighting. Each page supplies its own node model and box renderer. See DECISIONS.md D3.
- **Popup:** one `widgets/popup.ts` used by both tree pages: bottom-third placement, backdrop, Esc, keep the selected node visible.
- **Maps page:** `pages/maps` is `widgets/point-map.ts` (a button beside the zoom hides the list so the map takes the full width, kept like the filters) with seven layers, `trapsLayer`, `leatherLayer`, `greenhousesLayer`, `generatorsLayer` and `propaneLayer` from `pages/power`, and `zombiesLayer` and `zombiesDefaultLayer` from `pages/zombies` (cell layers, `cells: true`: each map cell a shaded square under the dots in its band's color, tokens `--zom-*`, chosen by a press inside it when no dot is near; off until turned on; `data/zombies.json`, `loadZombies`); for the point layers, (both read `data/power.json`, `loadPower`; generators are colored by kind, tokens `--gen-*`; propane by standing tank or barbecue with or without its tank, tokens `--propane-*`, a barbecue named by that since it is no item) (each with its own data, colors, filters, words and notes; D20). Buttons turn layers on and off; with several on, each layer's dots are one color (tokens `--layer-*`) and the list and words are the page's own (`maps.*`); a layer on alone uses its own colors, filters and words, and its notes open. The layers on are kept like the filters, until the logo link. A layer whose data fails to load is turned off with a note. `pages/traps` fetches `data/traps.json` when first opened (`loadTraps` in `core/data.ts`), not at start; `pages/leather` fetches `data/leather.json` (`loadRugs`) and draws each rug at its middle (a rug of 4 or 9 squares is named by its north corner), colored and filtered by animal (tokens `--rug-*`; young animals with their adults), with the lab's photos at `<staticBase>leather/photos/<build>/<x>_<y>_<z>.jpg`; `pages/greenhouses` fetches `data/greenhouses.json` (`loadGreenhouses`) and draws each greenhouse at its middle square, colored and filtered by size (tokens `--glass-*`), named by its size instead of an item (the widget's `name` option), with the farming rules in a second paragraph (`more`) and photos at `<staticBase>greenhouses/photos/<build>/<x>_<y>_<z>.jpg`. The trap map draws the traps as dots on a grid of world squares in one SVG, one color per trap type (tokens `--trap-*`, the lab's colors), and lists them beside it with a search box. Zoom with the buttons, the wheel (at the pointer), double-click or the keys; move by dragging or with the arrow keys. A row and its dot select each other; a press on dots drawn over each other lists every trap there. Choosing traps, on the map or in the list, opens a popup over the page (`widgets/popup.ts`, centered; ×, Escape or a press outside closes it and keeps the choice) with the trap's name, place and the lab's in-game photo of its spot (`<staticBase>traps/photos/<build>/<x>_<y>_<z>.jpg`, SCHEMA.md), linked to the full size; traps chosen together are listed there, one photo at a time. A photo that fails to load is left out. The view is kept in the address as `#traps:<x>,<y>,<width>` (written with `replaceState`, so no history entries), so a link opens the same place. `pages/traps/map-layer.ts` puts the game's map under the dots: `data/map.json` (fetched with the traps, optional) gives the labels and which tiles exist; the coarsest tiles are always drawn and a finer level is added as you zoom in, all from `staticBase` (D16). Towns are labeled from afar, other places closer in, and each trap is listed near a place. Without the map data or the images the page falls back to the grid (D7).
- **Persistence:** `core/store.ts` wraps localStorage with `bz_` keys, same names as v1 so saved builds and settings carry over.

## Layout (D13)

v2 is item-first. It must show everything v1 shows (information parity), not copy v1's layout.

- **Header:** one bar with the logo (the link back to the start, which also clears stored filters), the site name, game build and data date, a tilted red "v2 · New & improved!" stamp (`app/stamp.ts`, decoration only, with its words in the page's language), Twitch link, language and theme; the page links sit in a row under it. Both wrap on a narrow screen, where the date stacks under the site name so the stamp still fits on the first row, where the Twitch link and the language button shorten to "Twitch" and a flag. Results start near the top: the site's one-line description is in the footer, not the header.
- **Page links:** Items and recipes, Build a character, Growing seasons, Metalworking path, Credits. Craft path appears once a path has been opened, as in v1.
- **Footer:** the description with the data date, the AI disclosure, the translation note (not in English), "made by", the license line, The Indie Stone's credit sentence (`widgets/indie-credit.ts`, in English, on every page because game icons appear across the site)), the view count, and the build stamp: "Site build <n> · <id>", where `tools/build.mjs` reads the built repo's commit count (it rises with every push; the deploy checks out the full history) and the commit's short id, linked to that commit on GitHub. Without git both read "dev".
- **Items and recipes page:** search covers items, recipes, magazines and traits. Left column: item list. Right column: the chosen item, then a "Made by" block per recipe, then "Used in". Columns stack on a phone. Recipes with no item output (builds, unknown) are found by recipe name and open directly.
- **`widgets/recipe-block.ts`** is the one recipe display, used on item pages, search results and the craft path. It carries everything the v1 card does: craft needs (all skills), auto-learn with all/any and the Inventive level, literature by name and id, components with quantity, alternatives ("Any of"), kept/destroyed/wear flags, how-to-get markers on every component, what it makes, the source file, the craft path button, and its verification state.
- **`widgets/research-block.ts`:** full width. What you need (skills joined by "or", with the Inventive level), then what to hold, grouped by display name with a variant count (`Shin Guard ×10`), each a link. The group and its count cover only the variants that teach this recipe. An expander, closed by default, lists every variant by id.
- **Item page for a variant** shows its id beside the name and its own "Researching this teaches" list.
- **"Used in" ships with the first item page:** collapsed to a count plus the first ten recipes, with "show all"; built from every recipe's components, including "Any of" alternatives and tag groups.
- **Verification state** on each recipe: "Not yet checked in game" until `data/verify/` says otherwise.
- **How-to-get markers are v1's icons** (craftable, lootable, forageable, farmable, animals, fishing).
- **Kept from v1:** how-to-get legend, "include recipes everyone knows", the unlock-route filter, "my skill" highlighting, the caveat line.
- **Identity unchanged:** v1's palette, Barlow Condensed headings, IBM Plex text and ids, the book logo. The logo's purple is the only added color, used for "new" and verification marks.

## Static assets (D16)

Game images are not in this repo. They live in the public repo **`bonzy-almanac-static`**, served by GitHub Pages at `https://bonsai0t.github.io/bonzy-almanac-static/`:

```
bonzy-almanac-static/
  README.md                         The Indie Stone's credit sentence and link to their terms
  map/tiles/<game_build>/<level>/tile<x>x<y>.png
  icons/<kind>/<game_build>/...     later: trait icons and similar
```

- **One setting:** `staticBase` in the site config holds that address. Pages build every tile and icon URL from it, so changing host is a one-line change.
- **A folder per game build** keeps old links working after a map update.
- **Map tiles:** the lab's full pyramid, five levels, 256 px tiles, level 0 at 1 px per game tile (19,968 × 16,128 px); about 6,577 tiles, roughly 56 MB as PNG (estimate).
- The v2 build never fetches or copies the static repo. If images fail to load, pages fall back to data-only views.
- Any page showing game images carries The Indie Stone's credit sentence and link on the page itself (D7): every page has it in the footer, and the trap map also under the map.

## Styling

- `styles/tokens.css`: colors, fonts and spacing as custom properties, light and dark (system, plus manual override), same values as v1.
- **Item, trait and build icons:** `widgets/item-icon.ts` puts an item's own icon (20 px; 40 px on the item page heading) before its name in the item list, on item pages, in recipe components and outputs, and in craft paths, from `staticBase` (D16). `data/icons.json` is loaded with the data; an item whose icon isn't listed, or any item when that file can't be read, shows its name alone. Tag groups ("Any hammer") have no single icon. Build icons (`buildIcon`, 32 px; the build menu's own, from `data/icons.json` `builds`) sit before each build's name in the Building list and in a build's recipe block, wherever it is shown. Trait icons (`traitIcon`, 18 px, the game's own size) sit before each trait's name on Build a character: in both trait lists and in the chosen-trait chips, the occupation's own traits included. Each trait list shows the picked traits first, then those a pick or the occupation rules out (greyed, saying why), then the rest (a Reddit suggestion, Dec 6, 2026). A picked trait can bring another (`traits` in core.json: Weight Gain gives Overweight, Weight Loss gives Underweight). Those show as chips ("From …"), count for starting skills, and rule out what they rule out; a trait is also greyed when a trait it would bring clashes with the build (`build/model.ts`: `activeTraits`, `excludedBy`).
- **View counter:** `app/views.ts`. GoatCounter's script loads only when the page is served from `config.liveHost`, so tests and local builds never count; page changes count as `/#<page>` (craft paths as `#path`). The footer shows the public total and hides the line if it can't be read.
- **Deploy:** `.github/workflows/deploy.yml` runs `npm run check`, `npm test` and `npm run build` on every push to `main` and publishes `dist/` to GitHub Pages (D8).
- Fonts are served from the site itself (`public/fonts/`, D18): Latin, Latin Extended and Cyrillic subsets. Barlow Condensed has no Cyrillic, and none of the three covers Thai, Chinese, Japanese or Korean; those fall back to system fonts, as in v1.
- One stylesheet per widget/page, imported in order by `styles/main.css` and bundled to `dist/main.css`. No inline styles in TS except computed positions.
- Breakpoints: 620, 820, 980 px (v1's), defined once as constants.

## Build outputs

- `dist/` static site for hosting.
- `dist/feed.xml` and `dist/changes.json`: changelog feed generated from `data/changes/`.
- `dist-single/index.html`: everything inlined into one file, for the claude.ai artifact preview and offline use. Same source, different esbuild settings.

## Dependencies

Dev only: `typescript`, `esbuild`, `@playwright/test`. Runtime: none. Adding any dependency needs a DECISIONS.md entry.
