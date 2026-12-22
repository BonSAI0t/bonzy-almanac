// Build step: the files for search engines and AI tools, from the data (DATA.md, Dates; PLAN.md, Phase 4).
// Writes sitemap.xml, llms.txt and llms-full.txt into the build folder and fills the page's head and its
// no-JavaScript text. Every "as of" date comes from meta.json's parsed_at (D9). English only, as in v1.
import { readFileSync, writeFileSync } from "node:fs";
import { config } from "../web/src/config";
import type { LangPack } from "../web/src/core/data";
import { indexes } from "../web/src/core/derive";
import { itemName, personName, recipeName, skillName } from "../web/src/core/names";
import { autoLearn, researchLevel } from "../web/src/core/rules";
import type { Core, Greenhouses, Meta, Power, Zombies, Recipe, Rugs, SkillLevel, Traps } from "../web/src/types/data";

const SITE = config.siteUrl;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-27" -> "Nov 27, 2026" (CONVENTIONS.md, Spelling). */
export function englishDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sorted = (list: Iterable<string>): string[] => [...new Set(list)].sort((a, b) => a.localeCompare(b, "en"));

/** One line per learnable recipe with every way to unlock it, as in v1's llms-full.txt. */
export function recipeLine(core: Core, names: LangPack, id: string, recipe: Recipe): string {
  const levels = (list: SkillLevel[]): string => list.map(([s, l]) => `${skillName(names, s)} ${l}`).join(", ");
  const parts: string[] = [];
  parts.push(`craft: ${recipe.skills.length ? levels(recipe.skills) : "no skill"}`);
  const auto = autoLearn(recipe);
  const autoText = [auto.all.map(([s, l]) => `${skillName(names, s)} ${l}`).join(" and "), auto.any.map(([s, l]) => `${skillName(names, s)} ${l}`).join(" or ")].filter(Boolean).join("; ");
  parts.push(`auto-learn: ${autoText || "none"}`);
  const level = researchLevel(recipe);
  if (!recipe.learn) parts.push("known to everyone");
  else if (level === null) parts.push("cannot be researched");
  else {
    const from = sorted([...recipe.research.items, ...recipe.research.fromOutput].map((i) => itemName(names, i)));
    parts.push(`research at ${level === 0 ? "any level" : level}${from.length ? ` from: ${from.join(", ")}` : ""}`);
  }
  if (recipe.literature.length) parts.push(`magazines: ${sorted(recipe.literature.map((i) => itemName(names, i))).join(", ")}`);
  const granted = indexes(core).grantedBy.get(id) ?? [];
  if (granted.length) parts.push(`granted by: ${sorted(granted.map((k) => personName(names, k))).join(", ")}`);
  return `- ${recipeName(names, id)} (${id}): ${parts.join("; ")}`;
}

type Facts = { date: string; iso: string; build: string; learnable: number; items: number; builds: number; crops: number; traps: number; rugs: number; greenhouses: number; generators: number; propane: number; zombieCells: number };

