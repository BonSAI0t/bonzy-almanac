# lab/

What the lab PC needs from this repo (DATA.md, Engine verification; SCHEMA.md). No mod code lives here; the mod is ClaudeBridge on the lab PC.

| File | Status |
|---|---|
| `sandbox-profile.json` | The sandbox settings every lab run uses, written by the lab and approved by Rob on Dec 18, 2026: the game's default (Apocalypse) preset unchanged, plus run conditions (debug single player, throwaway save restored after each session, settings read back each session, no traits, god mode). Committed byte-for-byte; never edit it here. Its sha256 (`402b50a8…74ef`) goes into each export's `meta.sandbox_profile`; ingest rejects a file run under any other. |
| Fact-check specs | Written on the lab side, one per dataset, in the order in DATA.md (Dataset order). |
| `expected/<game_build>.json` | The value the site claims for every fact the research_rule and mapper_outputs datasets check, from `python tools/lab-expected.py` (the ingest stage's own `expected_value`, so the lab need not reimplement the rules). Regenerate after every parse; `tests/parser/test_lab_expected.py` fails if it drifts from `data/core.json`. |
| Export schema | `parser/schema.py` (`LabExport`), documented in SCHEMA.md (Lab export file). |
