// Rules of tools/i18n-check.mjs on small made-up files, plus the committed i18n/ folder.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { checkContent, checkContentDir, checkDir, checkEnglish, checkLanguage } from "../../tools/i18n-check.mjs";

const en = {
  "recipes.count": "{n} learnable recipes",
  "metal.introHtml": "Based on <b>{name}</b>'s tree",
  "category.Wall Coverings": "Wall Coverings",
};
const good = {
  "recipes.count": "{n} erlernbare Rezepte",
  "metal.introHtml": "Nach dem Baum von <b>{name}</b>",
  "category.Wall Coverings": "Wandverkleidungen",
};

test("a complete translation passes", () => {
  assert.deepEqual(checkEnglish(en), []);
  assert.deepEqual(checkLanguage("de", good, en), []);
});

test("a missing key is reported", () => {
  const { "recipes.count": _, ...rest } = good;
  assert.deepEqual(checkLanguage("de", rest, en), ['de: missing "recipes.count"']);
});

test("a key English does not have is reported", () => {
  const errors = checkLanguage("de", { ...good, "recipes.old": "x" }, en);
  assert.deepEqual(errors, ['de: "recipes.old" is not in English']);
});

test("an empty value is reported", () => {
  assert.match(checkLanguage("de", { ...good, "recipes.count": "  " }, en)[0], /"recipes.count" is empty/);
  assert.match(checkEnglish({ "recipes.count": "" })[0], /"recipes.count" is empty/);
});

test("placeholders must match English", () => {
  assert.match(checkLanguage("de", { ...good, "recipes.count": "{x} Rezepte" }, en)[0], /placeholders/);
  assert.match(checkLanguage("de", { ...good, "recipes.count": "Rezepte" }, en)[0], /placeholders/);
});

test("HTML tags must match English", () => {
  assert.match(checkLanguage("de", { ...good, "metal.introHtml": "Nach <i>{name}</i>" }, en)[0], /HTML tags/);
  assert.match(checkLanguage("de", { ...good, "recipes.count": "<b>{n}</b> Rezepte" }, en)[0], /HTML tags/);
});

test("English HTML is allowed only in keys ending Html", () => {
  assert.match(checkEnglish({ "recipes.note": "<b>Research</b>" })[0], /does not end in Html/);
});

test("English keys are dotted and scoped", () => {
  assert.match(checkEnglish({ search: "Search" })[0], /not a dotted, scoped key/);
  assert.match(checkEnglish({ "r.Search": "Search" })[0], /not a dotted, scoped key/);
});

test("the committed i18n/ folder is valid and covers every language in data/lang", () => {
  const codes = readdirSync("data/lang").map((f) => f.slice(0, -5));
  assert.deepEqual(checkDir("i18n", codes), []);
});

test("the mapping table renames every v1 key to a distinct key that English has", () => {
  const map = JSON.parse(readFileSync("tools/i18n-map.json", "utf8"));
  const committed = JSON.parse(readFileSync("i18n/en.json", "utf8"));
  const targets = Object.values(map.keys);
  assert.equal(new Set(targets).size, targets.length);
  for (const key of targets) assert.ok(key in committed, key);
});

test("content texts need every language, and only site languages", () => {
  const codes = ["en", "de", "fr"];
  const ok = { ideas: [{ text: { en: "Hello {n}", de: "Hallo {n}", fr: "Bonjour {n}" }, link: { href: "https://example.org", label: "x" } }] };
  assert.deepEqual(checkContent("c.json", ok, codes), []);
  const noFr = { ideas: [{ text: { en: "Hello", de: "Hallo" } }] };
  assert.deepEqual(checkContent("c.json", noFr, codes), ["c.json: ideas[0].text has no fr text"]);
  const extra = { text: { en: "Hello", de: "Hallo", fr: "Bonjour", xx: "?" } };
  assert.match(checkContent("c.json", extra, codes)[0], /"xx", which is not a site language/);
  const vars = { text: { en: "Hello {n}", de: "Hallo", fr: "Bonjour {n}" } };
  assert.match(checkContent("c.json", vars, codes)[0], /de placeholders differ/);
});

test("the committed content/ folder is valid", () => {
  const codes = readdirSync("data/lang").map((f) => f.slice(0, -5));
  assert.deepEqual(checkContentDir("content", codes), []);
});
