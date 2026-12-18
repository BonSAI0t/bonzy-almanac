// The bug tracker's list (content/bugs.json) and its checker (tools/bugs-check.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkBugs } from "../../tools/bugs-check.mjs";

const T = { en: "text" };
const good = () => ({
  votes_api: "https://bonzy-almanac-votes.example.workers.dev",
  bugs: [
    {
      id: "door-glitch", approved_at: "2026-12-10", first_seen: "42.22.2", report: "https://example.com/1", fix: "https://example.com/mod", image: false, issue: 7,
      title: T, what: T, steps: [T],
      checks: [{ game_build: "42.23.0", checked_at: "2026-12-18", result: "present", video: "AAAAAAAAAAA" }],
    },
  ],
});

test("the committed list passes", () => {
  assert.deepEqual(checkBugs(JSON.parse(readFileSync("content/bugs.json", "utf8"))), []);
});

test("a good list passes", () => {
  assert.deepEqual(checkBugs(good()), []);
  assert.deepEqual(checkBugs({ votes_api: null, bugs: [] }), []);
});

test("each kind of mistake is caught", () => {
  const cases = [
    [(d) => (d.votes_api = "http://x.test"), /votes_api/],
    [(d) => (d.votes_api = "https://x.test/"), /votes_api/],
    [(d) => (d.extra = 1), /unknown field "extra"/],
    [(d) => (d.bugs[0].id = "Door Glitch"), /id must be/],
    [(d) => d.bugs.push(structuredClone(d.bugs[0])), /used twice/],
    [(d) => (d.bugs[0].approved_at = "2026-02-30"), /approved_at/],
    [(d) => (d.bugs[0].first_seen = "B42"), /first_seen/],
    [(d) => (d.bugs[0].report = "javascript:alert(1)"), /report/],
    [(d) => (d.bugs[0].issue = 0), /issue/],
    [(d) => (d.bugs[0].fix = "ftp://x"), /fix/],
    [(d) => (d.bugs[0].image = "yes"), /image/],
    [(d) => (d.bugs[0].title = { de: "x" }), /title/],
    [(d) => (d.bugs[0].steps = ["plain"]), /steps/],
    [(d) => delete d.bugs[0].what, /"what" is missing/],
    [(d) => (d.bugs[0].checks[0].result = "gone"), /result/],
    [(d) => (d.bugs[0].checks[0].video = "https://youtu.be/x"), /video/],
    [(d) => (d.bugs[0].checks[0].game_build = "latest"), /game_build/],
    [(d) => d.bugs[0].checks.push({ ...d.bugs[0].checks[0] }), /checked twice/],
    [(d) => (d.bugs[0].checks[0].checked_at = "2026-12-01"), /before the bug was approved/],
  ];
  for (const [mutate, expected] of cases) {
    const doc = good();
    mutate(doc);
    const errors = checkBugs(doc);
    assert.ok(errors.some((e) => expected.test(e)), `${expected} not in ${JSON.stringify(errors)}`);
  }
});
