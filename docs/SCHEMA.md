# Schema

The data contract: exact shapes of `data/core.json`, fact ids, `data/changes/<game_build>.json`, `data/verify/<game_build>.json`, the lab export file and what the ingest stage accepts. DATA.md explains why; this file says exactly what. `parser/schema.py` enforces it and generates `web/src/types/data.ts` from it.

Types are written as TypeScript. Every object is closed: an unknown field fails validation. Keys of every map are written sorted, so diffs stay stable.

## Ids

| Id | Form | Source | Notes |
|---|---|---|---|
| `ItemId` | `Base.Nails` | `item <Name>` inside `module <Module>` | Always module + name. The parser strips count prefixes (`10:Base.Nails`) and adds the module to bare names (`GreaveSpike_Left` in `Researchablerecipes`, literature lists). In 42.22.2 every script file is `module Base`. |
| `RecipeId` | `Forge_Nails` | `craftRecipe <Name>`; for builds, the name of the entity holding `component CraftRecipe` | 965 craft + 201 build ids in 42.22.2, no collisions. The dump has 202 builds; the debug build `Piano` is excluded, as in v1, and listed in the parser report. The parser fails on a collision. |
| `TagId` | `base:charcoal` | item `Tags`, recipe `tags[...]` | Lowercased, as v1. |
| `SkillId` | `Blacksmith` | perk ids in `SkillRequired`, `AutoLearn*`, `XPBoosts` | Script ids, not display aliases. |
| `ProfId`, `TraitId` | `smither`, `adrenalinejunkie` | `character_profession_definition`, `character_trait_definition` | `base:` prefix removed, as v1. |
| `CropId` | `Barley` | `farming_vegetableconf.props` keys | |
| `FluidId` | `Water` | `-fluid` input lines | Not items. |

Duplicate item definitions (13 ids in 42.22.2, each defined twice in the same file, e.g. `Mov_Microwave` in `moveable.txt`): the later definition wins and the id is listed in the parser report.

## core.json

```ts
interface Core {
  schema: number;                       // equals meta.schema
  items:   Record<ItemId, Item>;
  recipes: Record<RecipeId, Recipe>;
  tags:    Record<TagId, Tag>;
  skills:  SkillId[];
  profs:   Record<ProfId, Prof>;
  traits:  Record<TraitId, Trait>;
  crops:   Record<CropId, Crop>;
}
```

Display names are not in `core.json`; they come from `data/lang/<code>.json` (DATA.md, Outputs).

### Item

```ts
interface Item {
  cat: string;                 // DisplayCategory
  type: string;                // ItemType
  tags: TagId[];
  obtain: Obtain[];            // sorted, may be empty
  researches: RecipeId[];      // Researchablerecipes: researching this item can teach these
  teaches: RecipeId[];         // LearnedRecipes: reading this item teaches these
  file: string;                // script path relative to the dump
  icon: string | null;         // the icon texture the game draws: "Item_" + Icon, else "Item_" + the first IconsForTexture
  trains: { skill: SkillId; from: number; to: number; multiplier: number } | null;
                               // a skill book: the skill, the levels it covers and its XP multiplier (DATA.md, Experience)
}
type Obtain = "C" | "L" | "F" | "G" | "A" | "S";   // craftable, lootable, forageable, farmable, animals, fishing (v1's icons)
```

- **Which items:** every item a script defines, whether or not a recipe, tag or crop uses it (Rob, Dec 6, 2026: Items and recipes lists all items, e.g. Furry Ears). References to ids no script defines go to the report, not to `items`. 42.22.2: 5,092 items, 1 unresolved reference (`Base.*`, see Inputs). v1 listed 3,113 keys, only items its recipes referred to, mixing bare and full ids and keeping undefined ones. Against v1, items v1 never listed are a difference in shape, not a change (`parser/diff.py`, `tools/data-diff.py`).
- `researches` is per variant id and never merged by display name (DATA.md, Research items).
- `C` comes from made-by, including mapper outputs. `G` comes from crop produce. `L`, `F`, `A`, `S` come from the sources stage.

### Recipe

