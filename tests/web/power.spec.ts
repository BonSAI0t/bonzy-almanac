// The generators and propane layers of the Maps page: every object of data/power.json is a dot and a row; the
// generator and propane filters, barbecue names, photos and languages. The map mechanics are the trap map's
// (traps.spec.ts); the layers themselves are in maps.spec.ts.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

type Thing = { x: number; y: number; z: number; kind: string; item: string | null; tank: boolean | null; photo: boolean };
const DATA = JSON.parse(readFileSync("data/power.json", "utf8")) as { photos: string | null; things: Thing[] };
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const names = (JSON.parse(readFileSync("data/lang/en.json", "utf8")) as { it: Record<string, string> }).it;
const GENERATORS = DATA.things.filter((t) => t.kind === "generator");
const PROPANE = DATA.things.filter((t) => t.kind !== "generator");
const name = (t: Thing): string => (t.kind === "propane_bbq" ? (en[t.tank ? "propane.bbqTank" : "propane.bbqEmpty"] as string) : (names[t.item as string] as string));

test("the committed data: 74 generators of four kinds, 100 tanks, 576 barbecues (511 with a tank), all but one photographed", () => {
  expect(GENERATORS).toHaveLength(74);
  expect(new Set(GENERATORS.map((t) => t.item))).toEqual(new Set(["Base.Generator", "Base.Generator_Blue", "Base.Generator_Yellow", "Base.Generator_Old"]));
  expect(PROPANE.filter((t) => t.kind === "propane_tank")).toHaveLength(100);
  expect(PROPANE.filter((t) => t.kind === "propane_bbq")).toHaveLength(576);
  expect(PROPANE.filter((t) => t.tank)).toHaveLength(511);
  expect(DATA.things.filter((t) => !t.photo).map((t) => `${t.x}_${t.y}_${t.z}`)).toEqual(["2267_14197_0"]);
});

test("generators: a dot and a row each, named by item and linked to it, filtered by kind", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps:generators" });
  await expect(page.locator("#traprows tr")).toHaveCount(GENERATORS.length);
  await expect(page.locator("#trapcount")).toHaveText(`${GENERATORS.length} generators`);
  const rows = await page.locator("#traprows tr").evaluateAll((trs) => trs.map((tr) => [tr.querySelector("button")?.textContent?.trim(), tr.querySelectorAll("td")[2]?.textContent?.trim()]));
  expect([...rows].sort()).toEqual(GENERATORS.map((t) => [name(t), `${t.x}, ${t.y}`]).sort());
  await expect(page.locator("#traptypes [data-type]")).toHaveCount(5);
  const old = GENERATORS.filter((t) => t.item === "Base.Generator_Old");
  await page.locator('#traptypes [data-type="Base.Generator_Old"]').click();
  await expect(page.locator("#trapsvg circle.t-gen-old")).toHaveCount(old.length);
  await page.locator("#traprows tr button").first().click();
  await expect(page.locator(".popup.trappop.open h3 a")).toHaveAttribute("href", "#item:Base.Generator_Old");
  await expect(page.locator(".mapnote[data-layer=\"generators\"] p")).toHaveText([en["generators.intro"], en["generators.leftOut"]] as string[]);
});

test("propane: tanks link to their item, barbecues are named by their tank, filtered three ways", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps:propane" });
  await expect(page.locator("#traprows tr")).toHaveCount(PROPANE.length);
  await expect(page.locator("#traptypes [data-type]")).toHaveText([
    `${en["propane.all"]} ${PROPANE.length}`,
    `${en["propane.bbqTank"]} ${PROPANE.filter((t) => t.tank).length}`,
    `${en["propane.bbqEmpty"]} ${PROPANE.filter((t) => t.tank === false).length}`,
    `${en["propane.tank"]} ${PROPANE.filter((t) => t.kind === "propane_tank").length}`,
  ]);
  await page.locator('#traptypes [data-type="bbq-empty"]').click();
  await expect(page.locator("#trapsvg circle.t-propane-bbq-empty")).toHaveCount(65);
  await page.locator("#traprows tr button").first().click();
  const pop = page.locator(".popup.trappop.open");
  await expect(pop.locator("h3")).toHaveText(en["propane.bbqEmpty"] as string);
  await expect(pop.locator("h3 a")).toHaveCount(0);
  await expect(pop.locator(".trapphotonote")).toHaveText(en["maps.photoNote"] as string);
  await page.keyboard.press("Escape");
  await page.locator('#traptypes [data-type="tank"]').click();
  await page.locator("#traprows tr button").first().click();
  await expect(pop.locator("h3 a")).toHaveAttribute("href", "#item:Base.PropaneTank");
});

test("an object opens its photo from the static repo; the burned-down barbecue has none", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps:propane" });
  await page.locator("#trapq").fill("2267, 14197");
  await page.locator("#traprows tr button").first().click();
  await expect(page.locator(".popup.trappop.open h3")).toBeVisible();
  await expect(page.locator(".popup.trappop.open figure")).toHaveCount(0);
  await page.keyboard.press("Escape");
  const t = PROPANE.find((p) => p.photo) as Thing;
  await page.locator("#trapq").fill(`${t.x}, ${t.y}`);
  await page.locator("#traprows tr button").first().click();
  await expect(page.locator(".popup.trappop.open figure.trapphoto img")).toHaveAttribute("src", `https://bonsai0t.github.io/bonzy-almanac-static/power/photos/${DATA.photos}/${t.x}_${t.y}_${t.z}.jpg`);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200]) {
    test(`generators and propane in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#maps:propane" });
      const s = strings(code);
      await expect(page.locator(".mapnote[data-layer=\"propane\"] p")).toHaveText(s["propane.intro"] as string);
      await expect(page.locator("#traprows tr")).toHaveCount(PROPANE.length);
      await page.locator('#maplayers [data-layer="generators"]').click();
      await expect(page.locator("#traprows tr")).toHaveCount(DATA.things.length);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await page.locator("#traprows tr button").nth(3).click();
      await expect(page.locator(".popup.trappop.open")).toBeVisible();
      await page.keyboard.press("Escape");
      await expectNoOverflow(page);
      noErrors();
    });
  }
}
