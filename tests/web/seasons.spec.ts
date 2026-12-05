// Growing seasons: parity with v1 (tests/parity/seasons.json, recorded from v1's data), filters, languages.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

const V1 = JSON.parse(readFileSync("tests/parity/seasons.json", "utf8")) as {
  crops: number;
  coldHardy: number;
  perMonth: number[];
  perMonthWithBad: number[];
  knownBy: Record<string, number>;
  calendar: Record<string, string>;
};
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const rows = (page: Page) => page.locator(".seasons tbody tr");
const LETTER: Record<string, string> = { best: "b", sow: "s", risk: "r", bad: "x", out: "-" };

test("lists every crop v1 lists, with the same twelve months each", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  await expect(rows(page)).toHaveCount(V1.crops);
  await expect(page.locator("#seasonout h2 small")).toHaveText(`${V1.crops} crops`);
  const shown = await page.locator(".seasons tbody tr").evaluateAll((trs, letters) =>
    Object.fromEntries(
      trs.map((tr) => [
        (tr as HTMLElement).dataset.crop,
        [...tr.querySelectorAll(".mc")].map((cell) => letters[[...cell.classList].find((c) => c in letters) ?? ""]).join(""),
      ]),
    ), LETTER);
  expect(shown).toEqual(V1.calendar);
  await expect(page.locator(".seasons .pill", { hasText: en["seasons.coldHardy"] as string })).toHaveCount(V1.coldHardy);
});

test("picking a month lists v1's crops for it, with and without bad months", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  for (let month = 1; month <= 12; month++) {
    await page.locator("#sm").selectOption(String(month));
    await page.locator("#sbad").uncheck();
    await expect(page.locator("#seasonout h2 small")).toHaveAttribute("data-count", String(V1.perMonth[month - 1]));
    await expect(rows(page)).toHaveCount(V1.perMonth[month - 1] as number);
    await page.locator("#sbad").check();
    await expect(page.locator("#seasonout h2 small")).toHaveAttribute("data-count", String(V1.perMonthWithBad[month - 1]));
  }
});

test("a chosen month sorts best first and labels each crop", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  await page.locator("#sm").selectOption("9");
  await page.locator("#sbad").check();
  const kinds = await page.locator(".seasons tbody .mpill").evaluateAll((pills) =>
    pills.map((p) => ["best", "sow", "risk", "bad"].find((k) => p.classList.contains(k))),
  );
  const rank = { best: 0, sow: 1, risk: 2, bad: 4 } as Record<string, number>;
  expect(kinds.length).toBe(V1.perMonthWithBad[8]);
  expect([...kinds].sort((a, b) => (rank[a as string] as number) - (rank[b as string] as number))).toEqual(kinds);
  await expect(page.locator(".seasons tbody .mpill").first()).toContainText("Sep: ");
});

test("Known by offers v1's occupations and traits, each listing v1's crops", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  const options = page.locator("#sk option");
  await expect(options).toHaveText([en["seasons.anyone"] as string, ...Object.keys(V1.knownBy)]);
  for (const [name, count] of Object.entries(V1.knownBy)) {
    await page.locator("#sk").selectOption({ label: name });
    await expect(page.locator("#seasonout h2 small")).toHaveText(`${count} known from the start`);
    await expect(rows(page)).toHaveCount(count);
    await expect(page.locator(".cropsub").first()).toContainText(`Known from ${name}`);
  }
});

test("search matches crop, produce and seed names, and marks the match", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  await page.locator("#sq").fill("wheat");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator(".cropname mark")).toHaveText("Wheat");
  await page.locator("#sq").fill("sheaf");
  await expect(page.locator('tr[data-crop="Barley"]')).toBeVisible();
  await page.locator("#sq").fill("zzzz");
  await expect(page.locator("#seasonout .note")).toHaveText(en["seasons.empty"] as string);
});

test("rows say who knows the season and what teaches it, without empty seed packets", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  const barley = page.locator('tr[data-crop="Barley"] .cropsub');
  await expect(barley).toContainText("Known from ");
  await expect(barley).toContainText("Learn from: ");
  await expect(page.locator(".cropsub", { hasText: "Empty" })).toHaveCount(0);
});

test("a month with nothing in season says so and points at bad months", async ({ page }) => {
  const empty = V1.perMonth.findIndex((n) => n === 0);
  test.skip(empty < 0, "every month has a crop in season");
  await open(page, { lang: "en", hash: "#seasons" });
  await page.locator("#sm").selectOption(String(empty + 1));
  await expect(page.locator("#seasonout .note")).toContainText("Nothing is in planting season");
});

test("filters survive leaving the page, and the logo link clears them", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  await page.locator("#sq").fill("wheat");
  await page.locator('.tabs a[data-page="credits"]').click();
  await page.locator('.tabs a[data-page="seasons"]').click();
  await expect(page.locator("#sq")).toHaveValue("wheat");
  await expect(rows(page)).toHaveCount(1);
  await page.locator(".home").click();
  await page.locator('.tabs a[data-page="seasons"]').click();
  await expect(page.locator("#sq")).toHaveValue("");
  await expect(rows(page)).toHaveCount(V1.crops);
});

test("typing in the search box keeps the focus there", async ({ page }) => {
  await open(page, { lang: "en", hash: "#seasons" });
  await page.locator("#sq").click();
  await page.keyboard.type("car");
  await expect(page.locator("#sq")).toBeFocused();
  await expect(page.locator("#sq")).toHaveValue("car");
});

test("this month is outlined in every row", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-05-10T12:00:00"));
  await open(page, { lang: "en", hash: "#seasons" });
  await expect(page.locator(".seasons tbody .mc.now")).toHaveCount(V1.crops);
  await expect(page.locator('tr[data-crop="Barley"] td.m').nth(4).locator(".mc")).toHaveClass(/\bnow\b/);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`seasons in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#seasons" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.seasons"] as string);
      await expect(page.locator('label[for="sq"] span')).toHaveText(s["seasons.search"] as string);
      await expect(page.locator(".seasons thead th").first()).toHaveText(s["seasons.crop"] as string);
      await expect(rows(page)).toHaveCount(V1.crops);
      const names = JSON.parse(readFileSync(`data/lang/${code}.json`, "utf8")) as { cr: Record<string, string> };
      await expect(page.locator('tr[data-crop="Barley"] .cropname')).toContainText(names.cr["Barley"] as string);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expectNoOverflow(page);
      noErrors();
    });
  }
}
