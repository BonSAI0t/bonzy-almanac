// The Maps page's layers: traps, leather rugs, greenhouses, generators and propane on one map, turned on and off, kept in the address,
// and the old addresses of the three first maps. Each layer's own data, filters and photos are tested in
// traps.spec.ts, leather.spec.ts, greenhouses.spec.ts and power.spec.ts.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

const count = (file: string, list: string): number => (JSON.parse(readFileSync(`data/${file}.json`, "utf8")) as Record<string, unknown[]>)[list]!.length;
const POWER = (JSON.parse(readFileSync("data/power.json", "utf8")) as { things: { kind: string }[] }).things;
const N = {
  traps: count("traps", "traps"),
  leather: count("leather", "rugs"),
  greenhouses: count("greenhouses", "greenhouses"),
  generators: POWER.filter((t) => t.kind === "generator").length,
  propane: POWER.filter((t) => t.kind !== "generator").length,
};
const ALL = Object.values(N).reduce((a, b) => a + b, 0);
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const pressed = (page: import("@playwright/test").Page) => page.locator('#maplayers [aria-pressed="true"]');

test("the Maps tab opens every layer, each in one color, with no filters and the notes closed", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps" });
  await expect(page.locator("#page h1")).toHaveText(en["nav.maps"] as string);
  await expect(page.locator('.tabs a[aria-current="page"]')).toHaveText(en["nav.maps"] as string);
  await expect(page).toHaveTitle(`${en["nav.maps"]} · The Bonzy Almanac`);
  const ZOMBIES = (JSON.parse(readFileSync("data/zombies.json", "utf8")) as { worlds: Record<string, { cells: unknown[] }> }).worlds;
  await expect(page.locator("#maplayers [data-layer]")).toHaveText([
    ...Object.entries(N).map(([layer, n]) => `${en[`maps.layer.${layer}`]} ${n}`),
    `${en["maps.layer.zombies"]} ${ZOMBIES["tgsrr"]?.cells.length}`,
    `${en["maps.layer.zombiesDefault"]} ${ZOMBIES["default"]?.cells.length}`,
  ]);
  // The zombie layers start off.
  await expect(pressed(page)).toHaveCount(5);
  await expect(page.locator("#traprows tr")).toHaveCount(ALL);
  await expect(page.locator("#trapcount")).toHaveText(`${ALL} on the map`);
  await expect(page.locator(".traplist th").first()).toHaveText(en["maps.name"] as string);
  await expect(page.locator("#trapq")).toHaveAttribute("placeholder", en["maps.search"] as string);
  await expect(page.locator("#traptypes")).toBeHidden();
  for (const [layer, n] of Object.entries(N)) await expect(page.locator(`#trapsvg circle.t-layer-${layer}`)).toHaveCount(n);
  await expect(page.locator(".mapnote")).toHaveCount(5);
  await expect(page.locator(".mapnote[open]")).toHaveCount(0);
  await expect(page).toHaveURL(/#maps$/);
});

