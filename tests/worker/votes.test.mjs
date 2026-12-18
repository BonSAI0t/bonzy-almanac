// The bug tracker's vote Worker (worker/src/index.js) against a real SQLite database standing in for D1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, test } from "node:test";
import { handle, resetCache, rollOver, utcDay, voterId } from "../../worker/src/index.js";

const SITE = "https://bonsai0t.github.io";
const SECRET = "a-test-secret-that-is-long-enough-0123456789";
const DAY1 = Date.parse("2026-12-18T10:00:00Z");
const DAY2 = Date.parse("2026-12-19T09:00:00Z");

/** The parts of D1's API the Worker uses, on node:sqlite. */
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("worker/schema.sql", "utf8"));
  const statement = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => statement(sql, a),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return {
    raw: db,
    prepare: (sql) => statement(sql),
    batch: async (stmts) => {
      db.exec("BEGIN");
      try {
        for (const s of stmts) db.prepare(s.sql).run(...s.args);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

let env;
let listFetches;
beforeEach(() => {
  resetCache();
  listFetches = 0;
  globalThis.fetch = async (url) => {
    listFetches++;
    assert.equal(url, env.BUGS_URL);
    return new Response(JSON.stringify({ bugs: [{ id: "door-glitch" }, { id: "fridge-cold" }] }), { status: 200 });
  };
  env = { DB: fakeD1(), VOTER_SECRET: SECRET, ALLOWED_ORIGINS: `${SITE}, http://127.0.0.1:4173`, BUGS_URL: "https://example.test/content/bugs.json" };
});

const req = (method, path, { ip = "203.0.113.7", origin = SITE } = {}) =>
  new Request(`https://votes.test${path}`, { method, headers: { ...(origin ? { Origin: origin } : {}), ...(ip ? { "CF-Connecting-IP": ip } : {}) } });
const call = async (method, path, opts, now = DAY1) => {
  const res = await handle(req(method, path, opts), env, now);
  return { status: res.status, headers: res.headers, body: res.headers.get("content-type")?.startsWith("application/json") ? await res.json() : null };
};

test("voter ids are one-way, stable within a day and different across days", async () => {
  const a = await voterId(SECRET, "2026-12-18", "203.0.113.7");
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.equal(a, await voterId(SECRET, "2026-12-18", "203.0.113.7"));
  assert.notEqual(a, await voterId(SECRET, "2026-12-19", "203.0.113.7"));
  assert.notEqual(a, await voterId(SECRET, "2026-12-18", "203.0.113.8"));
  assert.notEqual(a, await voterId(`${SECRET}x`, "2026-12-18", "203.0.113.7"));
  assert.ok(!a.includes("203"));
  await assert.rejects(() => voterId("short", "2026-12-18", "203.0.113.7"));
  assert.equal(utcDay(Date.parse("2026-12-18T23:59:59Z")), "2026-12-18");
});

test("one vote per bug per day counts; a second the same day does not", async () => {
  const first = await call("POST", "/votes/door-glitch");
  assert.deepEqual(first.body, { bug: "door-glitch", counted: true, count: 1 });
  assert.equal(first.headers.get("access-control-allow-origin"), SITE);
  const again = await call("POST", "/votes/door-glitch");
  assert.deepEqual(again.body, { bug: "door-glitch", counted: false, count: 1 });
  // Another bug, and another visitor, each count.
  assert.equal((await call("POST", "/votes/fridge-cold")).body.counted, true);
  assert.equal((await call("POST", "/votes/door-glitch", { ip: "198.51.100.2" })).body.count, 2);
  const read = await call("GET", "/votes");
  assert.deepEqual(read.body, { day: "2026-12-18", counts: { "door-glitch": 2, "fridge-cold": 1 }, mine: ["door-glitch", "fridge-cold"] });
});

test("votes add up across days, and the daily job keeps totals but no voter ids", async () => {
  await call("POST", "/votes/door-glitch");
  await call("POST", "/votes/door-glitch", { ip: "198.51.100.2" });
  // The next day the same visitor can vote again, even before the job has run.
  const next = await call("POST", "/votes/door-glitch", {}, DAY2);
  assert.deepEqual(next.body, { bug: "door-glitch", counted: true, count: 3 });
  await rollOver(env, DAY2);
  const rows = env.DB.raw.prepare("SELECT day, bug FROM ballots").all();
  assert.deepEqual(rows.map((r) => ({ ...r })), [{ day: "2026-12-19", bug: "door-glitch" }]);
  assert.deepEqual(env.DB.raw.prepare("SELECT bug, votes FROM totals").all().map((r) => ({ ...r })), [{ bug: "door-glitch", votes: 2 }]);
  const read = await call("GET", "/votes", {}, DAY2);
  assert.deepEqual(read.body.counts, { "door-glitch": 3 });
  assert.deepEqual(read.body.mine, ["door-glitch"]);
  // Running the job twice adds nothing.
  await rollOver(env, DAY2);
  assert.equal((await call("GET", "/votes", {}, DAY2)).body.counts["door-glitch"], 3);
});

test("the IP is never stored", async () => {
  await call("POST", "/votes/door-glitch", { ip: "203.0.113.77" });
  const dump = JSON.stringify(env.DB.raw.prepare("SELECT * FROM ballots").all());
  assert.ok(!dump.includes("203.0.113.77"));
});

test("only bugs on the published list can be voted for", async () => {
  assert.equal((await call("POST", "/votes/not-a-bug")).status, 404);
  assert.equal((await call("POST", "/votes/Bad%20Id")).status, 404);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM ballots").get().n, 0);
  // The list is fetched once and cached.
  await call("POST", "/votes/door-glitch");
  assert.equal(listFetches, 1);
});

test("with no list at all, voting waits; a stale list is used when a refresh fails", async () => {
  globalThis.fetch = async () => new Response("down", { status: 502 });
  assert.equal((await call("POST", "/votes/door-glitch")).status, 503);
  resetCache();
  globalThis.fetch = async () => new Response(JSON.stringify({ bugs: [{ id: "door-glitch" }] }));
  assert.equal((await call("POST", "/votes/door-glitch")).status, 200);
  globalThis.fetch = async () => new Response("down", { status: 502 });
  assert.equal((await call("POST", "/votes/door-glitch", { ip: "198.51.100.9" }, DAY1 + 10 * 60 * 1000)).body.count, 2);
});

test("other sites, missing IPs and unknown paths are refused", async () => {
  assert.equal((await call("POST", "/votes/door-glitch", { origin: "https://evil.example" })).status, 403);
  assert.equal((await call("GET", "/votes", { origin: null })).status, 403);
  assert.equal((await call("POST", "/votes/door-glitch", { ip: null })).status, 400);
  assert.equal((await call("GET", "/nope")).status, 404);
  assert.equal((await call("DELETE", "/votes/door-glitch")).status, 404);
  const pre = await call("OPTIONS", "/votes/door-glitch", { origin: "http://127.0.0.1:4173" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-methods"), "GET, POST");
  assert.equal((await call("OPTIONS", "/votes/door-glitch", { origin: "https://evil.example" })).status, 403);
});
