// Records what v1's recipe search lists for fixed searches and filters, from v1's data, into
// tests/parity/search.json (TESTING.md, parity). The rules are v1's renderRecipes and rebuildDerived.
// Usage: node tests/parity/record-search.mjs <v1 almanac.json>
import { readFileSync, writeFileSync } from "node:fs";

const D = JSON.parse(readFileSync(process.argv[2], "utf8"));
const en = JSON.parse(readFileSync("i18n/en.json", "utf8"));
const INAME = (i) => D.items[i] || String(i).replace(/^\d+:/, "").split(".").pop();
const SKN = (s) => D.skills[s] || s;
const CAT = (c) => en[`category.${c}`] || c;

const grant = {};
for (const p of [...D.profs, ...D.traits]) for (const x of p.recipes) (grant[x] ??= new Set()).add(p.name);
for (const r of D.recipes) {
  r.granted = [...(grant[r.id] || [])];
  if (r.meta) for (const p of [...D.profs, ...D.traits]) if (p.recipes.includes("base:" + r.meta) || p.recipes.includes(r.meta)) r.granted.push(p.name);
  r.granted = [...new Set(r.granted)];
  r.hay = [
    r.id, r.name, r.name, r.cat, CAT(r.cat), r.out.map((o) => INAME(o[1])).join(" "), r.rItems.map(INAME).join(" "), r.rItems.join(" "),
    r.books.join(" "), r.books.map(INAME).join(" "), r.granted.join(" "), r.skill.concat(r.any, r.all).map((x) => SKN(x[0])).join(" "),
    r.in.map((c) => (c.t === "tag" ? (D.tags[c.ids[0]] || {}).name : c.ids.map(INAME).join(" "))).join(" "),
  ].join(" ").toLowerCase();
}

function list({ q = "", skill = "", via = "", all = false }) {
  q = q.toLowerCase();
  const score = (r) => {
    if (!q) return 9;
    const n = r.name.toLowerCase(), outs = r.out.map((o) => INAME(o[1]).toLowerCase());
    if (n === q || outs.includes(q)) return 0;
    if (n.includes(q)) return 1;
    return outs.some((o) => o.includes(q)) ? 2 : 9;
  };
  return D.recipes.filter((r) => {
    if (!all && !r.learn && !(q && score(r) < 9)) return false;
    if (q && !r.hay.includes(q)) return false;
    if (skill && !r.skill.concat(r.any, r.all).some((x) => x[0] === skill)) return false;
    if (via === "auto" && !(r.any.length || r.all.length)) return false;
    if (via === "research" && !(r.rItems.length || r.rOut.length)) return false;
    if (via === "book" && !r.books.length) return false;
    if (via === "grant" && !r.granted.length) return false;
    if (via === "none" && (!r.learn || r.any.length || r.all.length || r.rItems.length || r.books.length || r.granted.length)) return false;
    return true;
  }).map((r) => r.id).sort();
}

const CASES = [
  {}, { all: true }, { via: "auto" }, { via: "research" }, { via: "book" }, { via: "grant" }, { via: "none" },
  { skill: "Blacksmith" }, { skill: "Woodwork", all: true }, { via: "book", all: true },
  { q: "steel bar" }, { q: "snare" }, { q: "HuntingMag1" }, { q: "Park Ranger" }, { q: "advanced forge" }, { q: "open beverage can" },
];
const fixture = CASES.map((filters) => ({ filters, recipes: list(filters) }));
writeFileSync("tests/parity/search.json", JSON.stringify(fixture) + "\n");
for (const c of fixture) console.log(JSON.stringify(c.filters), c.recipes.length);