const PAGES = (f: Facts): [string, string, string][] => [
  ["Items and recipes", "#items", `all ${f.items.toLocaleString("en-US")} items and every recipe, with what makes and uses each item; for a recipe that must be learned, its craft skill, auto-learn level, research level and research items, magazines, and the occupations and traits that grant it.`],
  ["Building", "#buildings", `the ${f.builds} things the build menu places (walls, furniture, workstations, farm and outdoor objects), each with its materials, tools, skills, time and how to unlock it.`],
  ["Build a character", "#build", "occupation and traits, points, starting skills, recipes known or auto-learned at the start, and saved_builds.txt import and export."],
  ["Experience", "#xp", "how each of the 35 skills earns XP: the actions that give it, every recipe's XP award, skill books and their multipliers, XP per level, and the multipliers from occupation, traits and server settings."],
  ["Growing seasons", "#seasons", `planting, best, poor and bad months for ${f.crops} crops, cold hardiness, and who knows each season.`],
  ["Metalworking path", "#metal", "a gated tech tree from basic tools to the advanced forge and steel, based on Retanaru's Build 42.8.1 tech tree and video \"From Stone To Steel In B42.8.1\" (https://www.youtube.com/watch?v=MElOC7Krygc)."],
  ["Craft path", "#items", "for any recipe, everything you need to make first, as a tree you can change (opened from a recipe)."],
  ["Trap map", "#maps:traps", `on the Maps page, the ${f.traps} traps already set in the world when a new game starts, on the game's map.`],
  ["Leather map", "#maps:leather", `on the Maps page, the ${f.rugs} animal-skin rugs already on the floor when a new game starts, each of which picks up as a tanned fur leather, on the game's map.`],
  ["Greenhouse map", "#maps:greenhouses", `on the Maps page, the ${f.greenhouses} rooms the game's map names \"greenhouse\", where crops grow indoors without dying to the Kill Crops Grown Inside setting, on the game's map.`],
  ["Generator map", "#maps:generators", `on the Maps page, the ${f.generators} generators already standing in the world when a new game starts (all without fuel), on the game's map.`],
  ["Propane map", "#maps:propane", `on the Maps page, the ${f.propane} standing propane tanks and propane barbecues, showing which barbecues have their tank, on the game's map.`],
  ["Zombie population map", "#maps:zombies", `on the Maps page, the zombies in each of the ${f.zombieCells} populated map cells at the start of a new game with the TGSRR sandbox settings, and with the default ones, as the lab read them from the game's debug population window.`],
  ["Bug tracker", "#bugs", "Project Zomboid bugs BonSAI0t has approved (not confirmed by The Indie Stone), each rechecked on every game patch with a video, and voted on by visitors."],
];

export function llms(f: Facts): string {
  return `# ${config.siteName}

> A free Project Zomboid Build 42 reference built straight from the game's script, translation and farming files (game build ${f.build}, as of ${f.date}). It lists every item and recipe and every way to unlock a recipe, plus a character builder, how every skill earns experience, crop growing seasons, a metalworking tech tree, craft paths and maps of pre-placed traps, leather rugs, greenhouses, generators, propane and zombie population. Made by BonSAI0t (twitch.tv/sogoodbonzy). Fan project, not affiliated with The Indie Stone.

Site: ${SITE}

## Pages
${PAGES(f).map(([name, hash, text]) => `- [${name}](${SITE}${hash}): ${text}`).join("\n")}

## Key rules (from the game's code)
- Research level = two thirds of the recipe's highest craft skill, rounded, minimum 1 (level 5 researches at 3, 9 at 6). Any one of the recipe's skills counts. With no craft skill, the auto-learn level is used. A few recipes set their own research level.
- Inventive trait: research 2 levels lower, auto-learn 1 level lower (never below 1).
- You can research a recipe from items on its researchable list and from the items it produces, unless it is tagged CannotBeResearched.
- saved_builds.txt lives in C:\\Users\\<you>\\Zomboid\\Lua\\ (Mac/Linux ~/Zomboid/Lua/). Line format: name:occupation;trait;trait;
- Cold hardy crops (Barley, Cabbage, Flax, Garlic, Kale, Leek, Rye, Wheat, Wild Garlic) ignore the winter curse and cold damage. Kale (stage 3+) and Carrots (stage 4+) also ignore their bad months.

## Data
- [Full learnable recipe list](${SITE}llms-full.txt): one line per recipe that must be learned (${f.learnable}), with every unlock route.
- [Metalworking tech tree image](${SITE}metalworking-tech-tree-2026-11.png)
`;
}

