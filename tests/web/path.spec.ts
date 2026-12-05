// Craft path: parity with v1 for fixed recipes (tests/parity/paths.json, recorded from v1's data):
// every box, the recipe picked for it, its ingredients and column; "Use this" and "Don't craft it".
// Five recipes must match v1 exactly. Two differ where v2 knows a mapper output v1 dropped (TESTING.md,
// allowed differences); those are listed in MAPPER and everything else in them must still match.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

type Box = { recipe: string | null; depth: number; kids: string[]; tools: string[]; craftable: boolean };
type Snapshot = { cut: number; nodes: Record<string, Box> };
type Fixture = Snapshot & { recipe: string; use?: Snapshot & { key: string; way: string }; dontCraft?: Snapshot & { key: string } };
const V1 = JSON.parse(readFileSync("tests/parity/paths.json", "utf8")) as Fixture[];
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const names = JSON.parse(readFileSync("data/lang/en.json", "utf8")) as { rn: Record<string, string> };
/** Per recipe: boxes v2 crafts with a mapper-output recipe (v1 left them uncrafted), and boxes v2 knows are craftable. */
const MAPPER: Record<string, { crafted?: Record<string, string>; craftable?: string[] }> = {
  Forge_Nails: { craftable: ["tg:base:smithinghammer"] },
  MakeLargeBellows: { craftable: ["tg:base:leathercrudetannedmedium"] },
  Advanced_Forge: { crafted: { "tg:base:concrete": "MakeBucketOfConcrete" }, craftable: ["tg:base:leathercrudetannedmedium"] },
  CastBlacksmithAnvil: { crafted: { "it:Base.CeramicCrucible_Iron|Base.CeramicCrucibleSmall_Iron": "ExtractIronFromIronOre" } },
};
const box = (page: Page, key: string) => page.locator(`#ptree [data-pn="${key}"]`);

/** What the page shows, in the fixture's shape: boxes with their recipe and column, lines as ingredients. */
async function shown(page: Page): Promise<Record<string, Omit<Box, "craftable">>> {
  await expect(page.locator("#psvg path").first()).toBeAttached();
  return page.evaluate(() => {
    const columns = [...document.querySelectorAll("#ptree .gcol")];
    const out: Record<string, { recipe: string | null; depth: number; kids: string[]; tools: string[] }> = {};
    columns.forEach((column, i) =>
      column.querySelectorAll<HTMLElement>("[data-pn]").forEach((el) => {
        out[el.dataset.pn as string] = { recipe: el.dataset.recipe || null, depth: columns.length - 1 - i, kids: [], tools: [] };
      }),
    );
    document.querySelectorAll<SVGPathElement>("#psvg path").forEach((path) => {
      const parent = out[path.dataset.to as string];
      parent?.kids.push(path.dataset.from as string);
      if (path.classList.contains("tool")) parent?.tools.push(path.dataset.from as string);
    });
    Object.values(out).forEach((b) => (b.kids.sort(), b.tools.sort()));
    return out;
  });
}
/** The page against v1: equal, or for a recipe with newly crafted boxes, every v1 box with v1's recipe and ingredients. */
async function expectPath(page: Page, recipe: string, snapshot: Snapshot): Promise<void> {
  const got = await shown(page);
  const crafted = MAPPER[recipe]?.crafted;
  if (!crafted) return expect(got).toEqual(plain(snapshot));
  for (const [key, want] of Object.entries(snapshot.nodes)) {
    expect(got[key]?.recipe, key).toBe(crafted[key] ?? want.recipe);
    if (!(key in crafted)) expect(got[key]?.kids, key).toEqual(want.kids);
    expect(got[key]?.tools, key).toEqual(expect.arrayContaining(want.tools));
  }
  expect(Object.keys(got).length).toBeGreaterThan(Object.keys(snapshot.nodes).length);
}
const plain = (snapshot: Snapshot): Record<string, Omit<Box, "craftable">> =>
  Object.fromEntries(Object.entries(snapshot.nodes).map(([key, { recipe, depth, kids, tools }]) => [key, { recipe, depth, kids, tools }]));

for (const want of V1) {
  test(`the path of ${want.recipe} has v1's boxes, picks and lines; "Use this" and "Don't craft it" change it as in v1`, async ({ page }) => {
    await open(page, { lang: "en", hash: `#path:${want.recipe}` });
    await expect(page.locator("#ptitle")).toHaveText(`Craft path: ${names.rn[want.recipe]}`);
    await expect(page.locator('.tabs a[data-page="path"]')).toBeVisible();
    await expectPath(page, want.recipe, want);
    await expect(page.locator("#pathwarn")).toBeHidden();
    const known = MAPPER[want.recipe]?.craftable ?? [];
    for (const [key, b] of Object.entries(want.nodes)) {
      if (key !== "root" && !b.recipe && !key.startsWith("fl:") && !MAPPER[want.recipe]?.crafted?.[key]) await expect(box(page, key).locator(".tdeps").last()).toHaveText(en[b.craftable || known.includes(key) ? "path.expand" : "path.raw"] as string);
    }
    if (!want.use || !want.dontCraft) return;

    await box(page, want.use.key).click();
    const way = page.locator(`.popup .way[data-way="${want.use.way}"]`);
    await expect(way.locator(".pick")).toHaveText(en["path.use"] as string);
    await way.locator(".pick").click();
    await expectPath(page, want.recipe, want.use);
    await expect(page.locator(`.popup .way[data-way="${want.use.way}"] .pick`)).toBeDisabled();
    await expect(page.locator(`.popup .way[data-way="${want.use.way}"] .pick`)).toHaveText(en["path.inUse"] as string);
    await expect(page.locator(`.popup .r[data-recipe="${want.use.way}"]`)).toBeVisible();

    await page.locator('.popup .pick[data-pick="-"]').click();
    await expectPath(page, want.recipe, want.dontCraft);
    await page.keyboard.press("Escape");
    await expect(page.locator(".popup.open")).toHaveCount(0);
  });
}

