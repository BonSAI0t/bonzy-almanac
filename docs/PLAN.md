# Plan

## Why

v1 is one ~1,000-line HTML template with inline CSS and JS, 1 MB of inlined data, global state shared by six pages, and edits made by exact-string replacement. Its build scripts and translation sources live outside the repo. It works, but each new page or data source now costs more than it adds, and nobody but the original author (and Claude, mid-session) can safely change it.

## Goals

1. **Same information, safer to change.** v2 shows everything v1 shows (information parity, D13) in a new item-first layout, before adding features.
2. **Everything needed to rebuild is in the repo**, except the game files themselves (see DATA.md).
3. **One module per concern.** A page, a widget, a data loader or a parser stage can be changed without reading the rest.
4. **Automated checks** catch breakage before deploy: types, missing translations, layout overflow, JS errors.
5. **Cheap to add** a page, a data source, a language string or a guide.

## Non-goals

- No UI framework (React, Svelte, etc.) unless a feature needs shared interactive state across pages. See DECISIONS.md D1.
- No backend, accounts or server-side storage.
- No new visual identity: v1's palette, fonts and logo carry over. The layout changes to item-first (D13); nothing else is redesigned during the port.
- No new features until Phase 4 is done, except fixes.

## Phases

Each phase ends with a working build. Stop at any phase boundary and the repo is still in a good state.

### Phase 0: Bootstrap
- Create the repo, docs (this set), `package.json`, `tsconfig.json`, esbuild script, `.gitignore`, `.gitattributes` (LF in repo).
- Copy v1's parser (`almanac_parse.py`, `langpacks.py`, `sources_parse.py`) into `parser/` unchanged.
- **Exit:** `npm run build` produces an empty page; `python parser/run.py` produces the same JSON v1 uses.

### Phase 1: Data pipeline
- Restructure the parser into stages (scripts, translations, farming, sources, packs) with one entry point.
- Define the data schema (DATA.md) and emit `data/core.json`, `data/lang/<code>.json`, `data/meta.json`.
- Add a schema check (Python) and generated TypeScript types.
- Move v1's UI strings into `i18n/` as JSON (I18N.md).
- `meta.json` with `game_build`, `parsed_at` and input hashes; every date on the site and in SEO files comes from it.
- `diff.py` changelog stage, with v1's Nov 27, 2026 data as the baseline.
- Fix the v1 output gap: parse `itemMapper` blocks, give builds their own output kind, mark the rest `unknown`, write the parser report (DATA.md, Recipe outputs). Differences from v1 here are recorded as parser corrections.
- `parser/stages/lab.py` (ingest lab exports into `data/verify/`), `lab/` specs, export schema and sandbox profile.
- **Exit:** generated data matches v1 field-for-field except listed corrections (diff script passes), mapper/build test cases pass, translations validate.

### Phase 2: Shell and shared pieces
- App shell: header, language picker, theme, Twitch live check, page links, router, footer, error banner.
- Shared modules in `core/`: `i18n`, `store` (localStorage), `dom` helpers, `format`, `data`.
- Browser tests (Playwright) and the screenshot tool.
- **Exit:** shell renders in all 28 languages with no overflow at 420/1200/1650 px; page links route to placeholder pages.

### Phase 3: Port pages
Port one page at a time, in this order (simplest first, each a separate commit). Recipe search becomes **Items and recipes** in the item-first layout (D13). A shared widget (`recipe-block`, `research-block`, obtain markers, component list, skill chips, verification badge, popup, tree layout and edges) is built with the first page that uses it, so it is never written without something to render and test it:
1. Credits
2. Growing seasons
3. Items and recipes
4. Build a character
5. Metalworking path
6. Craft path

- Rob sees screenshots of each page when it is ported.
- **Exit per page:** the information-parity checklist in TESTING.md passes for that page.

### Phase 4: Parity and cutover
- Full parity run against v1 (TESTING.md).
- Done: SEO files (robots, sitemap, llms, JSON-LD, OG image, the no-JavaScript text, Google's verification) built from the data by `tools/seo.ts`; the view counter and its footer line; the deploy workflow (`.github/workflows/deploy.yml`).
- **Cutover:** v2's tree becomes one new commit on top of v1's history in `bonzy-almanac` (Rob, Dec 6, 2026), prepared on a local branch `v2` that nothing serves. Rob switches the repo's Pages source to GitHub Actions, then pushes the branch to `main`; the workflow tests and publishes it. Until then the live site is untouched. To go back: revert that commit and switch the source back to the branch.
- Rob looks over the parity run before cutover.
- **Cutover checklist:** the static repo `bonzy-almanac-static` is on GitHub with Pages on, and the trap map shows its map tiles at the live address (D16; without them the map is a grid). The trap map carries The Indie Stone's credit sentence under the map (D7, `indieStoneCredit` in `web/src/config.ts`).
- **Exit:** v2 live in v1's repo and at v1's address (D8). Done Dec 6, 2026.

### Phase 5: Features
Work through BACKLOG.md, cheapest first. Done: item, trait and build icons; the Building page and the Experience page (Rob's requests, Dec 6, 2026). Next: the "What's changed" page and feed (data already exists from Phase 1).

### Side track: lab (ClaudeBridge)
- **Now:** archive hashed inputs per game build (DATA.md, Input archive). No patch-day pipeline against v1.
- **Fact checks first (D11, D14):** almanac ops are added to ClaudeBridge as ordinary spec-to-mod tasks after the lab's first pipeline mod. Order: research-rule check, then mapper outputs, then the rest. Output goes through the lab export contract in DATA.md.
- **Patch-day automation later:** the lab writes a branch and diff summary locally; Rob pushes and opens the PR. No GitHub token on the lab PC.

### Side track: local model benchmark
Before any v2 task goes to the local Qwen model, build a 10–15 task benchmark (D15). Candidates have a machine oracle: parser stages checked against v1's data, language-pack tooling, widget ports with parity tests, bridge ops. One function or stage per task. Claude keeps the schema, specs and review.

## Working rules for the rework

- Claude follows CONVENTIONS.md. If a rule gets in the way, change the rule in a commit with a reason, don't ignore it.
- Every decision that isn't obvious gets an entry in DECISIONS.md.
- v1 gets fixes only while v2 is in progress. A v1 fix that touches logic gets a matching BACKLOG.md note so v2 picks it up.
- Claude commits; Rob pushes and deploys, in PowerShell.

## Roles

- **Rob:** product calls, taste, pushes and deploys.
- **Claude (Opus / Fable):** design, all implementation, tests and parity checks, and review of its own work against these docs (D17).
- **Lab:** engine checks and datasets, delivered as files under the contract in DATA.md.
