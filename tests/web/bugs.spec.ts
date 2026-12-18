// Bug tracker: the not-confirmed warning, the list from content/bugs.json, votes through the vote Worker, patch checks
// with videos that load only on request, and links to one bug.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const CODES = ["en", "de", "jp", "ar", "th", "ru"];

const API = "https://votes.test";
const L = (text: string): Record<string, string> => ({ en: text });
const FIXTURE = {
  votes_api: API,
  bugs: [
    {
      id: "door-glitch", approved_at: "2026-12-10", first_seen: "42.22.2", report: "https://example.com/report/1", fix: "https://example.com/mod/2", image: true, issue: 7,
      title: L("Doors open through walls"), what: L("A door can be opened from the wrong side."), steps: [L("Stand behind a wall."), L("Press E.")],
      checks: [
        { game_build: "42.22.2", checked_at: "2026-12-11", result: "present", video: "AAAAAAAAAAA" },
        { game_build: "42.23.0", checked_at: "2026-12-18", result: "present", video: "BBBBBBBBBBB" },
      ],
    },
    {
      id: "fridge-cold", approved_at: "2026-12-16", first_seen: "42.23.0", report: null, fix: null, image: false, issue: null,
      title: L("Fridges stay cold without power"), what: L("Food keeps after the power goes out."), steps: [],
      checks: [],
    },
    {
      id: "old-fixed", approved_at: "2026-12-01", first_seen: "42.21.0", report: null, fix: null, image: false, issue: null,
      title: L("Old fixed bug"), what: L("It was fixed."), steps: [],
      checks: [
        { game_build: "42.22.2", checked_at: "2026-12-02", result: "present", video: null },
        { game_build: "42.23.0", checked_at: "2026-12-18", result: "fixed", video: "CCCCCCCCCCC" },
      ],
    },
  ],
};

type VoteState = { counts: Record<string, number>; mine: string[]; posts: string[]; down?: boolean };

/** The bug list and a stand-in vote Worker (one vote per bug, like the real one on a single day). */
async function stub(page: Page, state: VoteState, list: unknown = FIXTURE): Promise<void> {
  await page.route("**/content/bugs.json", (route) => route.fulfill({ json: list }));
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (state.down) return route.fulfill({ status: 500, body: "" });
    const path = new URL(req.url()).pathname;
    if (req.method() === "GET" && path === "/votes") return route.fulfill({ json: { day: "2026-12-18", counts: state.counts, mine: state.mine } });
    const id = /^\/votes\/(.+)$/.exec(path)?.[1];
    if (req.method() === "POST" && id) {
      state.posts.push(id);
      const counted = !state.mine.includes(id);
      if (counted) {
        state.mine.push(id);
        state.counts[id] = (state.counts[id] ?? 0) + 1;
      }
      return route.fulfill({ json: { bug: id, counted, count: state.counts[id] } });
    }
    return route.fulfill({ status: 404, json: { error: "path" } });
  });
  await page.route("https://www.youtube-nocookie.com/**", (route) => route.fulfill({ body: "<html><body>video</body></html>", contentType: "text/html" }));
}

const titles = (page: Page) => page.locator(".bug h2");

test("the committed list: the warning shows, and an empty list says so", async ({ page }) => {
  const noErrors = watchErrors(page);
  type Committed = { bugs: { id: string; checks: { game_build: string; result: string }[] }[] };
  const committed = JSON.parse(readFileSync("content/bugs.json", "utf8")) as Committed;
  const latest = (b: Committed["bugs"][number]): string | undefined =>
    [...b.checks].sort((x, y) => y.game_build.localeCompare(x.game_build, "en", { numeric: true }))[0]?.result;
  const open_ = committed.bugs.filter((b) => latest(b) !== "fixed");
  await open(page, { lang: "en", hash: "#bugs" });
  await expect(page.locator("#page h1")).toHaveText(en["bugs.title"]!);
  await expect(page.locator(".bugwarn")).toContainText(en["bugs.warnTitle"]!);
  await expect(page.locator(".bugwarn")).toContainText("The Indie Stone has not confirmed them");
  await expect(page.locator("#page .lede")).toContainText(en["bugs.scope"]!);
  if (committed.bugs.length === 0) await expect(page.locator("#buglist")).toHaveText(en["bugs.empty"]!);
  else if (open_.length === 0) await expect(page.locator("#buglist")).toHaveText(en["bugs.allFixed"]!);
  else await expect(page.locator(".bug")).toHaveCount(open_.length);
  // Every committed bug shows once fixed ones are asked for, with its title.
  await page.locator("#bugfixed").check();
  await expect(page.locator(".bug")).toHaveCount(committed.bugs.length);
  await page.locator("#bugfixed").uncheck();
  noErrors();
});

