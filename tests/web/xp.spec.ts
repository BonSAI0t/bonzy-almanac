// Experience: the skills in their groups, each skill's ways to earn XP, recipes, books and levels; languages.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

type Localized = Record<string, string>;
const core = JSON.parse(readFileSync("data/core.json", "utf8")) as {
  skills: string[];
  recipes: Record<string, { kind: string; xp: [string, number][] }>;
  items: Record<string, { trains: { skill: string; from: number; to: number; multiplier: number } | null }>;
};
const content = JSON.parse(readFileSync("content/xp.json", "utf8")) as {
  ways: Record<string, { text: Localized; amount: Localized; source: string }[]>;
};
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const names = (code: string): { sk: Record<string, string> } => JSON.parse(readFileSync(`data/lang/${code}.json`, "utf8"));
const awarding = (skill: string) =>
  Object.entries(core.recipes).flatMap(([id, r]) => r.xp.filter(([s]) => s === skill).map(([, n]) => ({ id, n })));

test("lists every skill once, under the skills panel's six groups", async ({ page }) => {
  const noErrors = watchErrors(page);
  await open(page, { lang: "en", hash: "#xp" });
  const listed = await page.locator("[data-skill]").evaluateAll((as) => as.map((a) => (a as HTMLElement).dataset["skill"]));
  expect([...listed].sort()).toEqual([...core.skills].sort());
  const en = names("en").sk;
  await expect(page.locator(".skills .sgroup")).toHaveText(
    ["PhysicalCategory", "Combat", "Firearm", "Crafting", "Survivalist", "FarmingCategory"].map((g) => en[g] as string),
  );
  // with no skill chosen, the first one is shown
  await expect(page.locator(".xphead .id")).toHaveText("Fitness");
  noErrors();
});