```ts
interface Recipe {
  kind: "craft" | "build";
  cat: string;                         // category
  file: string;
  time: number | null;
  station: string[];                   // Tags, split on ";"
  learn: boolean;                      // NeedToBeLearn
  skills: SkillLevel[];                // SkillRequired
  xp: SkillLevel[];                    // xpAward: [skill, XP] given per craft (DATA.md, Experience)
  autoLearn: { all: SkillLevel[]; any: SkillLevel[] };
  research: {
    mode: "normal" | "cannot" | "always";   // CannotBeResearched / CanAlwaysBeResearched tags
    level: number | null;              // ResearchSkillLevel when the script sets it (2 recipes in 42.22.2); otherwise the rule in DATA.md applies
    any: SkillId[];                    // ResearchAny (1 recipe in 42.22.2)
    all: SkillId[];                    // ResearchAll (none in 42.22.2)
    items: ItemId[];                   // derived: items whose `researches` include this recipe
    fromOutput: ItemId[];              // derived: item and mapper outputs; empty when mode is "cannot"
  };
  literature: ItemId[];                // items whose `teaches` include this recipe or its MetaRecipe
  meta: string | null;                 // MetaRecipe, without "base:"
  inputs: Input[];
  outputs: Output[];
}
type SkillLevel = [SkillId, number];
```

The research level shown on the site is computed by the web code from `skills`, `autoLearn` and `research.level` with the rule in DATA.md; the parser does not store a computed level.

### Inputs

```ts
type Input =
  | { kind: "item";  qty: Qty; ids: ItemId[]; mode: Mode; flags: string[]; mappers: string[] }   // ids.length > 1 is "Any of"
  | { kind: "tag";   qty: Qty; tags: TagId[]; mode: Mode; flags: string[]; mappers: string[] }
  | { kind: "fluid"; amount: number; fluids: FluidId[]; categories: string[]; mode: "use" | "mixture"; flags: string[] };
type Mode = "use" | "keep" | "destroy";   // v1's "" becomes "use"
type Qty = number | { min: number; max: number };
```

- `ids: ["*"]` is the script's `item 1 [*]`: any item (3 recipes in 42.22.2).
- A fluid input names fluids (`-fluid 0.5 [Water]`) or fluid categories (`-fluid 1.0 categories[Water] mode:mixture`, 25 lines in 42.22.2, dropped by v1); exactly one of `fluids` and `categories` is non-empty. Names are in `lang.fd` and `lang.fc`.
- `qty` is a number, not a string; the dump has fractional quantities (`0.1`, `0.3`).
- `mappers` is the input line's `mappers[...]` list: the mapped outputs whose result this input picks. Usually one name; some lines carry two or more (`mappers[MetalType;ScrapType]`), and tag inputs can carry them too (`tags[base:canbedividedinbowls] mappers[bowlType;potType]`). Names are case-sensitive and scoped to the recipe (`metalType` and `MetalType` are different blocks in different recipes).
- `{ min, max }` is the script's `item variable[1:20]`, used by 33 drying recipes on both the input and the output (`item variable[1:20] [Base.Basil]` → `item variable[1:20] Base.BasilDried`). v1's regexes drop both lines.

### Outputs

```ts
type Output =
  | { kind: "item";    id: ItemId; qty: Qty; flags: string[] }
  | { kind: "mapped";  qty: number; mapper: string; pairs: { input: ItemId; output: ItemId }[]; default: ItemId | null; flags: string[] }
  | { kind: "build";   object: RecipeId; qty: 1 }
  | { kind: "unknown"; reason: Reason; detail: string };
type Reason =
  | "on_create"      // no outputs block; the result is decided by Lua (detail: the OnCreate function)
  | "no_outputs"     // no outputs block and no OnCreate
  | "unparsed_line"  // an output line the parser did not recognize (detail: the line)
  | "mapper_missing"; // mapper:<Name> with no itemMapper block (detail: the name)
```

- `flags` is the output line's `flags[...]` list (`IsBlunt`, `HasOneUse`, `HasNoUses`, `DontInheritCondition`, `EquipSecondary;SetActivated`), empty when absent.
- `qty` on `mapped` applies to every pair (`item 3 mapper:metalType` gives 3 of the mapped output).
- A recipe may have several outputs of different kinds (11 recipes in 42.22.2 have both `item` and `mapped`).
- Empty `outputs` means the parser positively determined the recipe makes nothing; it is counted as `none` in the report. None exist in 42.22.2. Anything unresolved is `unknown`, never empty.
- A build's `object` is the entity id, which is also the recipe id; its display name is the recipe's name in `rn` (Entity translations have 37 entries and none is a build id).

