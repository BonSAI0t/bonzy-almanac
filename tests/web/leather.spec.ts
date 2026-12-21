// Leather map: every rug of data/leather.json is a dot at its middle and a row; animal filters, photos, the
// Maps tab it shares with the trap map, and languages. The map mechanics are the trap map's (traps.spec.ts).
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

type Rug = { x: number; y: number; z: number; item: string; tiles: number; photo: boolean };
const DATA = JSON.parse(readFileSync("data/leather.json", "utf8")) as { photos: string | null; left_out: { basement: number; decoration: number }; rugs: Rug[] };
// The rugs follow the traps on the Maps page, so a rug's row is numbered after them.
const AFTER = (JSON.parse(readFileSync("data/traps.json", "utf8")) as { traps: unknown[] }).traps.length;
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const names = (code: string): Record<string, string> => (JSON.parse(readFileSync(`data/lang/${code}.json`, "utf8")) as { it: Record<string, string> }).it;
const ANIMALS: Record<string, string[]> = { deer: ["Deer", "Fawn"], cow: ["Cow", "Calf"], sheep: ["Sheep", "Lamb"], pig: ["Pig"], rabbit: ["Rabbit"] };
const animal = (item: string): string => Object.keys(ANIMALS).find((a) => ANIMALS[a]!.some((p) => item.startsWith(`Base.${p}`))) ?? "other";
const mid = (rug: Rug): [number, number] => [rug.x + Math.sqrt(rug.tiles) / 2, rug.y + Math.sqrt(rug.tiles) / 2];

test("the committed rugs: 133 whole rugs, each of 1, 4 or 9 squares, every one with a known animal", () => {
  expect(DATA.rugs).toHaveLength(133);
  expect(DATA.left_out).toEqual({ basement: 3, decoration: 96 });
  expect(DATA.rugs.every((rug) => [1, 4, 9].includes(rug.tiles) && animal(rug.item) !== "other")).toBe(true);
  expect(DATA.rugs.filter((rug) => !rug.photo).map((rug) => `${rug.x}_${rug.y}_${rug.z}`)).toEqual(["1986_8598_1"]);
});

test("every rug is a dot at its middle and a row with its square and floor", async ({ page }) => {
  await open(page, { lang: "en", hash: "#leather" });
  await expect(page.locator("#page h1")).toHaveText(en["nav.maps"] as string);
  await expect(page.locator("#traprows tr")).toHaveCount(DATA.rugs.length);
  await expect(page.locator("#trapcount")).toHaveText(`${DATA.rugs.length} rugs`);
  const rows = await page.locator("#traprows tr").evaluateAll((trs) => trs.map((tr) => [tr.querySelector("button")?.textContent?.trim(), tr.querySelectorAll("td")[2]?.textContent?.trim()]));
  expect([...rows].sort()).toEqual(DATA.rugs.map((rug) => [names("en")[rug.item], `${rug.x}, ${rug.y}`]).sort());
  const dots = await page.locator("#trapsvg circle").evaluateAll((cs) => cs.map((c) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))]));
  const byXY = (a: number[], b: number[]) => (a[0] as number) - (b[0] as number) || (a[1] as number) - (b[1] as number);
  expect([...dots].sort(byXY)).toEqual(DATA.rugs.map(mid).sort(byXY));
  await expect(page.locator(".mapnote[data-layer=\"leather\"] p").last()).toHaveText(en["leather.leftOut"] as string);
});

test("the filters are by animal, young ones with their adults, in the dot's color", async ({ page }) => {
  await open(page, { lang: "en", hash: "#leather" });
  const chips = page.locator("#traptypes [data-type]");
  await expect(chips).toHaveCount(1 + new Set(DATA.rugs.map((rug) => animal(rug.item))).size);
  const deer = DATA.rugs.filter((rug) => animal(rug.item) === "deer");
  expect(deer.some((rug) => rug.item.startsWith("Base.Fawn"))).toBe(true);
  const chip = page.locator('#traptypes [data-type="deer"]');
  await expect(chip).toHaveText(`${en["leather.deer"]} ${deer.length}`);
  await expect(chip.locator(".sw")).toHaveClass(/t-deer/);
  await chip.click();
  await expect(page.locator("#traprows tr")).toHaveCount(deer.length);
  await expect(page.locator("#trapsvg circle")).toHaveCount(deer.length);
  await expect(page.locator("#trapsvg circle.t-deer")).toHaveCount(deer.length);
});

test("a rug opens its photo from the static repo; the rug without one has none", async ({ page }) => {
  await open(page, { lang: "en", hash: "#leather" });
  const i = DATA.rugs.findIndex((rug) => rug.photo);
  const rug = DATA.rugs[i] as Rug;
  await page.locator(`#traprows tr[data-i="${AFTER + i}"] button`).click();
  const pop = page.locator(".popup.trappop.open");
  await expect(pop.locator("h3")).toHaveText(names("en")[rug.item] as string);
  await expect(pop.locator("figure.trapphoto img")).toHaveAttribute("src", `https://bonsai0t.github.io/bonzy-almanac-static/leather/photos/${DATA.photos}/${rug.x}_${rug.y}_${rug.z}.jpg`);
  await expect(pop.locator(".trapphotonote")).toHaveText(en["leather.photoNote"] as string);
  await page.keyboard.press("Escape");
  const j = DATA.rugs.findIndex((r) => !r.photo);
  await page.locator(`#traprows tr[data-i="${AFTER + j}"] button`).click();
  await expect(page.locator(".popup.trappop.open h3")).toBeVisible();
  await expect(page.locator(".popup.trappop.open figure")).toHaveCount(0);
});


test("leather data that fails to load says so", async ({ page }) => {
  await page.route("**/data/leather.json", (route) => route.abort());
  await open(page, { lang: "en", hash: "#leather" });
  await expect(page.locator("#traperror")).toHaveText(en["shell.error.load"] as string);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200]) {
    test(`leather in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#leather" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.maps"] as string);
      await expect(page.locator(".mapnote[data-layer=\"leather\"] p").first()).toHaveText(s["leather.intro"] as string);
      await expect(page.locator('.tabs a[aria-current="page"]')).toHaveText(s["nav.maps"] as string);
      await expect(page.locator("#traprows tr")).toHaveCount(DATA.rugs.length);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await page.locator("#traprows tr button").nth(3).click();
      await expect(page.locator(".popup.trappop.open")).toBeVisible();
      await page.keyboard.press("Escape");
      await expectNoOverflow(page);
      noErrors();
    });
  }
}
