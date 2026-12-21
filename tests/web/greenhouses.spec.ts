// Greenhouse map: every greenhouse of data/greenhouses.json is a dot at its middle square and a row; size filters,
// photos, the Maps tab it shares with the trap and leather maps, and languages. The map mechanics are the trap
// map's (traps.spec.ts).
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

type Greenhouse = { x: number; y: number; z: number; squares: number; photo: boolean };
const DATA = JSON.parse(readFileSync("data/greenhouses.json", "utf8")) as { photos: string | null; greenhouses: Greenhouse[] };
// The greenhouses follow the traps and rugs on the Maps page, so a greenhouse's row is numbered after them.
const AFTER = ["traps", "leather"].reduce((n, file) => n + (Object.values(JSON.parse(readFileSync(`data/${file}.json`, "utf8")) as unknown[]).find(Array.isArray) as unknown[]).length, 0);
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const size = (g: Greenhouse): string => (g.squares >= 60 ? "large" : g.squares >= 20 ? "medium" : "small");
const named = (g: Greenhouse): string => (en["greenhouses.name"] as string).replace("{n}", String(g.squares));

test("every greenhouse is a dot at its middle square and a row with its size, square and floor", async ({ page }) => {
  await open(page, { lang: "en", hash: "#greenhouses" });
  await expect(page.locator("#page h1")).toHaveText(en["nav.maps"] as string);
  await expect(page.locator("#traprows tr")).toHaveCount(DATA.greenhouses.length);
  await expect(page.locator("#trapcount")).toHaveText(`${DATA.greenhouses.length} greenhouses`);
  const rows = await page.locator("#traprows tr").evaluateAll((trs) => trs.map((tr) => [tr.querySelector("button")?.textContent?.trim(), tr.querySelectorAll("td")[2]?.textContent?.trim()]));
  expect([...rows].sort()).toEqual(DATA.greenhouses.map((g) => [named(g), `${g.x}, ${g.y}`]).sort());
  await expect(page.locator("#traprows a")).toHaveCount(0);
  const dots = await page.locator("#trapsvg circle").evaluateAll((cs) => cs.map((c) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))]));
  const byXY = (a: number[], b: number[]) => (a[0] as number) - (b[0] as number) || (a[1] as number) - (b[1] as number);
  expect([...dots].sort(byXY)).toEqual(DATA.greenhouses.map((g) => [g.x + 0.5, g.y + 0.5]).sort(byXY));
  await expect(page.locator(".mapnote[data-layer=\"greenhouses\"] p").nth(1)).toHaveText(en["greenhouses.crops"] as string);
  await expect(page.locator(".mapnote[data-layer=\"greenhouses\"] p")).toHaveCount(2);
});

test("the filters are by size, in the dot's color", async ({ page }) => {
  await open(page, { lang: "en", hash: "#greenhouses" });
  await expect(page.locator("#traptypes [data-type]")).toHaveCount(4);
  for (const group of ["small", "medium", "large"]) {
    const these = DATA.greenhouses.filter((g) => size(g) === group);
    const chip = page.locator(`#traptypes [data-type="${group}"]`);
    await expect(chip).toHaveText(`${en[`greenhouses.${group}`]} ${these.length}`);
    await expect(chip.locator(".sw")).toHaveClass(new RegExp(`t-glass-${group}`));
    await chip.click();
    await expect(page.locator("#traprows tr")).toHaveCount(these.length);
    await expect(page.locator(`#trapsvg circle.t-glass-${group}`)).toHaveCount(these.length);
    await expect(page.locator("#trapsvg circle")).toHaveCount(these.length);
  }
});

test("a greenhouse opens its photo from the static repo, without an item link", async ({ page }) => {
  await open(page, { lang: "en", hash: "#greenhouses" });
  const g = DATA.greenhouses[0] as Greenhouse;
  await page.locator(`#traprows tr[data-i="${AFTER}"] button`).click();
  const pop = page.locator(".popup.trappop.open");
  await expect(pop.locator("h3")).toHaveText(named(g));
  await expect(pop.locator("h3 a")).toHaveCount(0);
  await expect(pop.locator("figure.trapphoto img")).toHaveAttribute("src", `https://bonsai0t.github.io/bonzy-almanac-static/greenhouses/photos/${DATA.photos}/${g.x}_${g.y}_${g.z}.jpg`);
  await expect(pop.locator(".trapphotonote")).toHaveText(en["greenhouses.photoNote"] as string);
});


test("greenhouse data that fails to load says so", async ({ page }) => {
  await page.route("**/data/greenhouses.json", (route) => route.abort());
  await open(page, { lang: "en", hash: "#greenhouses" });
  await expect(page.locator("#traperror")).toHaveText(en["shell.error.load"] as string);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200]) {
    test(`greenhouses in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#greenhouses" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.maps"] as string);
      await expect(page.locator(".mapnote[data-layer=\"greenhouses\"] p").first()).toHaveText(s["greenhouses.intro"] as string);
      await expect(page.locator(".mapnote[data-layer=\"greenhouses\"] p").nth(1)).toHaveText(s["greenhouses.crops"] as string);
      await expect(page.locator("#traprows tr")).toHaveCount(DATA.greenhouses.length);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await page.locator("#traprows tr button").nth(3).click();
      await expect(page.locator(".popup.trappop.open")).toBeVisible();
      await page.keyboard.press("Escape");
      await expectNoOverflow(page);
      noErrors();
    });
  }
}
