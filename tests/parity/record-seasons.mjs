// Records what v1 shows on Growing seasons, from v1's data, into tests/parity/seasons.json (TESTING.md, parity).
// Usage: node tests/parity/record-seasons.mjs <v1 almanac.json>
import { readFileSync, writeFileSync } from "node:fs";

const v1 = JSON.parse(readFileSync(process.argv[2], "utf8"));
const crops = v1.crops;
const months = Array.from({ length: 12 }, (_, i) => i + 1);

// Who starts knowing which season: display name -> season recipe ids (v1's fillSeasonSelects).
const knownBy = {};
for (const person of [...v1.profs, ...v1.traits]) {
  for (const recipe of person.recipes) {
    if (/growing season$/i.test(recipe)) (knownBy[person.name] ??= new Set()).add(recipe);
  }
}

const fixture = {
  crops: crops.length,
  coldHardy: crops.filter((c) => c.cold).length,
  // Crops listed when a month is picked: in planting season; and with "+ bad months" ticked.
  perMonth: months.map((m) => crops.filter((c) => c.sow.includes(m)).length),
  perMonthWithBad: months.map((m) => crops.filter((c) => c.sow.includes(m) || c.bad.includes(m)).length),
  // Crops listed for each "Known by" choice.
  knownBy: Object.fromEntries(
    Object.entries(knownBy)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, recipes]) => [name, crops.filter((c) => recipes.has(c.recipe)).length]),
  ),
  // Each crop's twelve months, January first: b best, s planting season, r poor, x bad, - out of season.
  calendar: Object.fromEntries(
    crops.map((c) => [
      c.id,
      months.map((m) => (c.best.includes(m) ? "b" : c.risk.includes(m) ? "r" : c.sow.includes(m) ? "s" : c.bad.includes(m) ? "x" : "-")).join(""),
    ]),
  ),
};
writeFileSync("tests/parity/seasons.json", JSON.stringify(fixture, null, 2) + "\n");
console.log(`recorded ${fixture.crops} crops, ${Object.keys(fixture.knownBy).length} known-by choices`);
