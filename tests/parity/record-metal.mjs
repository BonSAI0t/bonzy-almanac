// Records v1's metalworking tree from v1's page code into tests/parity/metal.json (TESTING.md, parity):
// each step's gate, what it needs, what lights up with it, and what its details box says.
// Usage: node tests/parity/record-metal.mjs <path to the v1 repo> <v1 almanac.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const page = readFileSync(join(process.argv[2], "index.html"), "utf8");
const D = JSON.parse(readFileSync(process.argv[3], "utf8"));
const BYID = Object.fromEntries(D.recipes.map((r) => [r.id, r]));
const literal = (name) => {
  const start = page.indexOf(`const ${name}=[`);
  return runInNewContext(page.slice(start + `const ${name}=`.length, page.indexOf("\n];", start) + 2));
};
const NODES = literal("NODES");
const NBY = Object.fromEntries(NODES.map((n) => [n.id, n]));
NODES.forEach((n) => { n.deps = n.deps || []; n.kids = []; });
NODES.forEach((n) => n.deps.forEach((d) => NBY[d].kids.push(n.id)));
const closure = (id, key) => {
  const out = new Set(), st = [id];
  while (st.length) NBY[st.pop()][key].forEach((y) => { if (!out.has(y)) { out.add(y); st.push(y); } });
  return [...out].sort();
};
const skills = (n) => {
  if (n.skt) return [n.skt.map(([s, l]) => `${D.skills[s] || s} ${l}`).join(" or ")];
  if (n.sk) return [];
  const m = {};
  n.ids.map((i) => BYID[i]).filter(Boolean).forEach((r) => r.skill.forEach(([s, l]) => { if (l > 0) m[s] = Math.min(m[s] ?? 99, l); }));
  return Object.entries(m).map(([s, l]) => `${D.skills[s] || s} ${l}`);
};
const fixture = {
  gates: literal("GATES").map((g) => g.t),
  blockers: literal("BLOCKERS").length,
  nodes: NODES.map((n) => ({
    id: n.id, gate: n.g, title: n.t, needs: n.deps, unlocks: n.kids,
    before: closure(n.id, "deps"), after: closure(n.id, "kids"),
    skills: skills(n),
    mustLearn: !n.nolearn && n.ids.map((i) => BYID[i]).filter(Boolean).some((r) => r.learn),
    lootable: !!n.loot, changed: !!n.chg,
    note: n.note ?? null, loot: n.loot ?? null, chg: n.chg ?? null,
    recipes: n.ids.filter((i) => BYID[i]),
  })),
};
writeFileSync("tests/parity/metal.json", JSON.stringify(fixture) + "\n");
console.log(`${fixture.nodes.length} steps, ${fixture.nodes.reduce((s, n) => s + n.needs.length, 0)} lines, ${fixture.gates.length} gates`);