test("a skill's address opens it with its ways, recipes by XP, books and levels", async ({ page }) => {
  await open(page, { lang: "en", hash: "#xp:Woodwork" });
  await expect(page.locator(".xphead h2")).toHaveText(names("en").sk["Woodwork"] as string);
  await expect(page.locator("[data-skill=Woodwork]")).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".xpways tbody tr")).toHaveCount(content.ways["Woodwork"]!.length);
  await expect(page.locator(".xpways tbody tr").first().locator("td").first()).toHaveText(content.ways["Woodwork"]![0]!.text["en"]!);
  // every awarding recipe is listed, largest first, and links to its recipe or build
  const list = awarding("Woodwork");
  expect(list.length).toBeGreaterThan(100);
  await expect(page.locator(".xprecipes tbody tr")).toHaveCount(list.length);
  await expect(page.locator(".xprecipes h3 small")).toHaveText(String(list.length));
  const amounts = (await page.locator(".xprecipes tbody tr td:nth-child(2)").allTextContents()).map(Number);
  expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
  expect(amounts[0]).toBe(Math.max(...list.map((r) => r.n)));
  const first = page.locator(".xprecipes tbody tr a").first();
  const id = decodeURIComponent((await first.getAttribute("href"))!.replace(/^#(recipe|building):/, ""));
  expect((await first.getAttribute("href"))!.startsWith(core.recipes[id]!.kind === "build" ? "#building:" : "#recipe:")).toBe(true);
  // the five books, by level, with their multipliers
  const books = Object.entries(core.items).filter(([, i]) => i.trains?.skill === "Woodwork");
  await expect(page.locator(".xpbooks li")).toHaveCount(5);
  await expect(page.locator(".xpbooks li .mult")).toHaveText(books.map(([, i]) => i.trains!).sort((a, b) => a.from - b.from).map((t) => `×${t.multiplier}`));
  await page.locator(".xpbooks li a").first().click();
  await expect(page).toHaveURL(/#item:Base\.BookCarpentry1$/);
  await page.goBack();
  // levels: the game stores each value times 1.5: 75 for level 1, 9,000 for level 10, 32,775 in all
  await expect(page.locator(".xplevels tbody tr").first().locator("td").first()).toHaveText("75");
  await expect(page.locator(".xplevels tbody tr").nth(1).locator("td").last()).toHaveText("32,775");
  await expect(page.locator(".xpmult li")).toHaveCount(9);
});

test("Fitness and Strength need far more XP; skills with no recipe or book say so", async ({ page }) => {
  await open(page, { lang: "en", hash: "#xp:Strength" });
  await expect(page.locator(".xplevels tbody tr").first().locator("td").first()).toHaveText("1,500");
  await expect(page.locator(".xplevels tbody tr").nth(1).locator("td").last()).toHaveText("487,500");
  await expect(page.locator(".xprecipes .alt")).toHaveText(strings("en")["xp.noRecipes"] as string);
  await expect(page.locator(".xpbooks")).toHaveCount(0);
  await page.locator("[data-skill=Carving]").click();
  await expect(page).toHaveURL(/#xp:Carving$/);
  await expect(page.locator(".xpways-s .alt")).toHaveText(strings("en")["xp.noWays"] as string);
  await expect(page.locator(".xprecipes tbody tr")).toHaveCount(awarding("Carving").length);
});

test("every skill opens without errors and has some way to earn XP", async ({ page }) => {
  const noErrors = watchErrors(page);
  await open(page, { lang: "en", hash: "#xp" });
  for (const skill of core.skills) {
    await page.goto(`./#xp:${skill}`);
    await expect(page.locator(".xphead .id")).toHaveText(skill);
    const ways = await page.locator(".xpways tbody tr").count();
    const recipes = await page.locator(".xprecipes tbody tr").count();
    expect(ways + recipes, skill).toBeGreaterThan(0);
  }
  await page.goto("./#xp:NoSuchSkill");
  await expect(page.locator("#detail .empty")).toBeVisible();
  noErrors();
});

test("each way names the game file and line it comes from", () => {
  for (const [skill, ways] of Object.entries(content.ways)) {
    expect(core.skills, skill).toContain(skill);
    for (const way of ways) expect(way.source, `${skill}: ${way.text["en"]}`).toMatch(/^(media\/lua|zombie)\/.+\.(lua|java):\d+$/);
  }
});

test("a recipe shows the XP it gives, linking to the skill", async ({ page }) => {
  const [id, recipe] = Object.entries(core.recipes).find(([, r]) => r.kind === "craft" && r.xp.length)!;
  await open(page, { lang: "en", hash: `#recipe:${encodeURIComponent(id)}` });
  const link = page.locator("#detail .xplink").first();
  await expect(link).toHaveAttribute("href", `#xp:${recipe.xp[0]![0]}`);
  await link.click();
  await expect(page.locator(".xphead .id")).toHaveText(recipe.xp[0]![0]);
});

test("the training plan picks a recipe for each level and counts crafts at the chosen multiplier", async ({ page }) => {
  await open(page, { lang: "en", hash: "#xp:Tailoring" });
  const rows = page.locator(".xpclimb tbody tr");
  await expect(rows).toHaveCount(10);
  const per = [75, 150, 300, 750, 1500, 3000, 4500, 6000, 7500, 9000];
  const check = async (mult: number): Promise<void> => {
    for (let i = 0; i < 10; i++) {
      const cells = rows.nth(i).locator("td");
      const amount = Number(await cells.nth(2).textContent());
      expect(Number((await cells.nth(3).textContent())!.replace(/,/g, "")), `level ${i}`).toBe(Math.ceil(per[i]! / (amount * mult)));
    }
  };
  // no starting bonus: crafting skills get a quarter of the XP
  await expect(page.locator(".planctl .mult")).toHaveText("×0.25");
  await check(0.25);
  // +3 with Crafty: 1.66 × 1.3
  await page.locator("[data-plan=bonus]").selectOption("3");
  await page.locator("[data-plan=crafty]").check();
  await check(1.66 * 1.3);
  // Crafty rules out Fast and Slow Learner: picking one clears Crafty and greys it out
  await page.locator("[data-plan=learner]").selectOption("fast");
  await expect(page.locator("[data-plan=crafty]")).not.toBeChecked();
  await expect(page.locator("[data-plan=crafty]")).toBeDisabled();
  await check(1.66 * 1.3);
  // a pick that must be learned first says so
  const marked = await rows.evaluateAll((trs) =>
    trs.filter((tr) => tr.querySelector("a")).map((tr) => [decodeURIComponent(tr.querySelector("a")!.getAttribute("href")!.replace(/^#(recipe|building):/, "")), !!tr.querySelector(".learnfirst")] as const),
  );
  for (const [id, mark] of marked) expect(mark, id).toBe((core.recipes[id] as unknown as { learn: boolean }).learn);
  // each pick needs no more than the level it is picked for, and the choice is kept for the next skill
  for (let i = 0; i < 10; i++) {
    const href = (await rows.nth(i).locator("a").getAttribute("href"))!;
    const id = decodeURIComponent(href.replace(/^#(recipe|building):/, ""));
    const need = (core.recipes[id] as unknown as { skills: [string, number][] }).skills.find(([s]) => s === "Tailoring")?.[1] ?? 0;
    expect(need).toBeLessThanOrEqual(i);
  }
  await page.locator("[data-skill=Butchering]").click();
  await expect(page.locator("[data-plan=bonus]")).toHaveValue("3");
  await expect(page.locator("[data-plan=crafty]")).toHaveCount(0);
  await expect(page.locator(".planctl .mult")).toHaveText(`×${(1.66 * 1.3).toFixed(2).replace(/0$/, "")}`);
});

test("repairs and sharpening stay out of the plan and are listed apart; per-use materials count as uses", async ({ page }) => {
  await open(page, { lang: "en", hash: "#xp:Maintenance" });
  const repairs = await page.locator(".xprepair tbody a").evaluateAll((as) => as.map((a) => decodeURIComponent(a.getAttribute("href")!.replace(/^#recipe:/, ""))));
  expect(repairs).toContain("SharpenBlade");
  expect(repairs).toContain("FixSaw");
  const picked = await page.locator(".xpclimb tbody a").evaluateAll((as) => as.map((a) => decodeURIComponent(a.getAttribute("href")!.replace(/^#(recipe|building):/, ""))));
  expect(picked).toHaveLength(10);
  for (const id of picked) expect(repairs).not.toContain(id);
  await page.goto("./#xp:Tailoring");
  await expect(page.locator(".xpclimb .uses").first()).toContainText("Thread: 1 of its uses");
  await expect(page.locator(".xprenew tbody tr").first()).toBeVisible();
  // skills without recipes have no plan
  await page.goto("./#xp:Fitness");
  await expect(page.locator(".xpplan")).toHaveCount(0);
});

test("on a phone the list steps aside for the chosen skill, and nothing overflows", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 900 });
  await open(page, { lang: "en", hash: "#xp" });
  await expect(page.locator("#detail")).toBeHidden();
  await page.locator("[data-skill=Tailoring]").click();
  await expect(page.locator(".skills")).toBeHidden();
  await expectNoOverflow(page);
  await page.locator("#detail .back").click();
  await expect(page).toHaveURL(/#xp$/);
  await expect(page.locator(".skills")).toBeVisible();
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  test(`reads in ${code}`, async ({ page }) => {
    const noErrors = watchErrors(page);
    await open(page, { lang: code, hash: "#xp:Husbandry" });
    await expect(page.locator("h1")).toHaveText(strings(code)["nav.xp"] as string);
    await expect(page.locator(".xptitle .beta b")).toHaveText(strings(code)["xp.beta"] as string);
    await expect(page.locator(".xptitle .beta small")).toHaveText([strings(code)["xp.betaNote"] as string, strings(code)["xp.slop"] as string]);
    const first = content.ways["Husbandry"]![0]!;
    await expect(page.locator(".xpways tbody tr").first().locator("td").first()).toHaveText(first.text[code] ?? first.text["en"]!);
    await expectNoOverflow(page);
    noErrors();
  });
}
