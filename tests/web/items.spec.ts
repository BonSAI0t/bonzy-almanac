// Items and recipes: parity with v1's recipe search (tests/parity/search.json, recorded from v1's data),
// the recipe and research blocks, item pages, filters and languages.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { BUILD, expectNoOverflow, open, watchErrors } from "./helpers";

type Filters = { q?: string; skill?: string; via?: string; all?: boolean };
const V1 = JSON.parse(readFileSync("tests/parity/search.json", "utf8")) as { filters: Filters; recipes: string[] }[];
const core = JSON.parse(readFileSync("data/core.json", "utf8")) as {
  recipes: Record<string, { research: { items: string[] }; inputs: { kind: string; ids?: string[] }[]; learn: boolean; kind: string }>;
  items: Record<string, { researches: string[] }>;
};
const pack = (code: string) => JSON.parse(readFileSync(`data/lang/${code}.json`, "utf8")) as { it: Record<string, string>; rn: Record<string, string> };
const names = pack("en");
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");

// Where v2 lists more than v1, and why (TESTING.md, Allowed differences). Everything v1 lists is still listed.
const MORE: Record<string, number> = {
  '{"via":"research"}': 343, // research from mapper outputs, which v1 dropped
  '{"q":"steel bar"}': 37, // recipes whose mapper outputs are steel bars
  '{"q":"Park Ranger"}': 6, // a mapper output
};
const FEWER: Record<string, number> = {};

async function setFilters(page: Page, f: Filters): Promise<void> {
  await page.locator("#q").fill(f.q ?? "");
  await page.locator("#skill").selectOption(f.skill ?? "");
  await page.locator("#via").selectOption(f.via ?? "");
  await page.locator("#all").setChecked(!!f.all);
}
const listed = async (page: Page): Promise<string[]> =>
  ((await page.locator("#stats b").first().getAttribute("data-recipes")) ?? "").split(" ").filter(Boolean).sort();

test("the fixed searches and filters list v1's recipes", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  for (const { filters, recipes } of V1) {
    const key = JSON.stringify(filters);
    await setFilters(page, filters);
    const got = await listed(page);
    if (key in FEWER) expect(got.length, key).toBe(FEWER[key]);
    else if (key in MORE) {
      expect(got.length, key).toBe(MORE[key]);
      expect(recipes.filter((id) => !got.includes(id)), key).toEqual([]);
    } else expect(got, key).toEqual(recipes);
  }
});

test('"steel bar" puts Steel Bar first and shows Cast Steel Bar', async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await page.locator("#q").fill("steel bar");
  await expect(page.locator("#list li a").first()).toHaveAttribute("href", "#item:Base.SteelBar");
  await expect(page.locator("#list li a").first().locator("mark")).toHaveText("Steel Bar");
  await expect(page.locator("#detail .itemhead h2")).toContainText("Steel Bar");
  await expect(page.locator("#detail .madeby .r").first().locator(".name")).toContainText("Cast Steel Bar");
});

test("builds and recipes with no item output are found by name and open directly", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await page.locator("#q").fill("advanced forge");
  await expect(page.locator("#list li a")).toHaveAttribute("href", "#building:Advanced_Forge");
  await expect(page.locator('#detail .r[data-recipe="Advanced_Forge"] .olist')).toHaveText(names.rn["Advanced_Forge"] as string);
  await page.locator("#q").fill("open beverage can");
  await expect(page.locator('#detail .r[data-recipe="OpenCanOfBeverage"] .olist')).toContainText(EFFECTS.effects["OpenCanOfBeverage"]!["en"] as string);
});

// Recipes whose result the game's code decides show the hand-written label from the lab's reading of that code.
const EFFECTS = JSON.parse(readFileSync("content/effects.json", "utf8")) as { effects: Record<string, Record<string, string>> };
const RECIPES = JSON.parse(readFileSync("data/core.json", "utf8")) as { recipes: Record<string, { outputs: { kind: string }[] }> };

test("every recipe the game's code decides has a label, and nothing else does", () => {
  const decided = Object.entries(RECIPES.recipes).filter(([, r]) => r.outputs.some((o) => o.kind === "unknown")).map(([id]) => id).sort();
  expect(Object.keys(EFFECTS.effects).sort()).toEqual(decided);
});

