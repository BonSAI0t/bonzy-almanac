// Trap map: every trap of data/traps.json is a dot and a row; filter, selection, zoom and languages.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, STATIC_TILES, watchErrors } from "./helpers";

type Trap = { x: number; y: number; z: number; item: string; photo: boolean };
const DATA = JSON.parse(readFileSync("data/traps.json", "utf8")) as { photos: string | null; traps: Trap[] };
type Label = { name: string; kind: string; x: number; y: number };
const MAP = JSON.parse(readFileSync("data/map.json", "utf8")) as { game_build: string; extent: { x: number; y: number }; labels: Label[]; tiles: Record<string, [number, number][]> };
const title = (name: string): string => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()) : name);
/** The place a trap is listed near (map-layer.ts): a town within 800 squares, else any label within 800, else the closest town. */
function nearOf(trap: Trap): string {
  const d = (l: Label) => Math.hypot(l.x - trap.x, l.y - trap.y);
  const best = (ls: Label[]) => ls.reduce<Label | null>((b, l) => (!b || d(l) < d(b) ? l : b), null);
  const town = best(MAP.labels.filter((l) => l.kind === "town"));
  const other = best(MAP.labels.filter((l) => l.kind !== "town"));
  return title((town && d(town) <= 800 ? town : other && d(other) <= 800 ? other : town)!.name);
}
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const names = (code: string): Record<string, string> => (JSON.parse(readFileSync(`data/lang/${code}.json`, "utf8")) as { it: Record<string, string> }).it;
/** Picking a trap opens its popup over the page; Escape closes it and keeps the trap chosen. */
async function closePopup(page: import("@playwright/test").Page): Promise<void> {
  await expect(page.locator(".popup.trappop.open")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".popup.open")).toHaveCount(0);
}
const viewWidth = (page: import("@playwright/test").Page): Promise<number> =>
  page.locator("#trapsvg").evaluate((svg) => Number((svg.getAttribute("viewBox") ?? "").split(" ")[2]));

test("every trap is a dot at its square and a row with its square and floor", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  await expect(page.locator("#traprows tr")).toHaveCount(DATA.traps.length);
  await expect(page.locator("#trapcount")).toHaveText(`${DATA.traps.length} traps`);
  const rows = await page.locator("#traprows tr").evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim())));
  const want = DATA.traps.map((trap) => [names("en")[trap.item] as string, nearOf(trap), `${trap.x}, ${trap.y}`, String(trap.z)]);
  // Listed by place, then trap, then square.
  expect([...rows].sort()).toEqual([...want].sort());
  const places = rows.map((r) => r[1] as string);
  expect(places).toEqual([...places].sort((a, b) => a.localeCompare(b, "en-US")));
  const dots = await page.locator("#trapsvg circle").evaluateAll((cs) => cs.map((c) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))]));
  const byXY = (a: number[], b: number[]) => (a[0] as number) - (b[0] as number) || (a[1] as number) - (b[1] as number);
  expect([...dots].sort(byXY)).toEqual(DATA.traps.map((trap) => [trap.x + 0.5, trap.y + 0.5]).sort(byXY));
  // Every dot's middle is inside the picture (a dot at the world's edge may be cut in half).
  const box = (await page.locator("#trapsvg").boundingBox())!;
  for (const dot of await page.locator("#trapsvg circle").all()) {
    const b = (await dot.boundingBox())!;
    const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2];
    expect(cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height).toBe(true);
  }
  await expect(page.locator(".mapnote[data-layer=\"traps\"] p").last()).toHaveText(en["traps.leftOut"] as string);
});

