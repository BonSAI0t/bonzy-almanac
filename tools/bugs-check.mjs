// Checks content/bugs.json, the bug tracker's list (ARCHITECTURE.md, Bug tracker). Translations are checked by
// tools/i18n-check.mjs like every content file; this checks everything else.
// Usage: node tools/bugs-check.mjs [file]
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const BUILD = /^\d+\.\d+\.\d+$/;
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
const RESULTS = ["present", "fixed", "unclear"];

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const isHttps = (s) => {
  try {
    return new URL(s).protocol === "https:";
  } catch {
    return false;
  }
};
const isText = (v) => !!v && typeof v === "object" && !Array.isArray(v) && typeof v.en === "string" && v.en.trim() !== "";
const keysOnly = (obj, keys, where, errors) => {
  for (const k of Object.keys(obj)) if (!keys.includes(k)) errors.push(`${where}: unknown field "${k}"`);
  for (const k of keys) if (!(k in obj)) errors.push(`${where}: "${k}" is missing`);
};

/** Problems in the parsed bug list. */
export function checkBugs(doc) {
  const errors = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return ["the file is not a JSON object"];
  keysOnly(doc, ["votes_api", "bugs"], "file", errors);
  if (doc.votes_api !== null && !(isHttps(doc.votes_api) && !doc.votes_api.endsWith("/"))) errors.push("votes_api must be null or an https address without a trailing /");
  if (!Array.isArray(doc.bugs)) return [...errors, "bugs is not a list"];
  const seen = new Set();
  doc.bugs.forEach((bug, i) => {
    const where = `bugs[${i}]${bug && typeof bug.id === "string" ? ` (${bug.id})` : ""}`;
    if (!bug || typeof bug !== "object") return errors.push(`${where}: not an object`);
    keysOnly(bug, ["id", "approved_at", "first_seen", "report", "fix", "image", "issue", "title", "what", "steps", "checks"], where, errors);
    if (typeof bug.id !== "string" || !ID.test(bug.id)) errors.push(`${where}: id must be lowercase letters, digits and dashes`);
    else if (seen.has(bug.id)) errors.push(`${where}: id is used twice`);
    else seen.add(bug.id);
    if (!isDate(bug.approved_at)) errors.push(`${where}: approved_at is not a date (YYYY-MM-DD)`);
    if (typeof bug.first_seen !== "string" || !BUILD.test(bug.first_seen)) errors.push(`${where}: first_seen is not a game build`);
    if (bug.report !== null && !isHttps(bug.report)) errors.push(`${where}: report must be null or an https address`);
    if (bug.fix !== null && !isHttps(bug.fix)) errors.push(`${where}: fix must be null or an https address`);
    if (typeof bug.image !== "boolean") errors.push(`${where}: image must be true or false`);
    if (bug.issue !== null && !(Number.isInteger(bug.issue) && bug.issue > 0)) errors.push(`${where}: issue must be null or an issue number`);
    if (!isText(bug.title)) errors.push(`${where}: title needs an English text`);
    if (!isText(bug.what)) errors.push(`${where}: what needs an English text`);
    if (!Array.isArray(bug.steps) || !bug.steps.every(isText)) errors.push(`${where}: steps must be a list of texts`);
    if (!Array.isArray(bug.checks)) return errors.push(`${where}: checks is not a list`);
    const builds = new Set();
    bug.checks.forEach((check, j) => {
      const at = `${where} checks[${j}]`;
      if (!check || typeof check !== "object") return errors.push(`${at}: not an object`);
      keysOnly(check, ["game_build", "checked_at", "result", "video"], at, errors);
      if (typeof check.game_build !== "string" || !BUILD.test(check.game_build)) errors.push(`${at}: game_build is not a game build`);
      else if (builds.has(check.game_build)) errors.push(`${at}: build ${check.game_build} is checked twice`);
      else builds.add(check.game_build);
      if (!isDate(check.checked_at)) errors.push(`${at}: checked_at is not a date (YYYY-MM-DD)`);
      else if (isDate(bug.approved_at) && check.checked_at < bug.approved_at && check.game_build !== bug.first_seen) errors.push(`${at}: checked before the bug was approved`);
      if (!RESULTS.includes(check.result)) errors.push(`${at}: result must be one of ${RESULTS.join(", ")}`);
      if (check.video !== null && !(typeof check.video === "string" && VIDEO.test(check.video))) errors.push(`${at}: video must be null or a YouTube video id`);
    });
  });
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? "content/bugs.json";
  let errors;
  try {
    errors = checkBugs(JSON.parse(readFileSync(file, "utf8")));
  } catch (e) {
    errors = [`${file}: ${e.message}`];
  }
  for (const e of errors) console.error(e);
  console.log(`${errors.length} bug list errors`);
  process.exit(errors.length ? 1 : 0);
}