for (const [code, id] of [["en", "FixWithDuctTape"], ["de", "OpenUnlabeledCan"], ["jp", "RefillLighter"]] as const) {
  test(`a recipe the game's code decides shows its label in ${code}`, async ({ page }) => {
    await open(page, { lang: code, hash: `#recipe:${id}` });
    const out = page.locator(`.r[data-recipe="${id}"] .olist li.effect`);
    await expect(out).toContainText(EFFECTS.effects[id]![code] as string);
    await expect(page.locator(`.r[data-recipe="${id}"] .olist`)).not.toContainText(strings(code)["recipe.makes.unknown"] as string);
  });
}

test("a recipe block shows what v1's card showed", async ({ page }) => {
  await open(page, { lang: "en", hash: "#recipe:Assemble_Articulated_Shin_Armor" });
  const block = page.locator('.r[data-recipe="Assemble_Articulated_Shin_Armor"]');
  const row = (label: string) => block.locator(`dt:text-is("${label}") + dd`);
  await expect(block.locator(".name")).toContainText("Assemble Articulated Metal Shin Armor");
  await expect(block.locator(".top .id")).toHaveText("Assemble_Articulated_Shin_Armor");
  await expect(block.locator(".top .pill").first()).toHaveText(en["recipe.kind.craft"] as string);
  await expect(row(en["recipe.row.craft"] as string).locator(".sk")).toHaveText(["Blacksmithing 8", "Tailoring 4"]);
  await expect(row(en["recipe.row.autoAll"] as string).locator(".sk")).toHaveText(["Blacksmithing 9 (8 Inventive)"]);
  // Research needs: round(8 * 2/3) = 5, Inventive 3, either craft skill.
  await expect(row(en["recipe.row.researchNeeds"] as string)).toHaveText("Blacksmithing 5 (3 Inventive) or Tailoring 5 (3 Inventive)");
  await expect(block.locator(".clist li").first().locator(".qty")).toHaveText(/^\d+x$/);
  await expect(block.locator(".clist .obt").first()).toBeVisible();
  await expect(block.locator(".rfoot .meta")).toHaveText(/\.txt$/);
  await expect(block.locator(".rfoot .verify")).toHaveText(en["verify.unchecked"] as string);
  await expect(block.locator(".pathbtn")).toHaveAttribute("href", "#path:Assemble_Articulated_Shin_Armor");
});

test("research items are grouped by name, counting only the variants that teach the recipe", async ({ page }) => {
  const id = "Assemble_Articulated_Shin_Armor";
  const items = core.recipes[id]!.research.items;
  const groups = new Map<string, number>();
  for (const item of items) groups.set(names.it[item] as string, (groups.get(names.it[item] as string) ?? 0) + 1);
  expect(groups.size).toBeLessThan(items.length);
  await open(page, { lang: "en", hash: `#recipe:${id}` });
  const dd = page.locator(`.r[data-recipe="${id}"] dt:text-is("${en["recipe.row.researchItems"]}") + dd`);
  await expect(dd.locator(".variants > a")).toHaveCount(groups.size);
  const [name, count] = [...groups].find(([, n]) => n > 1) as [string, number];
  await expect(dd.locator(".variants")).toContainText(`${name} ×${count}`);
  await expect(dd.locator(".vids li")).toHaveCount(items.length);
  await expect(dd.locator(".vids")).not.toHaveAttribute("open", /.*/);
  await dd.locator(".vids summary").click();
  await expect(dd.locator(".vids li a").first()).toBeVisible();
  expect((await dd.locator(".vids li a").allTextContents()).sort()).toEqual([...items].sort());
});

