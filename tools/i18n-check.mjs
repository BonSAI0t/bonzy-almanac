// Validates i18n/<code>.json against i18n/en.json (I18N.md, Tooling).
// Also validates the translated texts in content/*.json.
// Usage: node tools/i18n-check.mjs [i18n dir] [data/lang dir] [content dir]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const KEY = /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/;
// Category ids come from the game data and are used as written ("Wall Coverings").
const CATEGORY_KEY = /^category\.\S(.*\S)?$/;

const placeholders = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(" ");
const tags = (s) => (s.match(/<\/?[a-z][a-z0-9]*/g) ?? []).sort().join(" ");

/** Problems in the English file itself. */
export function checkEnglish(en) {
  const errors = [];
  for (const [key, value] of Object.entries(en)) {
    if (!KEY.test(key) && !CATEGORY_KEY.test(key)) errors.push(`en: "${key}" is not a dotted, scoped key`);
    if (typeof value !== "string") errors.push(`en: "${key}" is not a string`);
    else if (!value.trim()) errors.push(`en: "${key}" is empty`);
    else if (tags(value) && !key.endsWith("Html")) errors.push(`en: "${key}" contains HTML but does not end in Html`);
  }
  return errors;
}

/** Problems in one language file, compared with English. */
export function checkLanguage(code, strings, en) {
  const errors = [];
  for (const key of Object.keys(en)) {
    if (!(key in strings)) {
      errors.push(`${code}: missing "${key}"`);
      continue;
    }
    const value = strings[key];
    if (typeof value !== "string") errors.push(`${code}: "${key}" is not a string`);
    else if (!value.trim()) errors.push(`${code}: "${key}" is empty`);
    else if (typeof en[key] === "string") {
      if (placeholders(value) !== placeholders(en[key]))
        errors.push(`${code}: "${key}" placeholders {${placeholders(value)}} differ from English {${placeholders(en[key])}}`);
      if (tags(value) !== tags(en[key]))
        errors.push(`${code}: "${key}" HTML tags [${tags(value)}] differ from English [${tags(en[key])}]`);
    }
  }
  for (const key of Object.keys(strings)) if (!(key in en)) errors.push(`${code}: "${key}" is not in English`);
  return errors;
}

/** Checks a whole folder. `codes` is the language list the site ships (the files in data/lang). */
export function checkDir(dir, codes) {
  const errors = [];
  const found = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort() : [];
  if (!found.includes("en")) return [`${dir}: en.json is missing`];
  if (codes) {
    for (const c of codes) if (!found.includes(c)) errors.push(`${c}: no ${c}.json, but data/lang has that language`);
    for (const c of found) if (!codes.includes(c)) errors.push(`${c}: ${c}.json has no matching file in data/lang`);
  }
  const load = (code) => {
    try {
      const parsed = JSON.parse(readFileSync(join(dir, `${code}.json`), "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
      errors.push(`${code}: the file is not a JSON object`);
    } catch (e) {
      errors.push(`${code}: ${e.message}`);
    }
    return null;
  };
  const en = load("en");
  if (!en) return errors;
  errors.push(...checkEnglish(en));
  for (const code of found) {
    if (code === "en") continue;
    const strings = load(code);
    if (strings) errors.push(...checkLanguage(code, strings, en));
  }
  return errors;
}

/**
 * Problems in one content file. A translated text is any object with a string "en": it must then hold
 * every language in `codes` and nothing else, with no empty values and English's placeholders and tags.
 */
export function checkContent(name, value, codes, path = "") {
  if (Array.isArray(value)) return value.flatMap((v, i) => checkContent(name, v, codes, `${path}[${i}]`));
  if (!value || typeof value !== "object") return [];
  if (typeof value.en !== "string") {
    return Object.entries(value).flatMap(([k, v]) => checkContent(name, v, codes, path ? `${path}.${k}` : k));
  }
  const errors = [];
  const where = `${name}: ${path}`;
  if (!value.en.trim()) errors.push(`${where} is empty in English`);
  for (const code of codes) {
    const text = value[code];
    if (typeof text !== "string" || !text.trim()) errors.push(`${where} has no ${code} text`);
    else if (placeholders(text) !== placeholders(value.en)) errors.push(`${where} ${code} placeholders differ from English`);
    else if (tags(text) !== tags(value.en)) errors.push(`${where} ${code} HTML tags differ from English`);
  }
  for (const code of Object.keys(value)) if (!codes.includes(code)) errors.push(`${where} has text for "${code}", which is not a site language`);
  return errors;
}

/** Checks every .json file in the content folder. */
export function checkContentDir(dir, codes) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      try {
        return checkContent(f, JSON.parse(readFileSync(join(dir, f), "utf8")), codes);
      } catch (e) {
        return [`${f}: ${e.message}`];
      }
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] ?? "i18n";
  const langDir = process.argv[3] ?? "data/lang";
  const codes = existsSync(langDir) ? readdirSync(langDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)) : null;
  const errors = checkDir(dir, codes);
  if (codes) errors.push(...checkContentDir(process.argv[4] ?? "content", codes));
  for (const e of errors) console.error(e);
  const count = existsSync(join(dir, "en.json")) ? Object.keys(JSON.parse(readFileSync(join(dir, "en.json"), "utf8"))).length : 0;
  console.log(`${errors.length} i18n errors (${count} keys, ${codes ? codes.length : "?"} languages)`);
  process.exit(errors.length ? 1 : 0);
}
