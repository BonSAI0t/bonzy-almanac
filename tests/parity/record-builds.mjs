// Records what v1's Build a character shows for five fixed builds, from v1's data, into
// tests/parity/builds.json (TESTING.md, parity). The rules are v1's renderBuild.
// Usage: node tests/parity/record-builds.mjs <v1 almanac.json>
import { readFileSync, writeFileSync } from "node:fs";

const D = JSON.parse(readFileSync(process.argv[2], "utf8"));
const PROF = Object.fromEntries(D.profs.map((p) => [p.id, p]));
const TRAIT = Object.fromEntries(D.traits.map((t) => [t.id, t]));
const BYID = Object.fromEntries(D.recipes.map((r) => [r.id, r]));

const BUILDS = [
  { name: "", prof: "unemployed", traits: [] },
  { name: "ZTH Blacksmith", prof: "smither", traits: ["inventive", "smoker", "slowreader"] },
  { name: "Green thumb", prof: "farmer", traits: ["gardener", "herbalist", "weakstomach"] },
  { name: "Woods", prof: "parkranger", traits: ["hunter", "fishing", "outdoorsman"] },
  { name: "Fixer: upper", prof: "engineer", traits: ["handy", "inventive", "conspicuous", "clumsy"] },
];

const fixture = BUILDS.map((b) => {
  for (const t of b.traits) if (!TRAIT[t] || TRAIT[t].prof) throw new Error(`no trait ${t}`);
  const p = PROF[b.prof];
  if (!p) throw new Error(`no occupation ${b.prof}`);
  const g = p.traits;
  const lv = { Fitness: 5, Strength: 5 };
  const add = (xs) => xs.forEach(([s, n]) => (lv[s] = (lv[s] || 0) + n));
  add(p.xp);
  [...g, ...b.traits].forEach((t) => TRAIT[t] && add(TRAIT[t].xp));
  for (const k in lv) lv[k] = Math.max(0, Math.min(10, lv[k]));
  const d = g.includes("inventive_prof") || b.traits.includes("inventive") ? 1 : 0;
  const why = {}, other = new Set(), seasons = new Set();
  for (const src of [p, ...[...g, ...b.traits].filter((t) => TRAIT[t]).map((t) => TRAIT[t])]) {
    for (const id of src.recipes) {
      const targets = BYID[id] ? [id] : D.recipes.filter((r) => r.meta && ("base:" + r.meta === id || r.meta === id)).map((r) => r.id);
      if (/growing season$/i.test(id)) { seasons.add(id); continue; }
      if (!targets.length) { other.add(id.replace(/^base:/, "").replace(/^\w/, (c) => c.toUpperCase())); continue; }
      targets.forEach((t) => (why[t] = true));
    }
  }
  const auto = D.recipes.filter((r) => {
    if (!r.learn || why[r.id]) return false;
    if (r.any.find((x) => (lv[x[0]] || 0) >= x[1] - d)) return true;
    return r.all.length > 0 && r.all.every((x) => (lv[x[0]] || 0) >= x[1] - d);
  });
  const ids = [...b.traits].sort((a, c) => TRAIT[a].cost - TRAIT[c].cost || a.localeCompare(c));
  return {
    build: b,
    points: p.cost - b.traits.reduce((s, t) => s + TRAIT[t].cost, 0),
    grantedTraits: g.filter((t) => TRAIT[t]).map((t) => TRAIT[t].name),
    levels: lv,
    line: `${(b.name.trim() || "Bonzy Almanac build").replace(/[:\r\n]/g, " ")}:${b.prof};${ids.map((i) => i + ";").join("")}`,
    known: Object.keys(why).sort(),
    auto: auto.map((r) => r.id).sort(),
    other: [...other].sort(),
    seasons: D.crops.filter((c) => seasons.has(c.recipe)).length,
  };
});
writeFileSync("tests/parity/builds.json", JSON.stringify(fixture) + "\n");
for (const f of fixture) console.log(f.line, "| points", f.points, "known", f.known.length, "auto", f.auto.length, "other", f.other, "seasons", f.seasons);
