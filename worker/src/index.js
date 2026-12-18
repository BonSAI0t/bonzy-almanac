// Bug tracker votes (ARCHITECTURE.md, Bug tracker): a Cloudflare Worker with a D1 database.
//
// A visitor's IP becomes a one-way voter id: HMAC-SHA256 under a key derived for each UTC day from VOTER_SECRET,
// which only the Worker holds. A plain hash of an IP could be reversed by trying every address; a keyed one can't
// without the secret. The IP is never stored, and ids from different days can't be linked to each other.
//
// One vote per voter, per bug, per UTC day; votes add up across days (Rob's call, Dec 18, 2026). Once a day is over,
// the daily job folds that day's ballots into per-bug totals and deletes them, voter ids included.
//
// Plain JavaScript (no build step) so tests/worker can import it directly under Node.

const BUG_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const LIST_TTL_MS = 5 * 60 * 1000;
const enc = new TextEncoder();

/** "2026-12-18" for the UTC day of `now` (ms). */
export function utcDay(now) {
  return new Date(now).toISOString().slice(0, 10);
}

async function hmac(keyBytes, text) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** The voter id for an IP on a day: 32 hex characters, not reversible without the secret. */
export async function voterId(secret, day, ip) {
  if (!secret || secret.length < 32) throw new Error("VOTER_SECRET is missing or shorter than 32 characters");
  const dayKey = await hmac(enc.encode(secret), `day:${day}`);
  return hex(await hmac(dayKey, `ip:${ip}`)).slice(0, 32);
}

// The bug list the site publishes; only its ids can be voted for. Cached per Worker instance.
let listCache = { url: "", at: 0, ids: null };

/** Forget the cached bug list (tests). */
export function resetCache() {
  listCache = { url: "", at: 0, ids: null };
}

async function knownBugs(env, now) {
  if (listCache.ids && listCache.url === env.BUGS_URL && now - listCache.at < LIST_TTL_MS) return listCache.ids;
  try {
    const res = await fetch(env.BUGS_URL, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`bug list: HTTP ${res.status}`);
    const doc = await res.json();
    const ids = new Set((doc.bugs ?? []).map((b) => b.id).filter((id) => typeof id === "string" && BUG_ID.test(id)));
    listCache = { url: env.BUGS_URL, at: now, ids };
    return ids;
  } catch (e) {
    // A stale list beats none; with no list at all, voting waits.
    if (listCache.ids && listCache.url === env.BUGS_URL) return listCache.ids;
    throw e;
  }
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return origin && allowed.includes(origin) ? origin : null;
}

function reply(status, body, origin) {
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", vary: "Origin" };
  if (origin) headers["access-control-allow-origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

/** Every bug's vote count: folded totals plus ballots not folded yet. */
async function counts(db) {
  const { results } = await db
    .prepare(
      "SELECT bug, SUM(n) AS n FROM (SELECT bug, votes AS n FROM totals UNION ALL SELECT bug, COUNT(*) AS n FROM ballots GROUP BY bug) GROUP BY bug",
    )
    .all();
  return Object.fromEntries(results.map((r) => [r.bug, Number(r.n)]));
}

/** Handles one request. `now` is injectable for tests. */
export async function handle(request, env, now = Date.now()) {
  const url = new URL(request.url);
  const origin = allowedOrigin(request, env);
  if (request.method === "OPTIONS") {
    if (!origin) return new Response(null, { status: 403 });
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "GET, POST",
        "access-control-max-age": "86400",
        vary: "Origin",
      },
    });
  }
  // Only the almanac itself may read or vote: a browser always sends Origin on these requests.
  if (!origin) return reply(403, { error: "origin" }, null);
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return reply(400, { error: "ip" }, origin);
  const day = utcDay(now);
  const voter = await voterId(env.VOTER_SECRET, day, ip);

  if (request.method === "GET" && url.pathname === "/votes") {
    const { results } = await env.DB.prepare("SELECT bug FROM ballots WHERE day = ? AND voter = ?").bind(day, voter).all();
    return reply(200, { day, counts: await counts(env.DB), mine: results.map((r) => r.bug).sort() }, origin);
  }

  const match = /^\/votes\/([^/]+)$/.exec(url.pathname);
  if (request.method === "POST" && match) {
    const bug = match[1];
    if (!BUG_ID.test(bug)) return reply(404, { error: "bug" }, origin);
    let ids;
    try {
      ids = await knownBugs(env, now);
    } catch {
      return reply(503, { error: "list" }, origin);
    }
    if (!ids.has(bug)) return reply(404, { error: "bug" }, origin);
    const res = await env.DB.prepare("INSERT OR IGNORE INTO ballots (day, voter, bug) VALUES (?, ?, ?)").bind(day, voter, bug).run();
    const all = await counts(env.DB);
    return reply(200, { bug, counted: res.meta.changes === 1, count: all[bug] ?? 0 }, origin);
  }

  return reply(404, { error: "path" }, origin);
}

/** The daily job: fold every finished day's ballots into totals and delete them, voter ids with them. */
export async function rollOver(env, now = Date.now()) {
  const today = utcDay(now);
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO totals (bug, votes) SELECT bug, COUNT(*) FROM ballots WHERE day < ? GROUP BY bug ON CONFLICT (bug) DO UPDATE SET votes = votes + excluded.votes",
    ).bind(today),
    env.DB.prepare("DELETE FROM ballots WHERE day < ?").bind(today),
  ]);
}

export default {
  fetch: (request, env) => handle(request, env),
  scheduled: (_event, env, ctx) => ctx.waitUntil(rollOver(env)),
};
