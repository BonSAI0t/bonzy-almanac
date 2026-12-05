# The Bonzy Almanac v2

Rework of The Bonzy Almanac (v1: `C:\dev\bonzy-almanac`, live at https://bonsai0t.github.io/bonzy-almanac/) into a modular, tested, CI-built site with an item-first layout.

**Status:** Phase 1 (data pipeline) in progress; see `docs/PLAN.md`. v1 stays live and remains the source of truth until v2 reaches information parity (see `docs/PLAN.md`, Phase 4).

**Hosting:** GitHub Pages (D8); the build outputs a plain static folder. Game images live in a separate repo, `bonzy-almanac-static`, also on GitHub Pages (D16).

## Read in this order

| Doc | What it's for |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | Goals, non-goals, phases and roles |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Repo layout, data flow, runtime design, page layout, static assets |
| [docs/DATA.md](docs/DATA.md) | Parser pipeline, inputs, outputs, the lab contract, licensing limits |
| [docs/SCHEMA.md](docs/SCHEMA.md) | The data contract: exact shapes of `core.json`, fact ids, the verify file, lab exports and ingest rules |
| [docs/I18N.md](docs/I18N.md) | Translation model, keys, tooling |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | Rules for writing code and docs in this repo (Claude follows these) |
| [docs/TESTING.md](docs/TESTING.md) | Test matrix, information-parity checklist, CI gates |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisions as they stand, with reasons |
| [docs/BACKLOG.md](docs/BACKLOG.md) | Feature backlog for after parity |
