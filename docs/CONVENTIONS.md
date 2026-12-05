# Conventions

Rules Claude follows when working in this repo. Change a rule by editing this file in its own commit, with a reason.

## Code

- TypeScript, `strict: true`. No `any` except at the JSON boundary in `core/data.ts`.
- No globals and no top-level side effects outside `main.ts`. Modules export functions.
- One page = one folder in `web/src/pages/` exporting `mount`/`unmount`. Pages import from `core/` and `widgets/`, never from each other.
- A widget used by two pages lives in `widgets/`. Copying code between pages is not allowed; extract instead.
- DOM: build with template strings through `dom.ts` helpers that escape by default (`html\`...\``). Raw HTML only via an explicit `raw()` wrapper.
- Event handling: delegated listeners attached in `mount`, removed in `unmount`.
- No string-replacement patching of generated output. Change the source.
- Python parser: stdlib only, typed with hints, one stage per file, pure functions where possible.

## Text

- US spelling. Dates shown as "Nov 27, 2026" (English), localized via `Intl.DateTimeFormat` elsewhere.
- Every user-visible string goes through `t()`. No English literals in TS outside `i18n/en.json` and code comments. Names that are the same in every language (the site name, addresses, language names) live in `config.ts` and `core/langs.ts`.
- Game-derived names come from data, never hardcoded.

## Styling

- Colors, fonts and spacing only through tokens in `tokens.css`.
- Every component must work in light and dark themes and at 420/1200/1650 px with no horizontal page scroll.
- Respect `prefers-reduced-motion`.

## Accessibility

- Interactive things are `<button>` or `<a>`, keyboard reachable, with visible focus.
- Dialogs: `role="dialog"`, Esc closes, focus returns to the opener.
- Icons have `aria-label` or are `aria-hidden` next to text.

## Process

- Small commits, one concern each. Message: imperative summary, blank line, why if not obvious.
- Before calling something done: `npm run check` (types, data, i18n) passes, and `npm test` (browser tests) for anything under `web/`.
- Screenshots of changed pages at 420 and 1200 px are reviewed before reporting a UI change as done.
- When a change affects behavior users see, note it in `CHANGELOG.md`.
- Claude commits; Rob pushes and deploys. Commands given to Rob are PowerShell.
- Roles are in PLAN.md (Roles). Rob sees screenshots when a phase or a page is done; layout and wording are his call.
- Never commit game files or anything listed as forbidden in DATA.md. Game images go to `bonzy-almanac-static`, never this repo; image URLs are always built from `staticBase`.

## Docs

- Docs are short and show the **current state only**. If code and a doc disagree, fix the doc in the same commit.
- When something changes, rewrite the affected text. Never append a correction beside the old text, and never leave a section marked "superseded" or "as originally sent". Git has the history.
- Decisions go in DECISIONS.md, not in commit messages only. A changed decision: rewrite its entry and add one line under Superseded.