test("bugs sort by votes, fixed bugs are hidden until asked for, and the order choice is kept", async ({ page }) => {
  const noErrors = watchErrors(page);
  await stub(page, { counts: { "fridge-cold": 5, "door-glitch": 2 }, mine: [], posts: [] });
  await open(page, { lang: "en", hash: "#bugs" });
  await expect(titles(page)).toHaveText(["Fridges stay cold without power", "Doors open through walls"]);
  await expect(page.locator("#bug-fridge-cold .votecount")).toHaveText("5");
  await expect(page.locator("#bug-door-glitch .bugstate").first()).toHaveText("Still there in 42.23.0");
  await expect(page.locator("#bug-fridge-cold .bugrow .bugstate")).toHaveText(en["bugs.unchecked"]!);
  await expect(page.locator("#bugfixedlabel")).toHaveText("Show fixed bugs (1)");
  // Fixed bugs: shown on request, with no vote button.
  await page.locator("#bugfixed").check();
  await expect(titles(page)).toHaveCount(3);
  await expect(page.locator("#bug-old-fixed .bugrow .bugstate")).toHaveText("Fixed in 42.23.0");
  await expect(page.locator("#bug-old-fixed [data-vote]")).toHaveCount(0);
  // Newest first, kept after a reload.
  await page.locator("#bugsort").selectOption("new");
  await expect(titles(page)).toHaveText(["Fridges stay cold without power", "Doors open through walls", "Old fixed bug"]);
  await page.reload();
  await expect(titles(page)).toHaveText(["Fridges stay cold without power", "Doors open through walls", "Old fixed bug"]);
  await expect(page.locator("#bugsort")).toHaveValue("new");
  noErrors();
});

test("a vote is sent once and the button says so; a bug voted for today can't be voted again", async ({ page }) => {
  const noErrors = watchErrors(page);
  const state: VoteState = { counts: { "door-glitch": 2 }, mine: ["fridge-cold"], posts: [] };
  state.counts["fridge-cold"] = 1;
  await stub(page, state);
  await open(page, { lang: "en", hash: "#bugs" });
  const fridge = page.locator("#bug-fridge-cold [data-vote]");
  await expect(fridge).toBeDisabled();
  await expect(fridge).toHaveAttribute("aria-pressed", "true");
  await expect(fridge).toContainText(en["bugs.voted"]!);
  const door = page.locator("#bug-door-glitch [data-vote]");
  await expect(door).toContainText(en["bugs.vote"]!);
  await door.click();
  await expect(page.locator("#bug-door-glitch [data-vote]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#bug-door-glitch [data-vote]")).toBeDisabled();
  await expect(page.locator("#bug-door-glitch .votecount")).toHaveText("3");
  expect(state.posts).toEqual(["door-glitch"]);
  // The list doesn't jump under the pointer: same order until the page is opened again.
  await expect(titles(page)).toHaveText(["Doors open through walls", "Fridges stay cold without power"]);
  noErrors();
});

test("when votes can't be reached, counts and buttons are hidden and the list still shows", async ({ page }) => {
  // A failed request logs a console error in Chromium (the network, not the page), so errors aren't watched here.
  await stub(page, { counts: {}, mine: [], posts: [], down: true });
  await open(page, { lang: "en", hash: "#bugs" });
  await expect(page.locator("#bugvotesdown")).toBeVisible();
  await expect(titles(page)).toHaveCount(2);
  await expect(page.locator("[data-vote]")).toHaveCount(0);
});

test("a video loads from YouTube's privacy-enhanced address only after Watch is pressed", async ({ page }) => {
  const noErrors = watchErrors(page);
  await stub(page, { counts: {}, mine: [], posts: [] });
  const asked: string[] = [];
  page.on("request", (r) => (r.url().includes("youtube") ? asked.push(r.url()) : null));
  await open(page, { lang: "en", hash: "#bugs" });
  await page.locator("#bug-door-glitch .bugtoggle").click();
  const rows = page.locator("#bug-door-glitch .bugchecks tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator("td").first()).toHaveText("42.23.0");
  expect(asked).toEqual([]);
  await rows.first().getByRole("button", { name: en["bugs.watch"]! }).click();
  const frame = page.locator("#bug-door-glitch .bugplayer iframe");
  await expect(frame).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/BBBBBBBBBBB\?/);
  await expect(frame).toHaveAttribute("title", "Lab video: Doors open through walls, build 42.23.0");
  await expect(page.locator("#bug-fridge-cold .bugchecks")).toHaveCount(0);
  noErrors();
});

