# Decisions

Each entry shows the decision **as it stands now**. When a decision changes, rewrite its entry and add one line under Superseded at the bottom. Git has the full history. New decisions get the next number.

## D1: No UI framework
**Decision:** TypeScript + ES modules bundled with esbuild. No React/Preact/Svelte.
**Why:** Static reference site, one maintainer, no shared interactive state across pages. The pain in v1 is one big file and global state, which modules fix. A framework adds dependency churn and a second toolchain.
**Revisit when:** a feature needs live state shared across pages (e.g. an inventory that feeds recipe search and craft path).
**Status:** accepted.

## D2: Parser runs locally, CI starts from committed data
**Decision:** `parser/` runs on the maintainer's machine; generated `data/` is committed; CI builds, tests and deploys from it.
**Why:** The parser needs game files, which can't go in a public repo. Committed data also gives a readable diff per game patch.
**Status:** accepted.

## D3: Share tree internals, not one generic tree
**Decision:** `widgets/tree/` provides layout, edges, highlight and popup placement. Metalworking and craft path keep their own node models and box rendering.
**Why:** Metalworking is hand-authored and gated; craft path is computed and recursive. One generic component would need options that fit neither.
**Status:** accepted.

## D4: Data split into core + per-language files
**Decision:** `core.json`, `meta.json`, `lang/<code>.json` loaded at runtime, with a schema version check. A single-file build stays available for previews.
**Why:** Repeat visits cache data; patches diff cleanly; the page stops being 1.3 MB. Kept to few files to limit loading states.
**Status:** accepted.

## D5: Incremental port with parity gates
**Decision:** v2 is a separate repo; pages are ported one at a time and each must pass the information-parity checklist (D13) before the next. No new features until parity.
**Why:** Avoids a second-system rewrite that never ships. v1 stays live throughout.
**Status:** accepted.

## D6: Guides and translation
**Decision:** pending. Proposal: guides in English only, page frame translated; videos are English anyway.
**Status:** open, decide before the guides feature.

## D7: Game images
**Decision:** Game images (trait icons, map tiles) may be used when:
1. the page that shows them carries The Indie Stone's credit sentence, copied exactly from their terms page (https://projectzomboid.com/blog/support/terms-conditions/), with a link to those terms; on the map page itself, not only in the footer;
2. the site stays non-commercial;
3. the images stay outside the MIT license (they live in the separate static repo, D16).

The map is a full tile pyramid, because it needs tile-level zoom. Every feature must still work with no image; the trap map works as data alone. The credit sentence is section 2.2 of their terms (last updated Oct 6, 2022), kept in `web/src/config.ts` (`indieStoneCredit`) and the static repo's README, in English as written; the only change is the "(" their page lacks before the address. It is shown in every page's footer, since item and trait icons appear across the site, and under the map on the trap map page.
**Why:** The Indie Stone's terms allow use of game assets that promotes the game, is non-commercial and carries their credit wording. Rob checked them on 5 Dec 2026.
**Status:** accepted.

## D8: Hosting
**Decision:** GitHub Pages, in v2's own repo, published once v2 works. The build output stays plain static files that work under any path, so every URL the site builds is relative. Until cutover v2 is developed as `almanac-v2`; at cutover it takes over v1's repo (`bonzy-almanac`) and its address, https://bonsai0t.github.io/bonzy-almanac/, so existing links keep working. (Game images: D16.)
**Why:** v1 and the static repo are already on GitHub Pages under the same account; nothing else to run or pay for.
**Status:** accepted (Rob, Dec 6, 2026).

## D9: parsed_at is the single source for data dates
**Decision:** The parser writes `game_build`, `parsed_at` and input content hashes to `meta.json`. Every "as of" date (UI, no-JS text, SEO, sitemap, llms files) is derived from it. Hand-written content has its own `reviewed_at`.
**Why:** v1 has the date hand-set in 8 places that drift. File modified dates can't be used to detect change (copying and re-decompiling reset them); content hashes can.
**Status:** accepted.

## D10: Structured changelog generated from data diffs
**Decision:** `parser/diff.py` writes `data/changes/<game_build>.json` with typed changes (the `core.json` field path, with the value before and after), a summary, hand-written notes and a `verify` list of fact ids pointing to records in `data/verify/` (D14). The site renders it per language as a page, inline "changed in" badges and a feed.
**Why:** The data diff already exists after every parse; structuring it turns it into patch notes players can use, and replaces hand-written "changed since" notes where the parser can detect the change. Renames are only claimed when certain.
**Status:** accepted.

## D11: The lab does fact checks first
**Decision:** The lab PC (ClaudeBridge) does engine fact checks first; patch-day automation comes later. For patch days the lab writes a branch and a diff summary locally; Rob pushes and opens the pull request. No GitHub token on the lab PC for now. No patch-day pipeline against v1; start archiving hashed inputs per game build now (DATA.md, Input archive).
**Why:** Turns the site's claims from "read from the code" into "verified in the engine" without putting publishing credentials on a PC that runs agents unattended.
**Status:** accepted.

