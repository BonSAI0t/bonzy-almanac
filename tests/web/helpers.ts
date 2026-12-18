import { readFileSync } from "node:fs";
// Shared by the browser tests: deterministic network and a page that fails the test on any error.
import { expect, type Page } from "@playwright/test";

/** Twitch answers are stubbed so tests never depend on who is streaming (TESTING.md, Network). `live` lists the logins that are live. */
export async function stubTwitch(page: Page, live: readonly string[] = []): Promise<void> {
  await page.route("https://gql.twitch.tv/**", (route) => {
    const query = (JSON.parse(route.request().postData() ?? "{}") as { query?: string }).query ?? "";
    const logins = [...query.matchAll(/user\(login:"([^"]+)"\)/g)].map((m) => m[1] as string);
    const data = Object.fromEntries(logins.map((login, i) => [`u${i}`, { stream: live.includes(login) ? { type: "live" } : null }]));
    return route.fulfill({ json: { data } });
  });
  await page.route("https://decapi.me/**", (route) => route.fulfill({ body: "sogoodbonzy is offline" }));
}

/** Collects console errors and uncaught exceptions; call the returned function to assert there were none. */
export function watchErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return () => expect(errors).toEqual([]);
}

/** A 1×1 PNG. Game images (D16) are never fetched in tests: every static-repo URL gets this. */
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==", "base64");
export const STATIC_TILES = "https://bonsai0t.github.io/bonzy-almanac-static/**";
export async function stubStatic(page: Page): Promise<void> {
  await page.route(STATIC_TILES, (route) => route.fulfill({ body: PIXEL, contentType: "image/png" }));
}

/** The view counter's public total is stubbed; tests never count a visit (the script loads only on the live host). */
export async function stubViews(page: Page, count: string | null = "12 345"): Promise<void> {
  await page.route("https://bonalmanac.goatcounter.com/**", (route) =>
    count === null ? route.fulfill({ status: 500, body: "" }) : route.fulfill({ json: { count } }),
  );
}

/** The bug tracker's vote Worker is never called from tests: every workers.dev request gets an empty count. */
export async function stubVotes(page: Page): Promise<void> {
  await page.route("https://*.workers.dev/**", (route) => route.fulfill({ json: { day: "2026-12-18", counts: {}, mine: [] } }));
}

export async function open(page: Page, options: { lang?: string; hash?: string; live?: readonly string[]; views?: string | null } = {}): Promise<void> {
  await stubTwitch(page, options.live);
  await stubStatic(page);
  await stubVotes(page);
  await stubViews(page, options.views === undefined ? "12 345" : options.views);
  if (options.lang) {
    const lang = options.lang;
    await page.addInitScript((code) => {
      if (!localStorage.getItem("bz_lang")) localStorage.setItem("bz_lang", JSON.stringify(code));
    }, lang);
  }
  await page.goto(`./${options.hash ?? ""}`);
  await page.locator('.tabs a[aria-current="page"]').waitFor();
}

/** No horizontal page scroll (TESTING.md, Every page must pass). */
export async function expectNoOverflow(page: Page): Promise<void> {
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(scroll, "page is wider than the window").toBeLessThanOrEqual(client);
}

/** The committed data's game build and parse day ("Dec 15, 2026"), so tests follow a re-parse. */
const META = JSON.parse(readFileSync("data/meta.json", "utf8")) as { game_build: string; parsed_at: string };
export const BUILD = META.game_build;
export const PARSED_DAY = new Date(`${META.parsed_at}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
