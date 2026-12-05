// Adds or replaces UI strings in every i18n/<code>.json, keeping all files in the same key order.
// Usage: node tools/i18n-add.mjs <strings.json>
// strings.json: { "<key>": { "after": "<existing key>", "replaces": "<old key>", "en": "...", "de": "...", ... } }
//   after:    put the new key after this one (default: at the end);
//   replaces: remove this key and put the new one in its place;
//   one text per language code; every language in i18n/ must be present.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = process.argv[2];
if (!file) {
  console.error("usage: node tools/i18n-add.mjs <strings.json>");
  process.exit(2);
}
const additions = JSON.parse(readFileSync(file, "utf8"));
const codes = readdirSync("i18n").filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));

for (const [key, spec] of Object.entries(additions)) {
  const missing = codes.filter((c) => typeof spec[c] !== "string" || !spec[c].trim());
  if (missing.length) throw new Error(`"${key}" has no text for: ${missing.join(", ")}`);
}

for (const code of codes) {
  const path = join("i18n", `${code}.json`);
  let entries = Object.entries(JSON.parse(readFileSync(path, "utf8")));
  for (const [key, spec] of Object.entries(additions)) {
    const anchor = spec.replaces ?? spec.after;
    let at = anchor ? entries.findIndex(([k]) => k === anchor) : entries.length - 1;
    if (anchor && at < 0) throw new Error(`${code}: "${anchor}" not found (needed to place "${key}")`);
    entries = entries.filter(([k]) => k !== key || k === anchor);
    at = anchor ? entries.findIndex(([k]) => k === anchor) : entries.length - 1;
    if (spec.replaces) entries.splice(at, 1, [key, spec[code]]);
    else entries.splice(at + 1, 0, [key, spec[code]]);
  }
  writeFileSync(path, JSON.stringify(Object.fromEntries(entries), null, 2) + "\n");
}
console.log(`${Object.keys(additions).length} keys written to ${codes.length} files`);
