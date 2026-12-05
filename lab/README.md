# lab/

What the lab PC needs from this repo (DATA.md, Engine verification; SCHEMA.md). No mod code lives here; the mod is ClaudeBridge on the lab PC.

| File | Status |
|---|---|
| `sandbox-profile.json` | **Not written yet.** The sandbox settings every lab run uses. Its sha256 goes into each export's `meta.sandbox_profile`; until it exists, ingest rejects every lab file. |
| Fact-check specs | Not written yet. One per dataset, in the order in DATA.md (Dataset order). |
| Export schema | `parser/schema.py` (`LabExport`), documented in SCHEMA.md (Lab export file). |
