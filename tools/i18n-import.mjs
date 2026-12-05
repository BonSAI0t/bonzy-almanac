// One-time import of v1's UI strings into i18n/<code>.json, renaming keys by tools/i18n-map.json.
// Usage: node tools/i18n-import.mjs <path to the v1 repo>
// Sources: English is the UI_EN object in v1's index.html; each other language is the `ui` block of lang/<code>.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const v1 = process.argv[2];
if (!v1) {
  console.error("usage: node tools/i18n-import.mjs <path to the v1 repo>");
  process.exit(2);
}
const map = JSON.parse(readFileSync("tools/i18n-map.json", "utf8"));

function readUiEn(html) {
  const marker = "const UI_EN=";
  const start = html.indexOf(marker);
  if (start < 0) throw new Error("UI_EN not found in index.html");
  let i = start + marker.length, depth = 0, inString = false;
  const from = i;
  for (; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) break;
  }
  return JSON.parse(html.slice(from, i + 1).replaceAll("<\\/", "</"));
}

/** v1 key -> v2 key, null for hand-authored content (moves to content/), throws if unmapped. */
function rename(key) {
  if (key in map.keys) return map.keys[key];
  for (const [from, to] of Object.entries(map.prefixes)) if (key.startsWith(from)) return to + key.slice(from.length);
  if (map.content.some((p) => key.startsWith(p))) return null;
  throw new Error(`v1 key "${key}" has no entry in tools/i18n-map.json`);
}

const targets = Object.values(map.keys);
if (new Set(targets).size !== targets.length) throw new Error("tools/i18n-map.json maps two v1 keys to one v2 key");

const uiEn = readUiEn(readFileSync(join(v1, "index.html"), "utf8"));
const packs = {};
for (const file of readdirSync(join(v1, "lang")).filter((f) => f.endsWith(".json")).sort()) {
  packs[file.slice(0, -5)] = JSON.parse(readFileSync(join(v1, "lang", file), "utf8")).ui;
}

// English has no pack: prefix keys (categories) take their id as the English text, as v1 did.
const prefixKeys = [...new Set(Object.values(packs).flatMap((ui) => Object.keys(ui)))].filter(
  (k) => !(k in map.keys) && rename(k) !== null,
);
const en = { ...uiEn };
for (const key of prefixKeys) {
  const prefix = Object.keys(map.prefixes).find((p) => key.startsWith(p));
  en[key] = key.slice(prefix.length);
}
for (const key of Object.keys(map.keys)) if (!(key in uiEn)) throw new Error(`mapped key "${key}" is not in v1's UI_EN`);

const order = [...Object.keys(map.keys), ...prefixKeys];
mkdirSync("i18n", { recursive: true });
for (const [code, ui] of Object.entries({ en, ...packs })) {
  for (const key of Object.keys(ui)) rename(key); // every v1 key is accounted for
  const out = {};
  for (const key of order) {
    if (!(key in ui)) throw new Error(`${code}: v1 has no "${key}"`);
    out[rename(key)] = ui[key];
  }
  writeFileSync(join("i18n", `${code}.json`), JSON.stringify(out, null, 2) + "\n");
}
console.log(`wrote ${Object.keys(packs).length + 1} files, ${order.length} keys each`);