test("components show alternatives, kept tools and wear, and open on a click", async ({ page }) => {
  await open(page, { lang: "en", hash: "#recipe:Forge_Bar" });
  const block = page.locator('.r[data-recipe="Forge_Bar"]');
  await expect(block.locator(".clist")).toContainText(`${en["components.anyOf"]} Ball-peen Hammer`);
  await expect(block.locator(".clist .k").first()).toHaveText("K");
  await expect(block.locator(".clist .flags").first()).not.toBeEmpty();
  await expect(block.locator(".olist .pair").first()).toContainText("→");
  await block.locator('.clist a[href="#item:Base.IronChunk"]').click();
  await expect(page).toHaveURL(/#item:Base\.IronChunk$/);
  await expect(page.locator("#detail .itemhead .id")).toHaveText("Base.IronChunk");
  // A tag group is searched for instead.
  await page.goto("./#recipe:Forge_Bar");
  await page.locator('.r[data-recipe="Forge_Bar"] button[data-find]').first().click();
  await expect(page.locator("#q")).not.toHaveValue("");
  await expect(page).toHaveURL(/#items$/);
});

test("an item page lists what researching and reading it teaches, and where it is used", async ({ page }) => {
  await open(page, { lang: "en", hash: "#item:Base.Axe" });
  await expect(page.locator("#detail .itemhead .id")).toHaveText("Base.Axe");
  await expect(page.locator("#detail .itemhead .obt .oi")).toHaveCount(3);
  await expect(page.locator("#detail .researches .links li")).toHaveCount(core.items["Base.Axe"]!.researches.length);
  const used = Object.entries(core.recipes).filter(([, r]) => r.inputs.some((i) => i.kind === "item" && i.ids?.includes("Base.SteelBar"))).length;
  await page.goto("./#item:Base.SteelBar");
  const usedIn = page.locator("#detail .usedin");
  const total = Number(await usedIn.locator("> h3 small").getAttribute("data-count"));
  expect(total).toBeGreaterThanOrEqual(used);
  await expect(usedIn.locator("> .links li")).toHaveCount(10);
  await expect(usedIn.locator(".rest summary")).toHaveText(`Show more (${total - 10} left)`);
  await usedIn.locator(".rest summary").click();
  await expect(usedIn.locator(".links li")).toHaveCount(total);
  await page.goto("./#item:Base.HuntingMag1");
  await expect(page.locator("#detail .reads .links")).toContainText(names.rn["MakeSnareTrap"] as string);
  await expect(page.locator("#detail .madeby")).toContainText(en["path.raw"] as string);
});

test("my skill marks met levels and counts what is already auto-learned", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await page.locator("#skill").selectOption("Blacksmith");
  await page.locator("#lvl").fill("10");
  await expect(page.locator("#stats span").nth(1)).toHaveText(/^\d+ already auto-learned at Blacksmithing 10$/);
  await page.goto("./#recipe:Assemble_Articulated_Shin_Armor");
  const block = page.locator(".r.have");
  await expect(block.locator(".pill.ok", { hasText: en["recipe.status.autoHave"] as string })).toBeVisible();
  await expect(block.locator(".sk.met").first()).toContainText("Blacksmithing");
});

test("the legend, the Inventive note and the caveat are on the page", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await expect(page.locator(".legend .olegend .oi")).toHaveCount(6);
  await expect(page.locator(".legend")).toContainText(en["legend.inventive"] as string);
  await expect(page.locator(".legend .cav")).toContainText(en["legend.caveat"] as string);
  await expect(page.locator(".legend b").last()).toBeVisible();
});

test("show more lengthens the list", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await expect(page.locator("#list li")).toHaveCount(60);
  await page.locator("#more").click();
  await expect(page.locator("#list li")).toHaveCount(160);
});

test("filters survive leaving the page, and the logo link clears them", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await page.locator("#q").fill("snare");
  const found = await page.locator("#list li").count();
  expect(found).toBeGreaterThan(0);
  expect(found).toBeLessThan(60);
  await page.locator('.tabs a[data-page="credits"]').click();
  await page.locator('.tabs a[data-page="items"]').click();
  await expect(page.locator("#q")).toHaveValue("snare");
  await expect(page.locator("#list li")).toHaveCount(found);
  await page.locator(".home").click();
  await expect(page.locator("#q")).toHaveValue("");
  await expect(page.locator("#list li")).toHaveCount(60);
});

test("typing keeps the focus in the search box, and opening an item keeps the search", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await page.locator("#q").click();
  await page.keyboard.type("steel");
  await expect(page.locator("#q")).toBeFocused();
  await page.locator('#list a[href="#item:Base.SteelBar"]').click();
  await expect(page.locator("#q")).toHaveValue("steel");
  await expect(page.locator('#list a[href="#item:Base.SteelBar"]')).toHaveAttribute("aria-current", "true");
});