42.22.2 counts, from the script dump: `item` only 714 (33 of them variable quantity), `mapped` only 202, both 11, `build` 201 (plus the excluded debug build `Piano`), `unknown` 38 (36 `on_create`, 2 `no_outputs`: OpenBottleOfBeer, OpenCanOfBeverage). v1's 474 recipes with no output are exactly 202 mapped + 201 builds + 38 with no outputs block + 33 variable-quantity. Every `mapper:` reference resolves to a block. `itemMapper` lines are `<output> = <input>`; 79 of them list several inputs for one output (`Base.BarleyBagSeed = Base.BarleySeed;Base.BarleyBagSeed_Empty`), which become one pair per input; 136 are `default` lines.

### Tag

```ts
interface Tag { items: ItemId[] }   // every member, sorted
```

v1 stored up to 40 member display names (with repeats). v2 stores every member id; the site builds names from `lang.it` and decides how many to show.

### Prof, Trait, Crop

```ts
interface Prof  { cost: number; xp: SkillLevel[]; traits: TraitId[]; recipes: RecipeId[] }
interface Trait { cost: number; profOnly: boolean; mpDisabled: boolean; xp: SkillLevel[]; recipes: RecipeId[];
                  traits: TraitId[];   // traits it brings with it (GrantedTraits: Weight Gain gives Overweight)
                  excludes: TraitId[];
                  icon: string }   // the icon texture the game draws: "trait_" + the id, lowercased
interface Crop  { recipe: string; produce: ItemId; seeds: ItemId[]; literature: ItemId[];
                  sow: number[]; best: number[]; risk: number[]; bad: number[];   // months 1-12
                  hours: number; cold: boolean; file: string }
```

Crop `produce` and `seeds` become ids (v1 stored names).

## Fact ids

`<kind>:<id>#<field>`, where `<id>` is the subject's id from the table above. The subject must exist in `core.json` for the same game build.

| Fact | Expected value (computed from `core.json`) | Op |
|---|---|---|
| `recipe:<id>#research_level` | research level by the DATA.md rule | `skills` |
| `recipe:<id>#research_level_inventive` | the same with Inventive | `skills` |
| `recipe:<id>#auto_learn` | `autoLearn` | `skills` |
| `recipe:<id>#research_item:<ItemId>` | `true` (researching that item teaches the recipe) | `skills` |
| `recipe:<id>#research_from_output:<ItemId>` | `true` | `skills` |
| `recipe:<id>#mapper:<Mapper>:<input ItemId>` | that mapper's `output` for the input | `craft` |
| `recipe:<id>#outputs` | `outputs` of kind `item` | `craft` |
| `recipe:<id>#inputs` | `inputs` | `craft` |
| `recipe:<id>#build_object` | `object` | `place` |
| `item:<id>#loot`, `#forage`, `#fish`, `#animal` | `true` | `lootRoll`, `forageRoll` |
| `item:<id>#definition` | which duplicate definition is kept (`<file>:<line>`) | `inspect` |

Adding a field is a minor change. Renaming or removing one is a schema bump.

Example: `recipe:DryMediumLeather#mapper:DryLeatherMedium:Base.SheepLeather_Fur_Tan_Wet`. The mapper name is part of the id because one input can key two mapped outputs (`ForgeBarIntoRod`: `mapper:MetalType:Base.SteelBar` and `mapper:ScrapType:Base.SteelBar`).

## data/changes/<game_build>.json

Written by `parser/diff.py` (DATA.md, Changelog). One file per game build: what changed between the previous data and that build's data.

```ts
interface Changes {
  schema: number;
  baseline: "v1" | "v2";               // "v1": compared with v1's Nov 27, 2026 data; "v2": with the previous data/
  from: Stamp;
  to: Stamp;
  summary: {
    recipes: ChangeCounts; items: ChangeCounts; profs: ChangeCounts; traits: ChangeCounts; crops: ChangeCounts;
    translations: Record<string, number>;      // language code -> changed names; languages with none are left out
    sources: { game: number; parser: number }; // entries per source
  };
  changes: Change[];                   // sorted by kind, id, change
  notes: string[];                     // hand-written; kept when the file is regenerated
}
interface Stamp { game_build: string; parsed_at: string }
interface ChangeCounts { added: number; removed: number; renamed: number; changed: number }   // `changed` counts ids, not fields
interface Change {
  kind: "recipe" | "item" | "prof" | "trait" | "crop";
  id: string;
  change: string;                      // a core.json field path, or one of the four words below
  source: "game" | "parser";
  before: Json;
  after: Json;
  verify: FactId[];                    // facts that check the new value; may be empty
}
```