export function llmsFull(core: Core, names: LangPack, f: Facts): string {
  const lines = Object.entries(core.recipes)
    .filter(([, r]) => r.learn)
    .map(([id, r]) => ({ name: recipeName(names, id), line: recipeLine(core, names, id, r) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.line.localeCompare(b.line, "en"))
    .map((x) => x.line);
  return `# ${config.siteName}: full learnable recipe list

Project Zomboid Build 42 (game build ${f.build}), read from the game files as of ${f.date}. ${f.learnable} recipes must be learned. Each entry: craft skill; auto-learn level (Inventive -1); research level (Inventive -2) and items you can research it from; magazines; occupations and traits that grant it.

${lines.join("\n")}
`;
}

export function sitemap(f: Facts): string {
  const url = (loc: string, extra = ""): string => `  <url><loc>${SITE}${loc}</loc><lastmod>${f.iso}</lastmod>${extra}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${url("", "<changefreq>weekly</changefreq><priority>1.0</priority>")}
${url("llms.txt")}
${url("llms-full.txt")}
${url("metalworking-tech-tree-2026-11.png")}
</urlset>
`;
}

export function head(f: Facts): string {
  const title = `${config.siteName} · Project Zomboid B42 items, recipes, builds & metalworking`;
  const description = `Project Zomboid Build 42 reference: every item and recipe and how to unlock each recipe (auto-learn levels, research, magazines, traits), a character builder with saved_builds.txt export, crop growing seasons, a metalworking tech tree, craft paths and maps of pre-placed traps, leather rugs, greenhouses, generators, propane and zombie population. Read from the game files as of ${f.date}.`;
  const short = "Every Project Zomboid Build 42 item and recipe and how to unlock it, plus a character builder, growing seasons, a metalworking tech tree and a trap map.";
  const ogTitle = `${config.siteName}: Project Zomboid B42 items, recipes, builds and metalworking`;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${SITE}#site`, name: config.siteName, url: SITE, inLanguage: "en-US", publisher: { "@id": `${SITE}#author` } },
      {
        "@type": "WebApplication", "@id": `${SITE}#app`, name: config.siteName, url: SITE, applicationCategory: "ReferenceApplication",
        operatingSystem: "Any (web browser)", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        inLanguage: "en-US", dateModified: f.iso, description,
        about: { "@type": "VideoGame", name: "Project Zomboid", author: { "@type": "Organization", name: "The Indie Stone" }, url: "https://projectzomboid.com/" },
        featureList: ["Every item and recipe with unlock routes", "Research level rules from the game code", "Inventive trait adjustments", "Character builder with saved_builds.txt import and export", "Crop growing season calendar", "Metalworking tech tree", "Craft paths", "Map of pre-placed traps", "Map of leather rugs", "Map of greenhouses", "Map of generators and propane", "Zombie population map"],
        author: { "@id": `${SITE}#author` },
        // Retanaru's video, with the fields Google requires of every VideoObject (uploadDate, thumbnailUrl); the date,
        // length and thumbnail are the ones YouTube's own page gives (read Dec 20, 2026).
        isBasedOn: {
          "@type": "VideoObject", name: "From Stone To Steel In B42.8.1 Project Zomboid", url: "https://www.youtube.com/watch?v=MElOC7Krygc",
          description: "Retanaru's guide to metalworking in Project Zomboid Build 42.8.1, from stone tools to steel; the basis of the Almanac's Metalworking path.",
          uploadDate: "2025-05-29T12:05:01-07:00", duration: "PT14M7S", thumbnailUrl: "https://i.ytimg.com/vi/MElOC7Krygc/hqdefault.jpg",
          embedUrl: "https://www.youtube.com/embed/MElOC7Krygc",
          creator: { "@type": "Person", name: "Retanaru", url: "https://www.youtube.com/@Retanaru", sameAs: ["https://www.youtube.com/@Retanaru", "https://www.twitch.tv/retanaru"] } },
        license: config.mitUrl,
      },
      { "@type": "Person", "@id": `${SITE}#author`, name: "BonSAI0t", url: config.twitchUrl, sameAs: [config.twitchUrl, "https://github.com/BonSAI0t"] },
      {
        "@type": "FAQPage",
        mainEntity: [
          ["What skill level do you need to research a recipe in Project Zomboid Build 42?", "Two thirds of the recipe's highest craft skill requirement, rounded, with a minimum of 1 (for example a level 5 recipe researches at 3). You only need that level in any one of the recipe's skills. If the recipe has no craft skill, the auto-learn level is used instead. A few recipes set their own research level."],
          ["What does the Inventive trait do in Project Zomboid Build 42?", "Inventive lowers the skill level needed to research recipes by 2 and the level needed to auto-learn recipes by 1."],
          ["Which items can you research to learn a recipe?", "An item can teach the recipes on its researchable recipes list, plus any learnable recipe that produces that item, unless the recipe is tagged as cannot be researched."],
          ["Where is saved_builds.txt for Project Zomboid character builds?", "On Windows it is in C:\\Users\\<you>\\Zomboid\\Lua\\saved_builds.txt (Mac/Linux: ~/Zomboid/Lua/saved_builds.txt). Each line is name:occupation;trait;trait; and appears in the character creation Select to load dropdown."],
        ].map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
      },
    ],
  };
  const meta = (attr: string, key: string, value: string): string => `<meta ${attr}="${key}" content="${esc(value)}">`;
  return [
    `<title>${esc(title)}</title>`,
    meta("name", "google-site-verification", config.googleSiteVerification),
    meta("name", "description", description),
    meta("name", "keywords", "Project Zomboid, Build 42, B42, items, recipes, research, auto-learn, magazines, traits, occupations, character builder, saved_builds.txt, growing seasons, farming, metalworking, blacksmithing, forge, tech tree, Inventive trait, trap map"),
    meta("name", "author", "BonSAI0t"),
    meta("name", "robots", "index,follow,max-image-preview:large,max-snippet:-1"),
    `<link rel="canonical" href="${SITE}">`,
    `<link rel="alternate" type="text/plain" href="${SITE}llms.txt" title="LLM summary">`,
    `<link rel="sitemap" type="application/xml" href="${SITE}sitemap.xml">`,
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", config.siteName),
    meta("property", "og:title", ogTitle),
    meta("property", "og:description", short),
    meta("property", "og:url", SITE),
    meta("property", "og:image", `${SITE}og-image.png`),
    meta("property", "og:image:width", "1200"),
    meta("property", "og:image:height", "630"),
    meta("property", "og:image:alt", `${config.siteName}: a purple pixel book with a B on the cover`),
    meta("property", "og:locale", "en_US"),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", ogTitle),
    meta("name", "twitter:description", short),
    meta("name", "twitter:image", `${SITE}og-image.png`),
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
  ].join("\n  ");
}

