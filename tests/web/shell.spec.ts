// Phase 2 exit (PLAN.md): the shell renders in all 28 languages with no overflow at 420, 1200 and 1650 px,
// and the page links route to the pages.
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

const CODES = readdirSync("i18n").map((f) => f.slice(0, -5)).sort();
const WIDTHS = [420, 1200, 1650];
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const NAV = ["nav.items", "nav.buildings", "nav.build", "nav.xp", "nav.seasons", "nav.metal", "nav.maps", "nav.bugs", "nav.credits", "nav.suggest"];

test("there are 28 languages", () => {
  expect(CODES).toHaveLength(28);
});

for (const code of CODES) {
  for (const width of WIDTHS) {
    test(`shell renders in ${code} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code });

      const s = strings(code);
      await expect(page.locator(".tabs a:visible")).toHaveText(NAV.map((k) => s[k] as string));
      await expect(page.locator("#page h1")).toHaveText(s["nav.items"] as string);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expect(page.locator(".databuild")).toContainText("42.");
      await expect(page.locator(".foot")).toContainText("BonSAI0t");
      await expectNoOverflow(page);

      // The language list must also stay on screen.
      await page.locator(".langbtn").click();
      await expect(page.locator(".langlist li")).toHaveCount(28);
      await expectNoOverflow(page);
      const box = await page.locator(".langlist").boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
      noErrors();
    });
  }
}

test("page links route, mark the current page and set the title", async ({ page }) => {
  await open(page, { lang: "en" });
  const en = strings("en");
  // The trap map's tab is Maps, shared with the leather and greenhouse maps.
  for (const [id, key] of [["build", "nav.build"], ["seasons", "nav.seasons"], ["metal", "nav.metal"], ["traps", "nav.traps"], ["credits", "nav.credits"], ["items", "nav.items"]] as const) {
    await page.locator(`.tabs a[data-page="${id}"]`).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(page.locator('.tabs a[aria-current="page"]')).toHaveText(en[id === "traps" ? "nav.maps" : key] as string);
    await expect(page.locator("#page h1")).toHaveText(en[key] as string);
    await expect(page).toHaveTitle(`${en[key]} · The Bonzy Almanac`);
  }
});

test("v1 and unknown addresses land on Items and recipes", async ({ page }) => {
  await open(page, { lang: "en", hash: "#recipes" });
  await expect(page).toHaveURL(/#items$/);
  await page.goto("./#nonsense");
  await expect(page).toHaveURL(/#items$/);
  await page.goto("./#path");
  await expect(page).toHaveURL(/#items$/);
});

test("item, recipe and path addresses open their page; the craft path link appears once a path is open", async ({ page }) => {
  await open(page, { lang: "en", hash: "#item:Base.Axe" });
  await expect(page.locator('.tabs a[aria-current="page"]')).toHaveAttribute("data-page", "items");
  await expect(page.locator("#page .itemhead .id")).toHaveText("Base.Axe");
  await expect(page.locator('.tabs a[data-page="path"]')).toBeHidden();

  await page.goto("./#path:MakeAxe");
  await expect(page.locator('.tabs a[data-page="path"]')).toBeVisible();
  await expect(page.locator('.tabs a[data-page="path"]')).toHaveAttribute("href", "#path:MakeAxe");
  await page.locator('.tabs a[data-page="build"]').click();
  await expect(page.locator('.tabs a[data-page="path"]')).toBeVisible();
});

test("the theme choice applies at once and survives a reload", async ({ page }) => {
  await open(page, { lang: "en" });
  const html = page.locator("html");
  await page.locator('.theme [data-mode="dark"]').click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('.theme [data-mode="dark"]')).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.locator('.theme [data-mode="auto"]').click();
  await expect(html).not.toHaveAttribute("data-theme", /.*/);
});

test("picking a language switches the page, keeps the route and survives a reload", async ({ page }) => {
  await open(page, { hash: "#seasons" });
  await page.locator(".langbtn").click();
  await page.locator('.langlist [data-lang="de"]').click();
  const de = strings("de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.locator("#page h1")).toHaveText(de["nav.seasons"] as string);
  await expect(page.locator(".langbtn")).toBeFocused();
  await page.reload();
  await expect(page.locator("#page h1")).toHaveText(de["nav.seasons"] as string);
});

test("the language list works from the keyboard; Esc closes it and returns focus", async ({ page }) => {
  await open(page, { lang: "en" });
  await page.locator(".langbtn").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('.langlist [data-lang="en"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('.langlist [data-lang="ar"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".langlist")).toBeHidden();
  await expect(page.locator(".langbtn")).toBeFocused();
});

test("the browser's language is used when nothing is saved", async ({ browser }) => {
  const context = await browser.newContext({ locale: "pt-BR" });
  const page = await context.newPage();
  await open(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await context.close();
});

test("the Twitch link shows LIVE when the channel is live", async ({ page }) => {
  await open(page, { lang: "en", live: ["sogoodbonzy"] });
  await expect(page.locator(".twitch .live-lbl")).toBeVisible();
  await expect(page.locator(".twitch")).toHaveAttribute("title", strings("en")["twitch.liveNow"] as string);
});

test("the Twitch link shows offline otherwise", async ({ page }) => {
  await open(page, { lang: "en" });
  await expect(page.locator(".twitch .live-lbl")).toBeHidden();
  await expect(page.locator(".twitch")).toHaveAttribute("title", strings("en")["twitch.offline"] as string);
});

test("the logo link clears v1's stored filters and goes to the start", async ({ page }) => {
  await open(page, { lang: "en", hash: "#credits" });
  await page.evaluate(() => localStorage.setItem("bz_rf", '{"q":"axe"}'));
  await page.locator(".home").click();
  await expect(page).toHaveURL(/#items$/);
  expect(await page.evaluate(() => localStorage.getItem("bz_rf"))).toBeNull();
});

test("data that fails to load shows the error banner, in the chosen language", async ({ page }) => {
  await page.route("**/data/core.json", (route) => route.abort());
  await open(page, { lang: "fr" });
  await expect(page.locator(".banner")).toHaveText(strings("fr")["shell.error.load"] as string);
  await expect(page.locator("#page")).toBeEmpty();
});

test("data of another schema version shows the version banner and mounts no page", async ({ page }) => {
  await page.route("**/data/meta.json", (route) =>
    route.fulfill({ json: { schema: 999, game_build: "42.22.2", parsed_at: "2026-11-27", inputs: { scripts: "", translate: "", lua: "" } } }),
  );
  await open(page, { lang: "en" });
  await expect(page.locator(".banner")).toHaveText(strings("en")["shell.error.schema"] as string);
  await expect(page.locator("#page")).toBeEmpty();
});

test("a language that fails to load falls back to English", async ({ page }) => {
  await page.route("**/i18n/de.json", (route) => route.abort());
  await open(page, { lang: "de" });
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  await expect(page.locator("#page h1")).toHaveText(strings("en")["nav.items"] as string);
});

test("the header stamp says v2 and the words in the page's language, tilted, and covers nothing clickable", async ({ browser }) => {
  for (const [lang, words] of [["en", "New & improved!"], ["de", "Neu & verbessert!"]] as const) {
    const page = await browser.newPage();
    await open(page, { lang, hash: "#items" });
    const stamp = page.locator(".hdr .stamp");
    await expect(stamp).toHaveAttribute("aria-label", `v2: ${words}`);
    await expect(stamp.locator(".stamp-t")).toHaveText(words);
    expect(await stamp.evaluate((el) => getComputedStyle(el).transform)).not.toBe("none");
    expect(await stamp.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    await page.close();
  }
});

test("every page's footer carries The Indie Stone's credit, in English, with both links", async ({ page }) => {
  await open(page, { lang: "de", hash: "#items" });
  for (const route of ["#items", "#build", "#seasons"]) {
    await page.goto(`./${route}`);
    const credit = page.locator("footer .indiecredit");
    await expect(credit).toHaveAttribute("lang", "en");
    await expect(credit).toContainText("Thanks to The Indie Stone for creating Project Zomboid (https://projectzomboid.com/)");
    await expect(credit.locator("a").nth(1)).toHaveAttribute("href", "https://projectzomboid.com/blog/support/terms-conditions/");
  }
});

for (const [code, hash] of [["en", "#items"], ["de", "#traps"]] as const) {
  test(`every footer shows the build number and commit of the built repo, linked to that commit (${code})`, async ({ page }) => {
    const { execSync } = await import("node:child_process");
    const n = execSync("git rev-list --count HEAD").toString().trim();
    const full = execSync("git rev-parse HEAD").toString().trim();
    await open(page, { lang: code, hash });
    await expect(page.locator(".foot .build")).toHaveText((strings(code)["footer.build"] as string).replace("{n}", n).replace("{id}", full.slice(0, 7)));
    await expect(page.locator(".foot .build a")).toHaveAttribute("href", `https://github.com/BonSAI0t/bonzy-almanac/commit/${full}`);
  });
}