- **`change` is the `core.json` field path**, with the whole value before and after:
  - recipe: `kind`, `cat`, `learn`, `skills`, `autoLearn.all`, `autoLearn.any`, `research.mode`, `research.level`, `research.any`, `research.all`, `research.items`, `research.fromOutput`, `literature`, `meta`, `station`, `time`, `inputs`, `outputs`;
  - item: `cat`, `type`, `tags`, `obtain`;
  - prof: `cost`, `xp`, `traits`, `recipes`;
  - trait: `cost`, `profOnly`, `mpDisabled`, `xp`, `recipes`, `excludes`;
  - crop: `recipe`, `produce`, `seeds`, `literature`, `sow`, `best`, `risk`, `bad`, `hours`, `cold`.

  `file` is not compared. Tag members follow from item `tags`; an item's `researches` and `teaches` follow from recipe `research.items` and `literature`.
- **The four words:**

  | `change` | `id` | `before` | `after` |
  |---|---|---|---|
  | `added` | the new id | `null` | `null` (the record is in `core.json`) |
  | `removed` | the old id | the removed record | `null` |
  | `renamed` (recipes) | the old id | the old id | the new id |
  | `possiblyRenamed` (recipes) | the old id | the old id | the new id |

  - `renamed` is claimed only when one removed and one added recipe have identical `kind`, `inputs` and `outputs`, and that match is unique on both sides. Field changes of a renamed recipe are listed under its new id.
  - `possiblyRenamed` accompanies a `removed` and an `added` entry whose `outputs` match uniquely (at least one `item` or `mapped` output) but whose `inputs` differ.
- **`source`** is `parser` when the scripts and Lua hashes in `meta.json` are equal on both sides, and always against the v1 baseline (same game files); otherwise `game`.
- **`verify`** lists the fact ids (above) that check the new value:

  | `change` | Facts |
  |---|---|
  | `autoLearn.*` | `#auto_learn`, plus the two research-level facts when the recipe has no craft skill |
  | `skills`, `research.level`, `research.mode` | `#research_level`, `#research_level_inventive` |
  | `research.items`, `research.fromOutput` | one `#research_item:` or `#research_from_output:` fact per added item |
  | `inputs` | `#inputs` |
  | `outputs` | `#outputs` when item outputs changed; one `#mapper:` fact per new or changed pair; `#build_object` for a new build output |
  | item `obtain` | `#loot`, `#forage`, `#fish`, `#animal` per added flag (`C` and `G` have no fact) |

  Other changes have an empty list. The list holds ids only; results stay in `data/verify/`.
- **Against the v1 baseline** only what v1's data could express is compared. Sub-fields v1 never had (input `mappers`, output `flags`, fluid `mode` and `flags`), the item fields other than `obtain`, crop `recipe` and `seeds`, and which items are listed are differences of shape, not changes. An item v1 never listed is compared as an item with no how-to-get marker. Every entry must be a correction listed in `tools/data-diff.py`, or `diff.py` writes nothing and fails.

42.22.2 (`baseline: "v1"`): 1,910 entries, all `parser`: `outputs` on 485 recipes (227 mapped outputs, 201 builds, 38 unknown, 33 variable quantity), `inputs` on 58, `research.fromOutput` on 246, and 1,121 items that gain `C`; 3,445 fact ids; no translation changes; about 660 KB.

## data/traps.json

Written by `parser/traps.py` from the lab's offline map scan (DATA.md, Map export). The site's Trap map page reads it.

```ts
interface Traps {
  schema: number;
  game_build: string;                 // the build whose map files were scanned; not newer than meta.json's (a patch that leaves the map alone keeps the scan)
  scanned_at: string;                 // the day the lab ran the scan
  scan: string;                       // "sha256:…" of the scan CSV
  left_out: { basement: number; decoration: number };   // rows not published, by reason
  photos: string | null;              // the game build of the lab's trap photos (always the scan's), or null when there are none
  traps: Trap[];                      // sorted by x, y, z, item; no duplicates
}
interface Trap { x: number; y: number; z: number; item: ItemId; photo: boolean; }   // world square and floor; item is in core.json; photo: the lab photographed it
```