test("a type button shows only that trap, and the choice and layer are kept until the logo link", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  const snares = DATA.traps.filter((trap) => trap.item === "Base.TrapSnare").length;
  await page.locator('#traptypes [data-type="Base.TrapSnare"]').click();
  await expect(page.locator('#traptypes [data-type="Base.TrapSnare"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#traprows tr")).toHaveCount(snares);
  await expect(page.locator("#trapsvg circle")).toHaveCount(snares);
  await expect(page.locator("#trapcount")).toHaveText(`${snares} traps`);
  await page.locator('.tabs a[data-page="credits"]').click();
  await page.locator('.tabs a[data-page="maps"]').click();
  await expect(page.locator("#traprows tr")).toHaveCount(snares);
  await page.locator(".home").click();
  await page.locator('.tabs a[data-page="maps"]').click();
  // The logo link starts over: every layer on, no filter.
  await expect(page).toHaveURL(/#maps$/);
  await expect(page.locator('#maplayers [aria-pressed="true"]')).toHaveCount(5);
  await expect(page.locator("#traptypes")).toBeHidden();
});

test("a row and its dot select each other; the caption links to the item", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  const trap = DATA.traps[40] as Trap;
  await page.locator('#traprows tr[data-i="40"] button').click();
  await closePopup(page);
  await expect(page.locator("#trapsvg circle.sel")).toHaveAttribute("data-i", "40");
  await expect(page.locator("#trapsel")).toContainText(`${trap.x}, ${trap.y}`);
  await expect(page.locator("#trapsel li > a")).toHaveAttribute("href", `#item:${trap.item}`);
  // A dot with no other dot over it.
  const alone = DATA.traps.findIndex((a) => DATA.traps.every((b) => a === b || Math.hypot(a.x - b.x, a.y - b.y) > 400));
  expect(alone).toBeGreaterThanOrEqual(0);
  await page.locator(`#trapsvg circle[data-i="${alone}"]`).click();
  await closePopup(page);
  await expect(page.locator(`#traprows tr[data-i="${alone}"]`)).toHaveClass(/sel/);
  await expect(page.locator("#traprows tr.sel")).toHaveCount(1);
  // a second press on the chosen row lets it go, and no popup opens
  await page.locator(`#traprows tr[data-i="${alone}"] button`).click();
  await expect(page.locator(".popup.open")).toHaveCount(0);
  await expect(page.locator("#trapsvg circle.sel")).toHaveCount(0);
  await expect(page.locator("#trapsel")).toHaveText("");
  await page.locator('#traprows tr[data-i="40"] button').click();
  await closePopup(page);
  await page.locator("#trapsel li > a").click();
  await expect(page).toHaveURL(new RegExp(`#item:${trap.item}$`));
});

test("zooming closes in on the chosen trap, dragging moves the map, and zooming out stops at the whole map", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  const whole = await viewWidth(page);
  await expect(page.locator("#trapout")).toBeDisabled();
  await page.locator('#traprows tr[data-i="40"] button').click();
  await closePopup(page);
  for (let i = 0; i < 3; i++) await page.locator("#trapin").click();
  expect(await viewWidth(page)).toBe(whole / 8);
  const trap = DATA.traps[40] as Trap;
  const [x, y, w] = await page.locator("#trapsvg").evaluate((svg) => (svg.getAttribute("viewBox") ?? "").split(" ").map(Number));
  expect(trap.x).toBeGreaterThan(x as number);
  expect(trap.x).toBeLessThan((x as number) + (w as number));
  expect(trap.y).toBeGreaterThan(y as number);
  // Picking another trap from the list moves the zoomed map to it.
  await page.locator('#traprows tr[data-i="0"] button').click();
  await closePopup(page);
  await expect(page.locator('#trapsvg circle.sel')).toBeVisible();
  const before = await page.locator("#trapsvg").getAttribute("viewBox");
  const box = (await page.locator("#trapsvg").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 80, box.y + box.height / 2 - 60, { steps: 4 });
  await page.mouse.up();
  expect(await page.locator("#trapsvg").getAttribute("viewBox")).not.toBe(before);
  await expect(page.locator("#trapsvg circle.sel")).toHaveCount(1);
  for (let i = 0; i < 5; i++) if (await page.locator("#trapout").isEnabled()) await page.locator("#trapout").click();
  expect(await viewWidth(page)).toBe(whole);
  await expectNoOverflow(page);
});

test("trap data that fails to load says so", async ({ page }) => {
  await page.route("**/data/traps.json", (route) => route.abort());
  await open(page, { lang: "en", hash: "#traps" });
  await expect(page.locator("#traperror")).toHaveText(en["shell.error.load"] as string);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`traps in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#traps" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.maps"] as string);
      await expect(page.locator(".mapnote[data-layer=\"traps\"] p").first()).toHaveText(s["traps.intro"] as string);
      await expect(page.locator("#traprows tr")).toHaveCount(DATA.traps.length);
      await expect(page.locator("#traprows tr").first().locator("button")).toHaveText((names(code)[DATA.traps[0]!.item] ?? names("en")[DATA.traps[0]!.item]) as string);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await page.locator('#traprows tr[data-i="3"] button').click();
      await closePopup(page);
      await page.locator("#trapin").click();
      await expectNoOverflow(page);
      noErrors();
    });
  }
}

test("each trap type has its own color, in the buttons, the list and the dots", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  const fill = (sel: string) => page.locator(sel).first().evaluate((el) => (el instanceof SVGElement ? getComputedStyle(el).fill : getComputedStyle(el).backgroundColor));
  // Dots are redrawn as the map settles; read them once they are there.
  await expect.poll(() => fill("#trapsvg circle.t-cage")).toMatch(/^rgb/);
  const cage = await fill("#trapsvg circle.t-cage");
  const crate = await fill("#trapsvg circle.t-crate");
  expect(cage).not.toBe(crate);
  expect(await fill('#traptypes [data-type="Base.TrapCage"] .sw')).toBe(cage);
  const i = DATA.traps.findIndex((trap) => trap.item === "Base.TrapCage");
  expect(await fill(`#traprows tr[data-i="${i}"] .sw`)).toBe(cage);
});

