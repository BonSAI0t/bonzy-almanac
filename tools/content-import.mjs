// One-time import of v1's hand-written content into content/*.json, with its translations.
// Usage: node tools/content-import.mjs <path to the v1 repo>
// English is written here (it lives in v1's page code); each translation is the matching key in the `ui`
// block of v1's lang/<code>.json. A missing translation stops the import.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const v1 = process.argv[2];
if (!v1) {
  console.error("usage: node tools/content-import.mjs <path to the v1 repo>");
  process.exit(2);
}
const packs = {};
for (const file of readdirSync(join(v1, "lang")).filter((f) => f.endsWith(".json")).sort()) {
  packs[file.slice(0, -5)] = JSON.parse(readFileSync(join(v1, "lang", file), "utf8")).ui;
}

/** { en, <code>... } for one v1 key. */
function localized(key, en) {
  const text = { en };
  for (const [code, ui] of Object.entries(packs)) {
    if (typeof ui[key] !== "string" || !ui[key].trim()) throw new Error(`${code}: v1 has no "${key}"`);
    text[code] = ui[key];
  }
  return text;
}

const credits = {
  credits: [
    {
      name: "Retanaru",
      twitch: "retanaru",
      youtube: "@Retanaru",
      ideas: [
        { text: localized("ci.Retanaru.0", "General feedback on the site") },
        { text: localized("ci.Retanaru.1", "Clicking the book logo takes you back to the start") },
        {
          text: localized(
            "ci.Retanaru.2",
            "Build a character laid out like the in-game screen (points always visible, positive and negative traits split)",
          ),
        },
        {
          text: localized("ci.Retanaru.3.text", "The Metalworking path, from his Build 42.8.1 Metalworking Tech Tree and video "),
          link: { href: "https://www.youtube.com/watch?v=MElOC7Krygc", label: "From Stone To Steel In B42.8.1" },
          after: localized("ci.Retanaru.3.after", ", plus corrections"),
        },
      ],
    },
    {
      name: "sabertoothy",
      twitch: "sabertoothy",
      ideas: [{ text: localized("ci.sabertoothy.0", "Search tags so Google can find the Almanac") }],
    },
  ],
};

mkdirSync("content", { recursive: true });
writeFileSync("content/credits.json", JSON.stringify(credits, null, 2) + "\n");
console.log("wrote content/credits.json");

// The Metalworking path: v1 keeps its gates, steps and blockers as literals in the page code.
const page = readFileSync(join(v1, "index.html"), "utf8");
function literal(name) {
  const start = page.indexOf(`const ${name}=[`);
  const end = page.indexOf("\n];", start);
  if (start < 0 || end < 0) throw new Error(`v1's page has no ${name}`);
  return runInNewContext(page.slice(start + `const ${name}=`.length, end + 2));
}
const optional = (key, en) => (en ? localized(key, en) : undefined);
const metal = {
  // When the hand-written notes were last checked against the game (DATA.md, Game patches).
  reviewed_at: "2026-11-27",
  source: {
    name: "Retanaru",
    video: { href: "https://www.youtube.com/watch?v=MElOC7Krygc", label: "From Stone To Steel In B42.8.1" },
    links: [
      { href: "https://www.twitch.tv/retanaru", label: "twitch.tv/retanaru" },
      { href: "https://www.youtube.com/@Retanaru", label: "youtube.com/@Retanaru" },
    ],
  },
  gates: literal("GATES").map((gate, i) => ({
    title: localized(`g.${i}.t`, gate.t),
    goal: localized(`g.${i}.goal`, gate.goal),
    blocker: localized(`g.${i}.block`, gate.block),
  })),
  nodes: literal("NODES").map((node) => ({
    id: node.id,
    gate: node.g,
    needs: node.deps ?? [],
    recipes: node.ids,
    // skills: shown in place of the recipes' own craft levels ([] shows none); a level may be a range ("0–4").
    skills: node.skt ?? node.sk,
    noLearn: node.nolearn,
    title: localized(`n.${node.id}.t`, node.t),
    note: optional(`n.${node.id}.note`, node.note),
    loot: optional(`n.${node.id}.loot`, node.loot),
    changed: optional(`n.${node.id}.chg`, node.chg),
  })),
  blockers: literal("BLOCKERS").map(([problem, workaround], i) => ({
    problem: localized(`bl.${i}.a`, problem),
    workaround: optional(`bl.${i}.b`, workaround),
  })),
};
writeFileSync("content/metal.json", JSON.stringify(metal, null, 2) + "\n");
console.log(`wrote content/metal.json (${metal.gates.length} gates, ${metal.nodes.length} steps, ${metal.blockers.length} blockers)`);