test("a link to one bug opens it highlighted, a fixed one included; an unknown one says so", async ({ page }) => {
  const noErrors = watchErrors(page);
  await stub(page, { counts: {}, mine: [], posts: [] });
  await open(page, { lang: "en", hash: "#bug:old-fixed" });
  await expect(page.locator("#bug-old-fixed")).toHaveClass(/hl/);
  await expect(page.locator("#bug-old-fixed")).toBeFocused();
  await expect(page.locator("#bugfixed")).not.toBeChecked();
  // The title links to the bug itself.
  // Each open bug has a link to itself.
  await page.locator("#bug-door-glitch .bugtoggle").click();
  await expect(page.locator("#bug-door-glitch .buglink")).toHaveAttribute("href", "#bug:door-glitch");
  await page.locator("#bug-door-glitch .buglink").click();
  await expect(page.locator("#bug-door-glitch")).toHaveClass(/hl/);
  await expect(page.locator("#bug-old-fixed")).toHaveCount(0);
  await page.goto("./#bug:nope");
  await expect(page.locator("#bugnotfound")).toBeVisible();
  // Links to the official report and the GitHub suggestion.
  await expect(page.locator("#bug-door-glitch .bugmeta a").first()).toHaveAttribute("href", "https://example.com/report/1");
  await expect(page.locator("#bug-door-glitch .bugmeta a").nth(1)).toHaveAttribute("href", "https://example.com/mod/2");
  await expect(page.locator("#bug-door-glitch .bugmeta a").nth(1)).toHaveText(en["bugs.fix"]!);
  await expect(page.locator("#bug-door-glitch .bugmeta a").nth(2)).toHaveAttribute("href", "https://github.com/BonSAI0t/bonzy-almanac/issues/7");
  noErrors();
});

test("each bug is one row with its still or a ?, and opens and closes in place", async ({ page }) => {
  const noErrors = watchErrors(page);
  await stub(page, { counts: { "door-glitch": 3 }, mine: [], posts: [] });
  await open(page, { lang: "en", hash: "#bugs" });
  const door = page.locator("#bug-door-glitch");
  // Closed: the row only, about one line high.
  await expect(door.locator(".bugbody")).toBeHidden();
  await expect(door.locator(".bugtoggle")).toHaveAttribute("aria-expanded", "false");
  const box = await door.boundingBox();
  expect(box!.height).toBeLessThan(80);
  await expect(door.locator(".bugthumb img")).toHaveAttribute("src", "https://bonsai0t.github.io/bonzy-almanac-static/bugs/door-glitch.jpg");
  await expect(page.locator("#bug-fridge-cold .bugthumb")).toHaveText("?");
  // The title or the picture opens it; voting doesn't.
  await door.locator("[data-vote]").click();
  await expect(door.locator(".bugbody")).toBeHidden();
  await door.locator(".bugthumb").click();
  await expect(door.locator(".bugbody")).toBeVisible();
  await expect(door.locator(".bugtoggle")).toHaveAttribute("aria-expanded", "true");
  await expect(door.locator(".what")).toHaveText("A door can be opened from the wrong side.");
  await door.locator(".bugtoggle").click();
  await expect(door.locator(".bugbody")).toBeHidden();
  noErrors();
});

test("a still that doesn't load becomes a ?", async ({ page }) => {
  await stub(page, { counts: {}, mine: [], posts: [] });
  await open(page, { lang: "en", hash: "#items" });
  await page.route("https://bonsai0t.github.io/bonzy-almanac-static/bugs/**", (route) => route.abort());
  await page.evaluate(() => (window.location.hash = "#bugs"));
  await expect(page.locator("#bug-door-glitch .bugthumb")).toHaveText("?");
});

test("a list that can't be loaded says so", async ({ page }) => {
  await page.route("**/content/bugs.json", (route) => route.fulfill({ status: 404, body: "" }));
  await open(page, { lang: "en", hash: "#bugs" });
  await expect(page.locator("#buglist")).toHaveText(en["bugs.loadError"]!);
});

for (const code of CODES) {
  test(`the bug tracker reads in ${code}`, async ({ page }) => {
    const noErrors = watchErrors(page);
    await stub(page, { counts: { "door-glitch": 1234 }, mine: [], posts: [] });
    const s = strings(code);
    for (const width of [420, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, { lang: code, hash: "#bugs" });
      await expect(page.locator("#page h1")).toHaveText(s["bugs.title"]!);
      await expect(page.locator(".bugwarn strong")).toHaveText(s["bugs.warnTitle"]!);
      await expect(titles(page)).toHaveCount(2);
      // The second width keeps the page (only the hash is the same), so the bug may already be open.
      const toggle = page.locator("#bug-door-glitch .bugtoggle");
      if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
      await page.locator("#bug-door-glitch [data-video]").first().click();
      await expect(page.locator("#bug-door-glitch iframe")).toBeVisible();
      await expectNoOverflow(page);
    }
    noErrors();
  });
}