test("the wheel zooms where the pointer is, the keys move and zoom, and 0 shows the whole map", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  const whole = await viewWidth(page);
  const box = (await page.locator("#trapsvg").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.3);
  const under = await page.locator("#trapxy").textContent();
  await page.mouse.wheel(0, -400);
  expect(await viewWidth(page)).toBeLessThan(whole);
  // The square under the pointer stays under it (to within a square or two).
  await page.mouse.move(box.x + box.width * 0.75 + 1, box.y + box.height * 0.3);
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.3);
  const [ux, uy] = (under ?? "").match(/-?\d+/g)!.map(Number);
  const [nx, ny] = ((await page.locator("#trapxy").textContent()) ?? "").match(/-?\d+/g)!.map(Number);
  expect(Math.abs((nx as number) - (ux as number))).toBeLessThan(25);
  expect(Math.abs((ny as number) - (uy as number))).toBeLessThan(25);
  await page.locator("#trapsvg").focus();
  const before = await page.locator("#trapsvg").getAttribute("viewBox");
  await page.keyboard.press("ArrowRight");
  expect(await page.locator("#trapsvg").getAttribute("viewBox")).not.toBe(before);
  const w = await viewWidth(page);
  await page.keyboard.press("+");
  expect(await viewWidth(page)).toBe(w / 2);
  await page.keyboard.press("0");
  expect(await viewWidth(page)).toBe(whole);
  await expect(page.locator("#trapfit")).toBeDisabled();
});

test("the view is kept in the address, so a link opens the same place, also after a language switch", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  await page.locator('#traprows tr[data-i="40"] button').click();
  await closePopup(page);
  await page.locator("#trapin").click();
  await page.locator("#trapin").click();
  await expect(page).toHaveURL(/#maps:traps:\d+,\d+,\d+$/);
  const url = page.url();
  const viewBox = await page.locator("#trapsvg").getAttribute("viewBox");
  const other = await page.context().newPage();
  await open(other, { lang: "en", hash: url.slice(url.indexOf("#")) });
  await expect(other.locator("#trapsvg circle").first()).toBeAttached();
  const [a, b] = [viewBox!.split(" ").map(Number), (await other.locator("#trapsvg").getAttribute("viewBox"))!.split(" ").map(Number)];
  a.forEach((v, i) => expect(Math.abs(v - (b[i] as number))).toBeLessThan(1));
  await other.close();
  await page.locator(".langbtn").click();
  await page.locator('.langlist [data-lang="de"]').click();
  await expect(page.locator("#page h1")).toHaveText(strings("de")["nav.maps"] as string);
  expect(Math.abs((await viewWidth(page)) - a[2]!)).toBeLessThan(1);
  await page.locator("#trapfit").click();
  await expect(page).toHaveURL(/#maps:traps$/);
});

test("a press on traps drawn over each other lists them all", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  // Two traps on neighbouring squares are one dot at the whole-map zoom.
  const i = DATA.traps.findIndex((a, n) => DATA.traps.some((b, m) => m !== n && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1));
  await page.locator(`#trapsvg circle[data-i="${i}"]`).click({ force: true });
  await expect(page.locator("#trapsel b")).toHaveText(/^\d+ traps here$/);
  expect(await page.locator("#trapsel li").count()).toBeGreaterThan(1);
  expect(await page.locator("#traprows tr.sel").count()).toBe(await page.locator("#trapsel li").count());
  await page.locator("#trapsvg").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("#trapsel li")).toHaveCount(0);
});

