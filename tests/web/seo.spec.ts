// The files for search engines and AI tools, and the view counter (PLAN.md, Phase 4; tools/seo.ts).
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PARSED_DAY, open, watchErrors } from "./helpers";

const SITE = "https://bonsai0t.github.io/bonzy-almanac/";
const meta = JSON.parse(readFileSync("data/meta.json", "utf8")) as { parsed_at: string; game_build: string };
const core = JSON.parse(readFileSync("data/core.json", "utf8")) as { recipes: Record<string, { learn: boolean }> };
const learnable = Object.values(core.recipes).filter((r) => r.learn).length;

test("the page head carries the description, canonical address, share tags and structured data", async ({ request }) => {
  const page = await (await request.get("./")).text();
  expect(page).toContain(`<link rel="canonical" href="${SITE}">`);
  expect(page).toContain(`<meta property="og:image" content="${SITE}og-image.png">`);
  expect(page).toContain('<meta name="google-site-verification"');
  expect(page).toContain(`Read from the game files as of ${PARSED_DAY}.`);
  const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page)?.[1] ?? "{}") as { "@graph": { "@type": string; dateModified?: string }[] };
  expect(ld["@graph"].map((x) => x["@type"])).toEqual(["WebSite", "WebApplication", "Person", "FAQPage"]);
  expect(ld["@graph"][1]?.dateModified).toBe(meta.parsed_at);
  expect(page).not.toContain("<!--seo:");
});

test("the no-JavaScript text names every page and the data date", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("./");
  const text = page.locator(".nojs");
  await expect(text).toBeVisible();
  for (const name of ["Items and recipes", "Build a character", "Growing seasons", "Metalworking path", "Craft path", "Trap map"]) await expect(text).toContainText(name);
  await expect(text).toContainText(`game build ${meta.game_build}`);
  await context.close();
});

test("robots, sitemap and the llms files are served and dated from the data", async ({ request }) => {
  expect(await (await request.get("robots.txt")).text()).toContain(`Sitemap: ${SITE}sitemap.xml`);
  const sitemap = await (await request.get("sitemap.xml")).text();
  expect(sitemap).toContain(`<loc>${SITE}</loc><lastmod>${meta.parsed_at}</lastmod>`);
  for (const file of ["llms.txt", "llms-full.txt", "metalworking-tech-tree-2026-11.png", "og-image.png", "google4c3aa8c9018d7870.html"]) {
    expect((await request.get(file)).ok(), file).toBe(true);
  }
  const full = await (await request.get("llms-full.txt")).text();
  expect(full.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(learnable);
  // The research rule as the game computes it (DATA.md, Research rule): no craft skill -> 2/3 of auto-learn 8 = 5.
  expect(full).toContain("- Add Timer to Bomb (AddTimerToBomb): craft: no skill; auto-learn: Electrical 8; research at 5 from: ");
});

test("the footer shows the public view total, and no visit is counted off the live site", async ({ page }) => {
  const check = watchErrors(page);
  const counted: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("gc.zgo.at") || r.url().endsWith("/count")) counted.push(r.url());
  });
  await open(page, { lang: "en", hash: "#items" });
  await expect(page.locator(".foot .views")).toHaveText("12 345 views");
  await page.locator('.tabs a[data-page="build"]').click();
  expect(counted).toEqual([]);
  check();
});

test("the view line stays hidden when the counter can't be read", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items", views: null });
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".foot .views")).toBeHidden();
});