test("layers turn on and off, kept in the address; one on alone brings its filters, words and notes", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps" });
  for (const layer of ["generators", "propane"]) await page.locator(`#maplayers [data-layer="${layer}"]`).click();
  await page.locator('#maplayers [data-layer="traps"]').click();
  await expect(page).toHaveURL(/#maps:leather\+greenhouses$/);
  await expect(page.locator("#traprows tr")).toHaveCount(N.leather + N.greenhouses);
  await expect(page.locator('#trapsvg circle[data-layer="traps"]')).toHaveCount(0);
  await page.locator('#maplayers [data-layer="leather"]').click();
  await expect(page).toHaveURL(/#maps:greenhouses$/);
  await expect(page.locator("#traprows tr")).toHaveCount(N.greenhouses);
  await expect(page.locator("#traptypes")).toBeVisible();
  await expect(page.locator("#trapcount")).toHaveText(`${N.greenhouses} greenhouses`);
  await expect(page.locator(".mapnote[open]")).toHaveCount(1);
  await expect(page.locator("#trapsvg circle.t-layer-greenhouses")).toHaveCount(0);
  // The last layer on stays on.
  await page.locator('#maplayers [data-layer="greenhouses"]').click();
  await expect(pressed(page)).toHaveCount(1);
  await expect(page.locator("#traprows tr")).toHaveCount(N.greenhouses);
  await page.locator("#trapin").click();
  await expect(page).toHaveURL(/#maps:greenhouses:\d+,\d+,\d+$/);
  const url = page.url();
  await page.locator('#maplayers [data-layer="traps"]').click();
  await expect(page).toHaveURL(/#maps:traps\+greenhouses:\d+,\d+,\d+$/);
  await expect(page.locator("#traptypes")).toBeHidden();
  await page.goto(url);
  await expect(pressed(page)).toHaveText([`${en["maps.layer.greenhouses"]} ${N.greenhouses}`]);
});

test("turning a layer off keeps only the chosen things still shown", async ({ page }) => {
  await open(page, { lang: "en", hash: "#maps" });
  await page.locator('#traprows tr[data-layer="traps"] button').first().click();
  await expect(page.locator(".popup.trappop.open")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#traprows tr.sel")).toHaveCount(1);
  await page.locator('#maplayers [data-layer="traps"]').click();
  await expect(page.locator("#traprows tr.sel")).toHaveCount(0);
  await expect(page.locator("#trapsel")).toHaveText("");
});

test("the old map addresses open the map with that layer and keep their view", async ({ page }) => {
  await open(page, { lang: "en", hash: "#leather" });
  await expect(page).toHaveURL(/#maps:leather$/);
  await expect(pressed(page)).toHaveCount(1);
  await expect(page.locator("#traprows tr")).toHaveCount(N.leather);
  await page.goto("./#greenhouses:9000,7000,800");
  await expect(page).toHaveURL(/#maps:greenhouses:9000,7000,800$/);
  await expect(page.locator("#trapsvg")).toHaveAttribute("viewBox", /^9000 7000 800 /);
  await page.goto("./#traps");
  await expect(page).toHaveURL(/#maps:traps$/);
  await expect(page.locator("#traprows tr")).toHaveCount(N.traps);
});

test("a layer whose data fails to load is turned off and said so; the others still show", async ({ page }) => {
  await page.route("**/data/leather.json", (route) => route.abort());
  await open(page, { lang: "en", hash: "#maps" });
  await expect(page.locator("#traperror")).toHaveText(en["shell.error.load"] as string);
  await expect(page.locator('#maplayers [data-layer="leather"]')).toBeDisabled();
  await expect(page.locator("#traprows tr")).toHaveCount(ALL - N.leather);
});

test("every layer failing says only that", async ({ page }) => {
  await page.route(/\/data\/(traps|leather|greenhouses|power|zombies)\.json/, (route) => route.abort());
  await open(page, { lang: "en", hash: "#maps" });
  await expect(page.locator("#traperror")).toHaveText(en["shell.error.load"] as string);
  await expect(page.locator("#maplayers")).toHaveCount(0);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200]) {
    test(`the Maps page with every layer in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#maps" });
      const s = strings(code);
      await expect(page.locator("#mapintro")).toHaveText(s["maps.intro"] as string);
      await expect(page.locator("#trapsvg")).toHaveAttribute("aria-label", s["maps.mapHelp"] as string);
      await expect(page.locator("#traprows tr")).toHaveCount(ALL);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await page.locator(".mapnote summary").last().click();
      await expectNoOverflow(page);
      noErrors();
    });
  }
}

test("the list beside the map can be hidden, the map taking the full width, and brought back; kept across layers", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await open(page, { lang: "en", hash: "#maps" });
  const btn = page.locator("#traplistbtn");
  await expect(btn).toHaveText(en["maps.hideList"] as string);
  const before = (await page.locator("#trapsvg").boundingBox())!.width;
  await btn.click();
  await expect(page.locator("#traplist")).toBeHidden();
  await expect(btn).toHaveText(en["maps.showList"] as string);
  await expect(btn).toHaveAttribute("aria-expanded", "false");
  await expect.poll(async () => (await page.locator("#trapsvg").boundingBox())!.width).toBeGreaterThan(before * 1.3);
  await page.locator('#maplayers [data-layer="traps"]').click();
  await expect(page.locator("#traplist")).toBeHidden();
  await btn.click();
  await expect(page.locator("#traplist")).toBeVisible();
  await expect(btn).toHaveAttribute("aria-expanded", "true");
});