export function noscript(f: Facts): string {
  return `<noscript><div class="nojs">
    <h1>${esc(config.siteName)}</h1>
    <p>A Project Zomboid Build 42 reference read from the game files (game build ${esc(f.build)}) as of ${esc(f.date)}. This page needs JavaScript for its interactive tools. It covers:</p>
    <ul>
${PAGES(f).map(([name, , text]) => `      <li><b>${esc(name)}</b>: ${esc(text)}</li>`).join("\n")}
    </ul>
    <p>Plain-text summary for AI tools: <a href="llms.txt">llms.txt</a>. Made by BonSAI0t, <a href="${config.twitchUrl}">${esc(config.twitchLabel)}</a>.</p>
  </div></noscript>`;
}

/** Writes the files into `out` and fills `out/index.html`. */
export function writeSeo(out: string): void {
  const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
  const core = read<Core>("data/core.json");
  const meta = read<Meta>("data/meta.json");
  const names = read<LangPack>("data/lang/en.json");
  const traps = read<Traps>("data/traps.json");
  const rugs = read<Rugs>("data/leather.json");
  const greenhouses = read<Greenhouses>("data/greenhouses.json");
  const power = read<Power>("data/power.json");
  const zombies = read<Zombies>("data/zombies.json");
  const f: Facts = {
    iso: meta.parsed_at,
    date: englishDate(meta.parsed_at),
    build: meta.game_build,
    learnable: Object.values(core.recipes).filter((r) => r.learn).length,
    items: Object.keys(core.items).length,
    builds: Object.values(core.recipes).filter((r) => r.kind === "build").length,
    crops: Object.keys(core.crops).length,
    traps: traps.traps.length,
    rugs: rugs.rugs.length,
    greenhouses: greenhouses.greenhouses.length,
    generators: power.things.filter((t) => t.kind === "generator").length,
    propane: power.things.filter((t) => t.kind !== "generator").length,
    zombieCells: zombies.worlds.tgsrr.cells.length,
  };
  writeFileSync(`${out}/sitemap.xml`, sitemap(f));
  writeFileSync(`${out}/llms.txt`, llms(f));
  writeFileSync(`${out}/llms-full.txt`, llmsFull(core, names, f));
  let page = readFileSync(`${out}/index.html`, "utf8");
  for (const [mark, text] of [["<!--seo:head-->", head(f)], ["<!--seo:noscript-->", noscript(f)]] as const) {
    if (!page.includes(mark)) throw new Error(`index.html lacks ${mark}`);
    page = page.replace(mark, () => text);
  }
  writeFileSync(`${out}/index.html`, page);
}