## D12: Recipe outputs are typed; unknown is never "none"
**Decision:** Outputs are `item`, `mapped` (input → output pairs from `itemMapper`), `build` (world object) or `unknown` with a reason. Every parse writes a report with counts per kind. Made-by/used-in, craftable and research-from-output use mapper outputs too. Differences from v1 are changelog corrections (`source: "parser"`). Mapper outputs are the lab's first dataset after the research-rule check.
**Why:** v1 dropped all mapper outputs, leaving 474 of 1,166 recipes (85 learnable) with no output and hiding mapper-only items from "craftable".
**Status:** accepted.

## D13: Parity means information parity, in an item-first layout
**Decision:** v2 must show everything v1 shows, in a new item-first layout ("Items and recipes"); it does not have to match v1's layout. Layout rules are in ARCHITECTURE.md (Layout). In particular:
- how-to-get markers are v1's icons;
- research items are grouped by display name with an expander listing every variant by id; a group counts only the variants that teach that recipe, and the parser never merges variants;
- "Used in" ships with the first item page: a count plus the first ten, with "show all", built from components including "Any of" and tag groups;
- v1's palette, fonts and logo carry over; the logo's purple is the only added color.

**Why:** The item-first layout answers "how do I get X" directly; matching v1's layout would port its weaknesses. Variants that share a name do not all teach the same recipes, so they must stay distinct.
**Status:** accepted.

## D14: The probe is ClaudeBridge; verification records per build
**Decision:** One mod. Almanac ops are a Lua file added to ClaudeBridge on the lab PC; this repo holds fact-check specs, the export schema, the sandbox profile and an ingest stage, no mod code and no separate transport. Verification records live in `data/verify/<game_build>.json`, keyed by fact id, with `status` (`verified` / `contradicted` / `unreachable` / `error`), `op`, `op_version`, bridge version and an evidence hash; rolled ops store counts, `n`, seed and tolerance. A record counts only for its game build. The changelog points to records, never embeds them. Each mapped-recipe run includes a deliberately wrong expectation that must come back `contradicted`. Learn/research API names are confirmed in source and in game before any spec uses them.
**Why:** A second mod would duplicate the bridge. Earlier lab audits found checks that passed on anything; the control and per-build validity stop false confidence.
**Status:** accepted.

## D15: Local model work is gated by a benchmark
**Decision:** No v2 task goes to the local Qwen model until a 10–15 task benchmark exists. The lab has evidence for Lua only (16 of 24 tasks passed first attempt from tight numbered specs), none for Python or TypeScript. Candidates are tasks with a machine oracle (parser stages vs v1 data, language-pack tooling, widget ports with parity tests, bridge ops), one function or stage per task. Claude keeps the schema, specs and review.
**Status:** accepted.