A trap's photo is at `<staticBase>traps/photos/<photos>/<x>_<y>_<z>.jpg` (1280×720 JPG, the trap at its center).

## data/leather.json

Written by `parser/leather.py` from the lab's offline rug scan (DATA.md, Map export). The site's Leather map page reads it.

```ts
interface Rugs {
  schema: number;
  game_build: string;                 // as traps.json
  scanned_at: string;
  scan: string;                       // "sha256:…" of the scan CSV
  left_out: { basement: number; decoration: number };   // rugs in seeded basements; loose floor tiles that are no whole rug
  photos: string | null;              // the game build of the lab's rug photos, or null when there are none
  rugs: Rug[];                        // sorted by x, y, z; one per rug
}
interface Rug { x: number; y: number; z: number; item: ItemId; tiles: 1 | 4 | 9; photo: boolean; }   // the rug's north corner tile and floor; item: what picking it up gives, in core.json
```

A rug covers √tiles squares each way from its corner. Its photo is at `<staticBase>leather/photos/<photos>/<x>_<y>_<z>.jpg` (1280×720 JPG, the rug at its center).

## data/greenhouses.json

Written by `parser/greenhouses.py` from the lab's greenhouse scan (DATA.md, Map export). The site's Greenhouse map page reads it.

```ts
interface Greenhouses {
  schema: number;
  game_build: string;                 // as traps.json
  scanned_at: string;
  scan: string;                       // "sha256:…" of the scan CSV
  left_out: { basement: number };     // greenhouse rooms in seeded basements
  photos: string | null;              // the game build of the lab's photos, or null when there are none
  greenhouses: Greenhouse[];          // sorted by x, y, z; one per room
}
interface Greenhouse { x: number; y: number; z: number; x1: number; y1: number; x2: number; y2: number; squares: number; photo: boolean; }
// x, y, z: a floor square of the room near its middle (inside the room); x1..y2: the room's bounds; squares: its floor squares
```