test("the search box filters by trap name or square, together with the type buttons", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  const t = DATA.traps[10] as Trap;
  await page.locator("#trapq").fill(`${t.x}, ${t.y}`);
  await expect(page.locator("#traprows tr")).toHaveCount(DATA.traps.filter((x) => x.x === t.x && x.y === t.y).length);
  await page.locator("#trapq").fill("snare");
  const snares = DATA.traps.filter((x) => x.item === "Base.TrapSnare").length;
  await expect(page.locator("#traprows tr")).toHaveCount(snares);
  await expect(page.locator("#trapsvg circle")).toHaveCount(snares);
  await page.locator('#traptypes [data-type="Base.TrapCage"]').click();
  await expect(page.locator("#traprows tr")).toHaveCount(0);
  await page.locator('#traptypes [data-type=""]').click();
  await page.locator("#trapq").fill("");
  await expect(page.locator("#traprows tr")).toHaveCount(DATA.traps.length);
});

test("the game's map lies under the dots: coarse tiles always, finer ones when zoomed in, from the static repo", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().includes("bonzy-almanac-static")) asked.push(request.url()); });
  await open(page, { lang: "en", hash: "#traps" });
  await expect(page.locator("#trapsvg")).toHaveClass(/hasmap/);
  // The coarse tiles that cover the hand-made map (the pyramid reaches past it).
  const span = 256 * 16;
  const coarse = MAP.tiles["4"]!.filter(([x, y]) => x * span < MAP.extent.x && y * span < MAP.extent.y);
  await expect.poll(() => page.locator('#maptiles image[data-level="4"]').count()).toBe(coarse.length);
  const base = `https://bonsai0t.github.io/bonzy-almanac-static/map/tiles/${MAP.game_build}/`;
  const [tx, ty] = MAP.tiles["4"]![0]!;
  await expect.poll(() => asked).toContain(`${base}4/tile${tx}x${ty}.png`);
  // Zoomed in on a trap, a finer level is used, and only tiles that exist are asked for.
  await page.goto("./#traps:11300,6700,600");
  await expect.poll(() => page.locator('#maptiles image:not([data-level="4"])').count()).toBeGreaterThan(0);
  const have = new Set(Object.entries(MAP.tiles).flatMap(([l, cells]) => cells.map(([x, y]) => `${base}${l}/tile${x}x${y}.png`)));
  expect(asked.filter((url) => !have.has(url))).toEqual([]);
  // The Indie Stone's credit (D7), word for word from section 2.2 of their terms, with both links.
  await expect(page.locator("#mapcredit")).toHaveText(
    "Thanks to The Indie Stone for creating Project Zomboid (https://projectzomboid.com/), which made this possible. This is an unofficial fan production for non-commercial purposes made under the Indie Stone Terms",
  );
  await expect(page.locator("#mapcredit a").first()).toHaveAttribute("href", "https://projectzomboid.com/");
  await expect(page.locator("#mapcredit a").nth(1)).toHaveAttribute("href", "https://projectzomboid.com/blog/support/terms-conditions/");
  await expect(page.locator("#mapcredit a").nth(1)).toHaveText("Indie Stone Terms");
});

test("town names show from afar, other places only closer in", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  const visible = () => page.locator('#maplabels text[visibility="visible"]').allTextContents();
  await expect.poll(visible).toContain("MULDRAUGH");
  expect(await visible()).not.toContain("Kentucky State Prison");
  const prison = MAP.labels.find((l) => l.name === "Kentucky State Prison")!;
  await page.goto(`./#traps:${prison.x - 400},${prison.y - 400},800`);
  await expect.poll(visible).toContain("Kentucky State Prison");
  // Readable: about 11 to 13 pixels tall whatever the zoom.
  const size = await page.locator('#maplabels text[visibility="visible"]').first().evaluate((t) => t.getBoundingClientRect().height);
  expect(size).toBeGreaterThan(8);
  expect(size).toBeLessThan(24);
});