test("hovering a box lights what goes into it and what it goes into; tools are dashed", async ({ page }) => {
  await open(page, { lang: "en", hash: "#path:Advanced_Forge" });
  const want = V1.find((f) => f.recipe === "Advanced_Forge") as Fixture;
  const [key, made] = Object.entries(want.nodes).find(([k, b]) => k !== "root" && b.kids.length > 0) as [string, Box];
  await page.evaluate(() => document.fonts.ready); // boxes move when the fonts arrive, which ends a hover
  await box(page, key).hover();
  await expect(box(page, key)).toHaveClass(/\bsel\b/);
  for (const kid of made.kids) await expect(box(page, kid)).toHaveClass(/\banc\b/);
  await expect(box(page, "root")).toHaveClass(/\bdes\b/);
  await expect(page.locator("#psvg path.hot").first()).toBeAttached();
  const tools = Object.values(want.nodes).reduce((sum, b) => sum + b.tools.length, 0);
  expect(await page.locator("#psvg path.tool").count()).toBeGreaterThanOrEqual(tools);
  expect(await page.locator("#psvg path:not(.tool)").count()).toBeGreaterThan(0);
  await page.mouse.move(0, 0);
  await expect(page.locator("#ptree .tn.sel")).toHaveCount(0);
});

test("the details box shows the recipe and the ways to make each option, and its links work", async ({ page }) => {
  await open(page, { lang: "en", hash: "#path:Forge_Nails" });
  await box(page, "root").click();
  await expect(page.locator('.popup .r[data-recipe="Forge_Nails"]')).toBeVisible();
  await expect(page.locator(".popup .ways")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await box(page, "tg:base:charcoal").click();
  await expect(page.locator(".popup .ways")).toHaveText(en["path.waysToMake"] as string);
  await expect(page.locator(".popup .prow b a").first()).toHaveAttribute("href", /^#item:/);
  await page.locator('.popup .way a.pathbtn').first().click();
  await expect(page).toHaveURL(/#path:(?!Forge_Nails)/);
  await expect(page.locator(".popup.open")).toHaveCount(0);
  await expect(page.locator("#ptitle")).not.toHaveText(`Craft path: ${names.rn["Forge_Nails"]}`);
  await page.locator("#pathback").click();
  await expect(page).toHaveURL(/#items$/);
});

test("the craft path button on a recipe opens its path; an unknown recipe says so", async ({ page }) => {
  await open(page, { lang: "en", hash: "#recipe:MakeSnareTrap" });
  await page.locator('.r[data-recipe="MakeSnareTrap"] .pathbtn').click();
  await expect(page).toHaveURL(/#path:MakeSnareTrap$/);
  await expect(page.locator("#ptree .tn.root .tt")).toContainText(names.rn["MakeSnareTrap"] as string);
  await page.goto("./#path:NoSuchRecipe");
  await expect(page.locator("#ptree .note")).toHaveText(en["path.notFound"] as string);
});

test("choices are kept while browsing and cleared by the logo link", async ({ page }) => {
  const want = V1[1] as Fixture;
  await open(page, { lang: "en", hash: `#path:${want.recipe}` });
  await box(page, want.use!.key).click();
  await page.locator(`.popup .way[data-way="${want.use!.way}"] .pick`).click();
  await page.keyboard.press("Escape");
  await page.locator('.tabs a[data-page="credits"]').click();
  await page.locator('.tabs a[data-page="path"]').click();
  expect(await shown(page)).toEqual(plain(want.use as Snapshot));
  await page.locator(".home").click();
  await page.goto(`./#path:${want.recipe}`);
  expect(await shown(page)).toEqual(plain(want));
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`path in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#path:Advanced_Forge" });
      const s = strings(code);
      await expect(page.locator("#ptitle")).toContainText(s["recipe.pathButton"] as string);
      await expect(page.locator("#pathback")).toHaveText(s["nav.items"] as string);
      await expect(page.locator("#ptree .tn").first()).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expectNoOverflow(page);
      await page.locator("#ptree .tn.root").click();
      await expect(page.locator(".popup.open .r")).toBeVisible();
      await expectNoOverflow(page);
      noErrors();
    });
  }
}