test("on a phone the list and the chosen item take turns", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 900 });
  await open(page, { lang: "en", hash: "#items" });
  await expect(page.locator("#list")).toBeVisible();
  await expect(page.locator("#detail")).toBeHidden();
  await page.locator("#q").fill("steel bar");
  await page.locator("#list li a").first().click();
  await expect(page.locator("#detail .itemhead")).toBeVisible();
  await expect(page.locator("#list")).toBeHidden();
  await page.locator("#detail .back").click();
  await expect(page.locator("#list")).toBeVisible();
  await expect(page.locator("#q")).toHaveValue("steel bar");
});

test("v1's #recipes address opens the page", async ({ page }) => {
  await open(page, { lang: "en", hash: "#recipes" });
  await expect(page).toHaveURL(/#items$/);
  await expect(page.locator("#list li").first()).toBeVisible();
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`an item in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#item:Base.SteelBar" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.items"] as string);
      await expect(page.locator("#detail .itemhead h2")).toContainText(pack(code).it["Base.SteelBar"] ?? (names.it["Base.SteelBar"] as string));
      await expect(page.locator("#detail .madeby > h3")).toContainText(s["items.madeBy"] as string, { ignoreCase: true });
      await expect(page.locator("#detail .usedin > h3")).toContainText(s["items.usedIn"] as string, { ignoreCase: true });
      await expect(page.locator("#detail .r .verify").first()).toHaveText(s["verify.unchecked"] as string);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expectNoOverflow(page);
      await page.goto("./#items");
      await expect(page.locator("#list li").first()).toBeVisible();
      await expectNoOverflow(page);
      noErrors();
    });
  }
}

test("every item a script defines is listed, even one no recipe uses (Furry Ears)", async ({ page }) => {
  const core = JSON.parse(readFileSync("data/core.json", "utf8")) as { items: Record<string, unknown> };
  expect(Object.keys(core.items).length).toBeGreaterThan(5000);
  await open(page, { lang: "en", hash: "#items" });
  await page.locator("#q").fill("furry ears");
  await expect(page.locator('#list a[href="#item:Base.Hat_FurryEars"]')).toBeVisible();
  await page.locator('#list a[href="#item:Base.Hat_FurryEars"]').click();
  await expect(page.locator("#detail .itemhead .id")).toHaveText("Base.Hat_FurryEars");
});

test("items show their own icon from the static repo, and none when the icon list can't be read", async ({ page }) => {
  await open(page, { lang: "en", hash: "#item:Base.Hat_FurryEars" });
  const icon = page.locator(".itemhead h2 img.iicon");
  await expect(icon).toHaveAttribute("src", `https://bonsai0t.github.io/bonzy-almanac-static/icons/${BUILD}/Item_Headband_Cat.png`);
  await expect(icon).toHaveAttribute("alt", "");
  await page.goto("./#recipe:Forge_Bar");
  await expect(page.locator("article.r img.iicon").first()).toBeVisible();

  const other = await page.context().newPage();
  await other.route("**/data/icons.json", (route) => route.abort());
  await other.goto("./#item:Base.Hat_FurryEars");
  await expect(other.locator(".itemhead h2")).toContainText("Furry Ears");
  await expect(other.locator("img.iicon")).toHaveCount(0);
});

test("links to a build open it on the Building page; its Build pill does too", async ({ page }) => {
  await open(page, { lang: "en", hash: "#item:Base.Plank" });
  const used = page.locator("#detail .usedin a");
  const hrefs = await used.evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  expect(hrefs.some((h) => h.startsWith("#building:"))).toBe(true);
  for (const h of hrefs) {
    const id = decodeURIComponent(h.slice(h.indexOf(":") + 1));
    expect(h.startsWith(core.recipes[id]?.kind === "build" ? "#building:" : "#recipe:"), h).toBe(true);
  }
  await page.goto("./#recipe:Advanced_Forge");
  await page.locator('#detail .r[data-recipe="Advanced_Forge"] a.buildlink').click();
  await expect(page).toHaveURL(/#building:Advanced_Forge$/);
  await expect(page.locator("#page h1")).toHaveText(en["nav.buildings"] as string);
  await page.goto("./#recipe:Forge_Bar");
  await expect(page.locator("#detail a.buildlink")).toHaveCount(0);
});