test("a dot opens a popup over the page with the trap's photo, linked to the full size; the × closes it", async ({ page }) => {
  expect(DATA.photos).not.toBeNull();
  await open(page, { lang: "en", hash: "#traps" });
  const i = DATA.traps.findIndex((a) => a.photo && DATA.traps.every((b) => a === b || Math.hypot(a.x - b.x, a.y - b.y) > 400));
  const trap = DATA.traps[i] as Trap;
  await page.locator(`#trapsvg circle[data-i="${i}"]`).click();
  const pop = page.locator(".popup.trappop.open");
  await expect(pop).toBeVisible();
  await expect(pop).toHaveAttribute("role", "dialog");
  await expect(pop.locator("h3")).toHaveText(names("en")[trap.item] as string);
  await expect(pop.locator("h3 a")).toHaveAttribute("href", `#item:${trap.item}`);
  await expect(pop.locator(".trapwhere")).toContainText(`${trap.x}, ${trap.y}`);
  await expect(pop.locator("[data-pick]")).toHaveCount(0);
  const src = `https://bonsai0t.github.io/bonzy-almanac-static/traps/photos/${DATA.photos}/${trap.x}_${trap.y}_${trap.z}.jpg`;
  await expect(pop.locator("figure.trapphoto img")).toHaveAttribute("src", src);
  await expect(pop.locator("figure.trapphoto img")).toHaveAttribute("alt", (en["traps.photoAlt"] as string).replace("{x}", names("en")[trap.item] as string));
  await expect(pop.locator("figure a")).toHaveAttribute("href", src);
  await expect(pop.locator(".trapphotonote")).toHaveText(en["traps.photoNote"] as string);
  // the photo fits on screen with the popup's text, at a laptop size and on a phone
  for (const [width, height] of [[1200, 800], [420, 900]] as const) {
    await page.setViewportSize({ width, height });
    // The popup slides 2% into place as it opens; measure once it has settled.
    await expect(async () => {
      const box = (await pop.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }).toPass({ timeout: 3000 });
  }
  await pop.locator(".xclose").click();
  await expect(page.locator(".popup.open")).toHaveCount(0);
  await expect(page.locator(`#traprows tr[data-i="${i}"]`)).toHaveClass(/sel/);
  // a press outside the popup closes it too
  await page.locator(`#traprows tr[data-i="${i}"] button`).click();
  await page.locator(`#traprows tr[data-i="${i}"] button`).click();
  await expect(pop).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.locator(".popup.open")).toHaveCount(0);
});

test("traps on the same spot: the popup lists them and shows one photo at a time", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  // Doe Valley Forest has three traps on neighboring squares
  const ids = DATA.traps.map((trap, i) => [trap, i] as const).filter(([trap]) => trap.x === 3510 && trap.y >= 7088 && trap.y <= 7090).map(([, i]) => i);
  expect(ids.length).toBe(3);
  await page.locator(`#trapsvg circle[data-i="${ids[0]}"]`).click({ force: true });
  const pop = page.locator(".popup.trappop.open");
  await expect(pop.locator("[data-pick]")).toHaveCount(3);
  await expect(pop.locator("figure img")).toHaveCount(1);
  const second = await pop.locator("[data-pick]").nth(1).getAttribute("data-pick");
  const trap = DATA.traps[Number(second)] as Trap;
  await pop.locator("[data-pick]").nth(1).click();
  await expect(pop.locator("[data-pick]").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(pop.locator("figure img")).toHaveAttribute("src", new RegExp(`/${trap.x}_${trap.y}_${trap.z}\\.jpg$`));
  await expect(page.locator("#traprows tr.sel")).toHaveCount(3);
});

test("a photo that does not load is left out of the popup", async ({ page }) => {
  await open(page, { lang: "en", hash: "#traps" });
  // after open(): its own answer for every static-repo address would win otherwise
  await page.route("**/traps/photos/**", (route) => route.abort());
  const i = DATA.traps.findIndex((trap) => trap.photo);
  await page.locator(`#traprows tr[data-i="${i}"] button`).click();
  await expect(page.locator(".popup.trappop.open h3")).toBeVisible();
  await expect(page.locator(".popup.trappop figure")).toHaveCount(0);
});

test("with no map images the traps still show on the grid", async ({ page }) => {
  await page.route(STATIC_TILES, (route) => route.abort());
  await open(page, { lang: "en", hash: "#traps" });
  await expect(page.locator("#trapsvg circle")).toHaveCount(DATA.traps.length);
  await expect(page.locator("#traprows tr")).toHaveCount(DATA.traps.length);
  await expect(page.locator("#trapsvg .grid").first()).toBeAttached();
});

test("with no map data the traps show on the grid alone, without places", async ({ page }) => {
  const noErrors = watchErrors(page);
  await page.route("**/data/map.json", (route) => route.abort());
  page.on("console", () => undefined);
  await open(page, { lang: "en", hash: "#traps" });
  await expect(page.locator("#trapsvg circle")).toHaveCount(DATA.traps.length);
  await expect(page.locator("#trapsvg")).not.toHaveClass(/hasmap/);
  await expect(page.locator("#maptiles image")).toHaveCount(0);
  await expect(page.locator("#mapcredit")).toHaveCount(0);
  await expect(page.locator("#traplist th, .traplist th")).toHaveText([en["traps.trap"], en["traps.square"], en["traps.floor"]] as string[]);
  void noErrors;
});
