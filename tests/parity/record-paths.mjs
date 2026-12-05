// Records v1's craft path for fixed recipes (five that v2 must match exactly, two with listed differences), from v1's data, into tests/parity/paths.json
// (TESTING.md, parity): every box, the recipe picked for it, its ingredients and its column, and what
// "Use this" and "Don't craft it" change. The rules are v1's buildPath.
// Usage: node tests/parity/record-paths.mjs <v1 almanac.json> <v1 sources.json>
import { readFileSync, writeFileSync } from "node:fs";

const D = JSON.parse(readFileSync(process.argv[2], "utf8"));
const SRC = JSON.parse(readFileSync(process.argv[3], "utf8"));
const REC = D.recipes, BYID = Object.fromEntries(REC.map((r) => [r.id, r]));
const IID = (s) => { s = String(s).replace(/^\d+:/, ""); return s.includes(".") ? s : "Base." + s; };
const MAKES = {};
REC.forEach((r) => r.out.forEach((o) => { const id = IID(o[1]); (MAKES[id] = MAKES[id] || []).push(r); }));
const selfUse = (r, id) => r.in.some((c) => c.t === "item" && c.ids.some((x) => IID(x) === id));
const GROWN = new Set((D.crops || []).map((c) => c.veg).filter(Boolean).map(IID));
const OBT = (id) => { id = IID(id); let s = (MAKES[id] || []).some((r) => !selfUse(r, id)) ? "C" : ""; s += SRC[id] || ""; if (GROWN.has(id)) s += "G"; return s; };
const OBTU = (ids) => ids.map(OBT).join("");
const compOpts = (c) => c.t === "tag" ? [...new Set(c.ids.flatMap((t) => ((D.tags[t] || {}).ik || []).map(IID)))] : c.t === "item" ? c.ids.filter((x) => x !== "*").map(IID) : [];
const recScore = (r) => (r.learn ? 100 : 0) + Math.max(0, ...r.skill.map((x) => x[1])) * 10 + r.in.length;
const reverseOf = (r, id) => r.in.some((c) => c.t === "item" && c.ids.some((x) => (MAKES[IID(x)] || []).some((r2) => selfUse(r2, id))));
const waysFor = (id) => (MAKES[id] || []).filter((r) => !selfUse(r, id)).sort((a, b) => (reverseOf(a, id) - reverseOf(b, id)) || recScore(a) - recScore(b));
const otherSrc = (opts) => /[LFGAS]/.test(OBTU(opts));

function buildPath(root, PICK) {
  const pickRecipe = (key, opts) => {
    if (PICK[key] === "-") return null;
    if (PICK[key] && BYID[PICK[key]]) return BYID[PICK[key]];
    let best = null, bs = 1e9;
    opts.forEach((id) => (MAKES[id] || []).forEach((r) => { if (selfUse(r, id)) return; const s = recScore(r) + (reverseOf(r, id) ? 1000 : 0); if (s < bs) { bs = s; best = r; } }));
    return best;
  };
  const N = new Map(), MAXN = 140, MAXD = 8; let cut = 0;
  const mk = (key, o) => { if (!N.has(key)) N.set(key, Object.assign({ key, kids: new Map(), pars: new Set(), depth: 0 }, o)); return N.get(key); };
  const anc = (k) => { const out = new Set(), st = [k]; while (st.length) { const x = st.pop(); N.get(x).pars.forEach((p) => { if (!out.has(p)) { out.add(p); st.push(p); } }); } return out; };
  const q = [mk("root", { kind: "root", recipe: root, opts: root.out.map((o) => IID(o[1])) })];
  while (q.length) {
    const n = q.shift(); const r = n.recipe; if (!r) continue;
    if (n.bfs >= MAXD) { cut += r.in.length; continue; }
    r.in.forEach((c) => {
      const opts = compOpts(c);
      const key = (c.t === "fluid" ? "fl:" : c.t === "tag" ? "tg:" : "it:") + (c.t === "item" ? opts.join("|") : c.ids.join("|"));
      if (n.key !== "root" && anc(n.key).has(key)) return;
      if (key === n.key) return;
      const fresh = !N.has(key);
      if (fresh && N.size >= MAXN) { cut++; return; }
      const ch = mk(key, { kind: c.t, comp: c, opts, bfs: (n.bfs || 0) + 1 });
      n.kids.set(key, c.mode === "keep"); ch.pars.add(n.key);
      if (fresh && c.t !== "fluid") { const rr = pickRecipe(key, opts); ch.craftable = !!rr || opts.some((id) => waysFor(id).length); if (rr && (PICK[key] || !otherSrc(opts))) { ch.recipe = rr; q.push(ch); } }
    });
  }
  for (let i = 0; i < 60; i++) { let ch = false; N.forEach((n) => n.kids.forEach((_, k) => { const c = N.get(k); if (c.depth < n.depth + 1) { c.depth = n.depth + 1; ch = true; } })); if (!ch) break; }
  return { N, cut };
}
const snapshot = ({ N, cut }) => ({
  cut,
  nodes: Object.fromEntries([...N.values()].map((n) => [n.key, { recipe: n.recipe ? n.recipe.id : null, depth: n.depth, kids: [...n.kids.keys()].sort(), tools: [...n.kids].filter(([, tool]) => tool).map(([k]) => k).sort(), craftable: n.kind === "root" || !!n.craftable }])),
});

const RECIPES = process.argv.slice(4);
const fixture = RECIPES.map((id) => {
  const root = BYID[id];
  if (!root) throw new Error(`no recipe ${id}`);
  const base = buildPath(root, {});
  const out = { recipe: id, ...snapshot(base) };
  // "Use this": the first box that is found, not crafted, but has a recipe.
  const expandable = [...base.N.values()].find((n) => n.kind !== "root" && !n.recipe && n.kind !== "fluid" && n.opts.some((o) => waysFor(o).length));
  if (expandable) {
    const way = waysFor(expandable.opts.find((o) => waysFor(o).length))[0].id;
    out.use = { key: expandable.key, way, ...snapshot(buildPath(root, { [expandable.key]: way })) };
    out.dontCraft = { key: expandable.key, ...snapshot(buildPath(root, { [expandable.key]: "-" })) };
  }
  return out;
});
writeFileSync("tests/parity/paths.json", JSON.stringify(fixture) + "\n");
for (const f of fixture) console.log(f.recipe, Object.keys(f.nodes).length, "boxes, cut", f.cut, f.use ? `use ${f.use.way} on ${f.use.key.slice(0, 40)} -> ${Object.keys(f.use.nodes).length}` : "nothing to expand");