Its photo is at `<staticBase>greenhouses/photos/<photos>/<x>_<y>_<z>.jpg` (1280×720 JPG, the room's middle at its center).

## data/power.json

Written by `parser/power.py` from the lab's power scan (DATA.md, Map export). The Maps page's generators and propane layers read it.

```ts
interface Power {
  schema: number;
  game_build: string;                 // as traps.json
  scanned_at: string;
  scan: string;                       // "sha256:…" of the scan CSV
  left_out: { basement: number };     // objects in seeded basements
  photos: string | null;              // the game build of the lab's photos, or null when there are none
  things: PowerThing[];               // sorted by x, y, z; one per object
}
interface PowerThing {
  x: number; y: number; z: number;
  kind: "generator" | "propane_tank" | "propane_bbq";
  item: ItemId | null;                // what picking it up gives (a generator item or Base.PropaneTank); null for a barbecue
  tank: boolean | null;               // a barbecue: whether it has its propane tank (from its sprite); null otherwise
  photo: boolean;
}
```

Its photo is at `<staticBase>power/photos/<photos>/<x>_<y>_<z>.jpg` (1280×720 JPG, the object at its center).

## data/zombies.json

Written by `parser/zombies.py` from the lab's per-cell population reads (DATA.md, Map export). The Maps page's two zombie layers read it.

```ts
interface Zombies {
  schema: number;
  game_build: string;                 // as traps.json
  read_at: string;                    // the day the lab delivered the reads
  cell: number;                       // squares per cell side: 256
  worlds: { tgsrr: ZombieWorld; default: ZombieWorld };
}
interface ZombieWorld {
  scan: string;                       // "sha256:…" of the world's CSV
  read: number;                       // cells read (every cell of the map)
  total: number;                      // the sum of n over cells
  cells: ZombieCell[];                // the cells with n above 0, sorted by x, y
}
interface ZombieCell { x: number; y: number; n: number }   // cell x, y (world square = x * cell); its Target population
```

## data/icons.json

Written by `parser/icons.py` (DATA.md, Icons).

```ts
interface Icons {
  schema: number;
  game_build: string;   // must equal meta.json's
  icons: string[];      // icon textures in the static repo, sorted; each is some item's, trait's or build's icon
  builds: Record<RecipeId, string>;   // build recipe -> the build menu's icon texture (DATA.md, Icons)
}
```

An icon's address is `<staticBase>icons/<game_build>/<texture>.png`.

## data/map.json

Written by `parser/map.py` from the lab dashboard's map data (DATA.md, Map export). The Trap map page draws the tiles it lists (from the static repo, D16) and the labels.

```ts
interface MapData {
  schema: number;
  game_build: string;                 // the build the tiles and labels were read from; not newer than meta.json's; tile addresses use it
  tile: number;                       // tile size in pixels (256)
  extent: { x: number; y: number };   // the hand-made map, in squares from 0,0
  labels: MapLabel[];                 // sorted by kind, name, x, y
  tiles: Record<string, [number, number][]>;   // level -> the tiles [x, y] that exist, sorted
}
interface MapLabel { name: string; kind: "town" | "place" | "building" | "forest" | "water"; x: number; y: number; }
```

A tile at level L and index [x, y] covers squares x·256·2^L to (x+1)·256·2^L, likewise for y. Its address is `<staticBase>map/tiles/<game_build>/<L>/tile<x>x<y>.png`.

## data/verify/<game_build>.json

```ts
interface VerifyFile {
  schema: number;
  game_build: string;
  sandbox_profile: string;                       // sha256 of lab/sandbox-profile.json
  inputs: { scripts: string; lua: string };      // copied from the ingested lab files' meta
  datasets: Record<string, { run_date: string; bridge_version: string; file_sha256: string }>;
  facts: Record<FactId, VerifyRecord>;
}
interface VerifyRecord {
  status: "verified" | "contradicted" | "unreachable" | "error";
  dataset: string;
  op: string; op_version: string; bridge_version: string;
  expected: Json;
  observed: Json | null;                          // single-value ops; null for rolled ops, unreachable, error
  roll: { counts: Record<string, number>; n: number; seed: number; tolerance: string } | null;   // rolled ops only
  run_date: string;                              // YYYY-MM-DD
  evidence_sha256: string;
  note: string | null;
}
```

## Lab export file

`C:\claudebridge-lab\exports\almanac\<game_build>\<dataset>.json`:

```ts
interface LabExport {
  meta: { schema: number; dataset: string; game_build: string; run_date: string; bridge_version: string;
          inputs: { scripts: string; translate: string; lua: string };
          sandbox_profile: string; save: string; seed: number };
  records: (VerifyRecord & { fact: FactId; control: boolean })[];   // `dataset` and `bridge_version` repeat the meta values
}
```

`control: true` marks the deliberately wrong expectation in a mapped-recipe run. Controls are checked by ingest and never written to the verify file.

## Input hashes

`meta.json` `inputs` and the lab's `meta.inputs` hash the same thing: for each input, sha256 over the sorted list of `<relative path>\t<sha256 of file>` lines, covering only the files the parser reads. Folders that aren't game files (the site copy and CSV in Rob's dump) are excluded, so Rob's dump and the lab's install hash equal when their game files are byte-identical, as they are for 42.22.2.

## Ingest (`parser/stages/lab.py`)

Input: `--lab <dir>`, reading `<dir>/<game_build>/*.json` for the build in `data/meta.json`. Offline and deterministic; it never reads evidence files.

A whole file is rejected when:
1. it fails the schema;
2. `meta.game_build` differs from `data/meta.json`;
3. `meta.inputs.scripts` or `meta.inputs.lua` differs from `data/meta.json` (a `translate` difference is a warning, not a rejection: no fact id or value contains a display name);
4. `meta.sandbox_profile` differs from the sha256 of `lab/sandbox-profile.json`.

A record is rejected when:
5. its fact id doesn't parse, uses an unlisted field, or names a subject missing from `core.json`;
6. its `expected` differs from the value computed from the current `core.json` (the spec is stale, so the record would verify a claim the site no longer makes);
7. a rolled op has no `roll`, or a single-value op has one.

Controls:
8. records are grouped by recipe; if any control in a group is not `contradicted`, every record in that group is dropped.

Accepted records replace earlier records for the same fact when their `run_date` is the same or later. Every rejection is listed in the parser report with its reason. A file that fails a file-level check contributes nothing; other files are still ingested.

An input-hash rejection names the input that differs and the files that differ (from the archive manifest when one exists), so Rob knows which side is stale: re-parse, or re-run the lab. The rule is per input and the same for every dataset.

**Stale verify file.** On every parser run, if `data/verify/<game_build>.json` header `inputs.scripts` or `inputs.lua` differs from `data/meta.json`, all its records are dropped and listed in the report. Same build number with changed scripts or Lua means nothing stays verified.
