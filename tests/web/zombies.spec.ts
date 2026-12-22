// The zombie population layers of the Maps page: every cell above 0 of data/zombies.json is a shaded square and a
// row, in both worlds; the bands, a cell chosen on the map, the address and languages. The map mechanics are the
// trap map's (traps.spec.ts); the layers themselves are in maps.spec.ts.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

type Cell = { x: number; y: number; n: number };
type World = { read: number; total: number; cells: Cell[] };
const DATA = JSON.parse(readFileSync("data/zombies.json", "utf8")) as { cell: number; worlds: { tgsrr: World; default: World } };
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const T = DATA.worlds.tgsrr.cells;
const D = DATA.worlds.default.cells;
const top = (cells: Cell[]): Cell => cells.reduce((a, b) => (b.n > a.n ? b : a));

test("the committed data: the lab's reads of all 4,065 cells in both worlds", () => {
  expect(DATA.cell).toBe(256);
  expect([DATA.worlds.tgsrr.read, DATA.worlds.default.read]).toEqual([4065, 4065]);
  expect([T.length, D.length]).toEqual([870, 859]);
  expect([DATA.worlds.tgsrr.total, DATA.worlds.default.total]).toEqual([2479456, 53878]);
  expect(top(T)).toEqual({ x: 3, y: 50, n: 19840 });
  expect(top(D)).toEqual({ x: 48, y: 16, n: 518 });
});

test("TGSRR: a shaded cell and a row each, the most populous first, in four bands", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps:zombies" });
  await expect(page.locator("#trapsvg rect.cell")).toHaveCount(T.length);
  await expect(page.locator("#trapsvg circle")).toHaveCount(0);
  await expect(page.locator("#traprows tr")).toHaveCount(T.length);
  await expect(page.locator("#trapcount")).toHaveText(`${T.length} cells`);
  await expect(page.locator("#traprows tr").first().locator("button")).toHaveText("19,840 zombies, cell 3, 50");
  await expect(page.locator("#traprows tr").first().locator("td").nth(2)).toHaveText(`${3 * 256}, ${50 * 256}`);
  await expect(page.locator("#traptypes [data-type]")).toHaveText([
    `${en["zombies.all"]} ${T.length}`,
    `Under 1,000 ${T.filter((c) => c.n < 1000).length}`,
    `1,000 to 4,999 ${T.filter((c) => c.n >= 1000 && c.n < 5000).length}`,
    `5,000 to 9,999 ${T.filter((c) => c.n >= 5000 && c.n < 10000).length}`,
    `10,000 or more ${T.filter((c) => c.n >= 10000).length}`,
  ]);
  await page.locator('#traptypes [data-type="4"]').click();
  await expect(page.locator("#trapsvg rect.cell.t-zom-4")).toHaveCount(T.filter((c) => c.n >= 10000).length);
  await expect(page.locator(".mapnote[data-layer=\"zombies\"] p")).toHaveText([en["zombies.intro"], en["zombies.leftOut"]] as string[]);
});

test("default: its own cells and bands, and one zombie is one", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps:zombies-default" });
  await expect(page.locator("#traprows tr")).toHaveCount(D.length);
  await expect(page.locator("#traprows tr").first().locator("button")).toHaveText("518 zombies, cell 48, 16");
  await expect(page.locator("#traptypes [data-type]")).toHaveText([`${en["zombies.all"]} ${D.length}`, /^Under 50 /, /^50 to 149 /, /^150 to 299 /, /^300 or more /]);
  const one = D.find((c) => c.n === 1) as Cell;
  await page.locator("#trapq").fill(`cell ${one.x}, ${one.y}`);
  await expect(page.locator("#traprows tr button").first()).toHaveText(`1 zombie, cell ${one.x}, ${one.y}`);
});

test("a press inside a cell chooses it; a dot near the press wins over the cell", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1600 });
  await open(page, { lang: "en", hash: "#maps:zombies" });
  await page.locator("#trapsvg").scrollIntoViewIfNeeded();
  const c = top(T);
  const rect = page.locator(`#trapsvg rect.cell[x="${c.x * 256}"][y="${c.y * 256}"]`);
  await rect.waitFor();
  const box = (await rect.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const pop = page.locator(".popup.trappop.open");
  await expect(pop.locator("h3")).toHaveText("19,840 zombies, cell 3, 50");
  await expect(pop.locator(".trapwhere")).not.toContainText(en["traps.floor"] as string);
  await expect(pop.locator("figure")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.locator('#maplayers [data-layer="traps"]').click();
  await expect(page).toHaveURL(/#maps:traps\+zombies$/);
  const dot = (await page.locator("#trapsvg circle.dot").first().boundingBox())!;
  await page.mouse.click(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await expect(page.locator(".popup.trappop.open h3 a")).toHaveAttribute("href", /^#item:/);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200]) {
    test(`zombie layers in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#maps:zombies" });
      const s = strings(code);
      await expect(page.locator(".mapnote[data-layer=\"zombies\"] p")).toHaveText([s["zombies.intro"], s["zombies.leftOut"]] as string[]);
      await page.locator('#maplayers [data-layer="zombies-default"]').click();
      await expect(page.locator("#traprows tr")).toHaveCount(T.length + D.length);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await page.locator("#traprows tr button").first().click();
      await expect(page.locator(".popup.trappop.open")).toBeVisible();
      await page.keyboard.press("Escape");
      await expectNoOverflow(page);
      noErrors();
    });
  }
}