## D16: Static assets repo
**Decision:** Game images live in their own public repo, `bonzy-almanac-static`, published by GitHub Pages at `https://bonsai0t.github.io/bonzy-almanac-static/` (a repo name can't contain a slash, so not `/bonzy-almanac/static/`). The site repo holds no game images. Layout: `map/tiles/<game_build>/<level>/tile<x>x<y>.png`, later `icons/<kind>/<game_build>/…`; its README carries the credit sentence and link. The site has one setting, `staticBase`, from which all image URLs are built. The v2 build never fetches or copies the static repo. The lab's offline map scan becomes `data/traps.json` through `parser/traps.py`. Map tiles and labels are copied from the lab dashboard by `tools/map-fetch.mjs`: the tiles into a checkout of the static repo at `C:\dev\bonzy-almanac-static` (Rob pushes it), the labels and tile index into `data/map.json`. The Trap map page draws the tiles under the traps and still works with none (D7). Seeded basement traps are excluded.
Today it holds the map tiles (`map/tiles/`), the item, trait and build icons (`icons/`, from `parser/icons.py`), the trap, rug, greenhouse and power photos (`traps/photos/`, `leather/photos/`, `greenhouses/photos/`, `power/photos/`) and the bug tracker's stills (`bugs/<id>.jpg`).
**Why:** Keeps licensed game art physically outside the MIT-licensed site repo, keeps ~56 MB of tiles out of the site's history, and makes moving the images a one-line change.
**Status:** accepted.

## D17: Claude does the work, no review gates
**Decision:** Claude (Opus or Fable, whichever is running the session) does design, implementation, tests and review of its own work. There are no handoff files and no gate reviews. Rob makes product and taste calls from screenshots when a phase or a page is done. Claude commits; Rob pushes and deploys.
**Why:** Rob's call on Dec 6, 2026: the reviewer and the implementer are now the same model, so a written handoff between them adds a step without a second opinion.
**Status:** accepted.

## D18: Fonts are served from the site
**Decision:** Barlow Condensed, IBM Plex Sans and IBM Plex Mono are committed as woff2 under `web/public/fonts/` with their Open Font License texts, and loaded by `fonts.css`. No request goes to Google Fonts.
**Why:** v1 loaded them from Google on every visit. Serving them ourselves removes a third-party request, lets the overflow tests measure real text widths without the network, and is needed for the single-file offline build.
**Status:** accepted.

## D19: Bug tracker with votes
**Decision:** A Bug tracker page lists Project Zomboid bugs Rob has approved, marked plainly as not confirmed by The Indie Stone. Rob approves a bug by telling Claude in the session or by labeling a GitHub suggestion `bug-approved`; Claude writes the entry in `content/bugs.json` in 28 languages and shows Rob before it goes live. On every game patch the lab replays each listed bug and records a video, uploaded to YouTube as unlisted through the YouTube Data API (since Nov 2, 2026 an unaudited API project may upload unlisted videos); the page embeds it from `youtube-nocookie.com` only when the visitor presses Watch. Visitors vote through a Cloudflare Worker with a D1 database (`worker/`): the IP becomes a one-way id, HMAC-SHA256 under a key derived each UTC day from a secret only the Worker holds, so it can't be reversed and days can't be linked; the IP is never stored. One vote per id, per bug, per day, and votes add up across days. A daily job folds finished days into per-bug totals and deletes the ids.
**Why:** Rob's call on Dec 18, 2026, after Facepunch's public board (only the team adds, everyone votes). GitHub Pages can't see IPs or keep votes, so the votes need a small server; a plain hash of an IP can be reversed by trying all addresses, a keyed one can't.
**Status:** accepted. The Worker runs on Rob's Cloudflare account (Dec 18, 2026). The upload app is the Google Cloud project "Bonzy Almanac Lab" on his account, published to production without verification (testing-mode sign-ins expire after 7 days), with `https://bonsai0t.github.io/bonzy-almanac/privacy/` as its privacy link. He greenlit the lab's uploader and patch checks on Dec 18, 2026, with a lab rule exception for these clips. On Dec 19, 2026 he chose the same route (YouTube unlisted, through the uploader, embedded from `youtube-nocookie.com` on Watch) for the planned Combat page's demo clips, starting with push-dodging; he gave the lab that wider exception in its own chat the same day.

## D20: One Maps page, with each kind of placed thing as a layer

**Decision:** A Leather map page shows the animal-skin rugs placed in the world's map files, each of which picks up as one tanned fur leather (a Reddit request, Dec 2026), as a copy of the trap map: the lab's offline scan, in-game photos, and the same map widget. It filters by animal, not by each of its 15 leathers. A Greenhouse map page shows the map's rooms named "greenhouse", where the farming code spares indoor crops (Rob's request, Dec 20, 2026), the same way, filtered by size. They are layers of one map on one page, Maps: buttons turn each layer on and off; with several on, each layer has one color; a layer on alone brings back its own filters, words and notes. The layers on and the view are kept in the address, and the old `#traps`, `#leather` and `#greenhouses` addresses open the map with that layer. Generators and propane (tanks and barbecues) joined as two layers on Dec 22, 2026, and the zombie population the same day as two cell layers (TGSRR and default), which start off and shade each map cell by its number.
**Why:** Rob's calls on Dec 19, 20 and 21, 2026. An eleventh tab didn't fit on one row at 1200 px; 15 leather chips took a phone screen; and with five or six kinds of things, seeing what is near what (a greenhouse with a generator nearby, away from the crowds) matters more than one kind at a time.
**Status:** accepted.

## Superseded

One line each. The entries above are current.

- D8: hosting was pending until Dec 6, 2026.
- D16: traps were first to arrive as a lab dataset with the tiles. Rob approved the trap map on Dec 6, 2026, so it ships as data alone, from the offline scan.
- D16: tiles were first to come as a lab export folder. On Dec 6, 2026 Rob asked for the map now, so they are copied from the lab dashboard.
- D17: named Fable alone until Dec 6, 2026, when Rob handed the work to Opus and named both.
- D17: until Dec 6, 2026 an implementing agent handed work to Fable for gate reviews (data contract, design direction, first ported page, cutover) through `HANDOFF-fable.md` and `REVIEW-fable.md`.
- D5: "parity" first meant matching v1's layout. Now information parity (D13).
- D20: from Dec 19 to Dec 21, 2026 the trap, leather and greenhouse maps were separate pages sharing the Maps tab, with a switch at the top of each.
- D7: was a pending proposal, then an optional layer kept off until the terms were checked, then allowed with a single downscaled map image. The single-image limit was dropped because the map needs tile-level zoom.
- D10: the changelog first carried an embedded `verified` field, then one fact id per change. Now a list of fact ids, because a mapped output needs one fact per pair.
- D11: first proposed a dedicated test machine with a GitHub token running scheduled update, parse, diff and pull request. Narrowed to fact checks first, with Rob opening pull requests.
