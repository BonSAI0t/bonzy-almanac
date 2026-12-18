// Build a character: parity with v1 for five fixed builds (tests/parity/builds.json, recorded from v1's data),
// the build line both ways, trait conflicts, result filters and languages.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { BUILD, expectNoOverflow, open, watchErrors } from "./helpers";

type Fixture = {
  build: { name: string; prof: string; traits: string[] };
  points: number;
  grantedTraits: string[];
  levels: Record<string, number>;
  line: string;
  known: string[];
  auto: string[];
  other: string[];
  seasons: number;
};
const V1 = JSON.parse(readFileSync("tests/parity/builds.json", "utf8")) as Fixture[];
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const ids = (page: Page, section: string): Promise<string[]> =>
  page.locator(`#bout .${section} .row`).evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.recipe ?? "").sort());

async function make(page: Page, build: Fixture["build"]): Promise<void> {
  await page.locator("#bname").fill(build.name);
  await page.locator("#prof").selectOption(build.prof);
  for (const trait of build.traits) await page.locator(`input[data-t="${trait}"]`).check();
}

// v1 let Inventive lower an auto-learn level of 1 to 0; parser/rules.py never goes below 1 (DATA.md, Research rule;
// unverified in game either way). Long Crude Blade needs Small Blade 1 and this build has 0.
const NOT_AUTO_AT_ZERO: Record<string, string[]> = { "ZTH Blacksmith": ["Forge_Long_Crude_Blade"] };

for (const expected of V1) {
  test(`build "${expected.line}" gives v1's points, skills, build line and recipes`, async ({ page }) => {
    await open(page, { lang: "en", hash: "#build" });
    await make(page, expected.build);
    await expect(page.locator("#pts")).toHaveText(String(expected.points));
    await expect(page.locator("#bline")).toHaveValue(expected.line);
    await expect(page.locator("#chosen .chip.job")).toHaveText(expected.grantedTraits);
    await expect(page.locator("#chosen button.chip")).toHaveCount(expected.build.traits.length);
    const levels = await page.locator("#startsk .sk").evaluateAll((chips) =>
      Object.fromEntries(chips.map((chip) => [(chip as HTMLElement).dataset.skill, Number((chip.textContent ?? "").trim().split(" ").pop())])),
    );
    expect(levels).toEqual(expected.levels);

    const known = await ids(page, "known");
    expect(known).toEqual([...expected.known].sort());
    await expect(page.locator("#bout .known h2 small")).toHaveText(`${known.length} recipes granted by your occupation and traits`);
    const auto = await ids(page, "auto");
    const notAuto = NOT_AUTO_AT_ZERO[expected.build.name] ?? [];
    expect(auto).toEqual(expected.auto.filter((id) => !known.includes(id) && !notAuto.includes(id)));
    if (expected.other.length) await expect(page.locator("#bout .other .note")).toHaveText(expected.other.join(", "));
    else await expect(page.locator("#bout .other")).toHaveCount(0);
    await expect(page.locator("#bout .seasons tbody tr")).toHaveCount(expected.seasons);
  });
}

test("a build line loads back into the same build, and odd lines are explained", async ({ page }) => {
  const want = V1[1] as Fixture;
  await open(page, { lang: "en", hash: "#build" });
  await page.locator(".imp summary > span").first().click();
  await page.locator("#bimport").fill(want.line);
  await page.locator("#bload").click();
  await expect(page.locator("#bmsg")).toHaveText("Loaded 3 traits.");
  await expect(page.locator("#bline")).toHaveValue(want.line);
  await expect(page.locator("#pts")).toHaveText(String(want.points));
  await expect(page.locator("#prof")).toHaveValue("smither");

  await page.locator("#bimport").fill("Modded:nosuchjob;brave;SuperTrait;blacksmith2;");
  await page.locator("#bload").click();
  await expect(page.locator("#bmsg")).toHaveText("Loaded 1 traits (occupation not recognized, kept current one). Skipped 3 not in the base game (mods?): nosuchjob, SuperTrait, blacksmith2.");
  await expect(page.locator("#prof")).toHaveValue("smither");
  await page.locator("#bimport").fill("no colon here");
  await page.locator("#bload").click();
  await expect(page.locator("#bmsg")).toHaveText(en["build.import.badLine"] as string);
});

test("the build survives a reload; the logo link clears it, as in v1", async ({ page }) => {
  const want = V1[3] as Fixture;
  await open(page, { lang: "en", hash: "#build" });
  await make(page, want.build);
  await page.reload();
  await expect(page.locator("#bline")).toHaveValue(want.line);
  await page.locator(".home").click();
  await page.locator('.tabs a[data-page="build"]').click();
  await expect(page.locator("#bline")).toHaveValue("Bonzy Almanac build:unemployed;");
});

test("conflicting traits are disabled and say why; chips and Clear traits remove", async ({ page }) => {
  await open(page, { lang: "en", hash: "#build" });
  await page.locator('input[data-t="brave"]').check();
  const cowardly = page.locator('input[data-t="cowardly"]');
  await expect(cowardly).toBeDisabled();
  await expect(page.locator("label.trait", { has: cowardly })).toHaveAttribute("title", /conflicts with Brave/);
  await expect(page.locator("label.trait", { has: cowardly }).locator(".tclash")).toHaveText("conflicts with Brave");
  await expect(page.locator("label.trait", { has: cowardly }).locator(".tclash")).toBeVisible();
  // conflicting traits come right after the picked ones, so they're seen without scrolling
  await page.locator('input[data-t="fastlearner"]').check();
  const pos = page.locator("#traits-pos label.trait input");
  const neg = page.locator("#traits-neg label.trait input");
  // in each list: picked, then greyed out (every one of them), then the rest
  const order = (list: typeof pos) =>
    list.evaluateAll((els) => els.map((e) => ((e as HTMLInputElement).checked ? 0 : (e as HTMLInputElement).disabled ? 1 : 2)));
  for (const list of [pos, neg]) {
    const ranks = await order(list);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  }
  expect((await order(pos)).slice(0, 2)).toEqual([0, 0]);
  const negIds = await neg.evaluateAll((els) => els.filter((e) => (e as HTMLInputElement).disabled).map((e) => (e as HTMLInputElement).dataset["t"]));
  expect(negIds).toContain("cowardly");
  expect(negIds).toContain("slowlearner");
  await page.locator('#chosen button[data-rm="fastlearner"]').click();
  await page.locator('#chosen button[data-rm="brave"]').click();
  await expect(cowardly).toBeEnabled();
  await expect(page.locator(".tclash")).toHaveCount(0);
  await page.locator('input[data-t="smoker"]').check();
  await page.locator("#reset").click();
  await expect(page.locator("#chosen")).toHaveText(en["build.traits.noneYet"] as string);
  await expect(page.locator("#pts")).toHaveText("8");
});

test("a trait that brings another (Weight Gain, \"Slow Metabolism\", gives Overweight) counts it for skills and conflicts", async ({ page }) => {
  await open(page, { lang: "en", hash: "#build" });
  const fitness = page.locator('#startsk .sk[data-skill="Fitness"]');
  await expect(fitness).toHaveText(/ 5$/);
  await page.locator('input[data-t="weightgain"]').check();
  await expect(page.locator('#chosen .chip.job[data-given="overweight"]')).toHaveAttribute("title", `From ${(JSON.parse(readFileSync("data/lang/en.json", "utf8")) as { tr: Record<string, string[]> }).tr["weightgain"]![0]}`);
  await expect(fitness).toHaveText(/ 4$/);
  // Overweight rules out Athletic and Fit, so Weight Gain does too
  for (const id of ["athletic", "fit"]) await expect(page.locator(`input[data-t="${id}"]`)).toBeDisabled();
  await expect(page.locator("label.trait", { has: page.locator('input[data-t="athletic"]') }).locator(".tclash")).toHaveText(`conflicts with ${(JSON.parse(readFileSync("data/lang/en.json", "utf8")) as { tr: Record<string, string[]> }).tr["overweight"]![0]}`);
  await page.locator('#chosen button[data-rm="weightgain"]').click();
  await page.locator('input[data-t="athletic"]').check();
  await expect(page.locator('input[data-t="weightgain"]')).toBeDisabled();
  await expect(page.locator('input[data-t="weightloss"]')).toBeEnabled();
});

test("the trait filter narrows both lists, and points below zero are marked", async ({ page }) => {
  await open(page, { lang: "en", hash: "#build" });
  await page.locator("#tq").fill("smoker");
  await expect(page.locator("#traits-neg .trait")).toHaveCount(1);
  await expect(page.locator("#traits-pos")).toHaveText(en["build.results.noneMatch"] as string);
  await page.locator("#tq").fill("");
  for (const trait of ["strong", "athletic"]) await page.locator(`input[data-t="${trait}"]`).check();
  await expect(page.locator("#pts")).toHaveClass("bad");
});

test("result filters: search, craftable now, everyone's recipes, all crops", async ({ page }) => {
  await open(page, { lang: "en", hash: "#build" });
  await make(page, (V1[1] as Fixture).build);
  const total = await page.locator("#bout .known .row").count();
  await page.locator("#bnow").check();
  const craftable = await page.locator("#bout .known .row").count();
  expect(craftable).toBeLessThan(total);
  await expect(page.locator("#bout .known .sk.unmet")).toHaveCount(0);
  await page.locator("#bnow").uncheck();
  await page.locator("#bq").fill("nails");
  await expect(page.locator("#bout .known .row mark").first()).toBeVisible();
  await page.locator("#bq").fill("");
  await page.locator("#ball").check();
  await expect(page.locator("#bout .everyone .row")).toHaveCount(300);
  await expect(page.locator("#bout .everyone + .note")).toContainText("Showing 300 of");
  await page.locator("#bcrops").check();
  await expect(page.locator("#bout .seasons tbody tr")).toHaveCount(55);
  await page.locator("#bout .known .row a.name").first().click();
  await expect(page).toHaveURL(/#(recipe|building):/);
});

test("the copy button answers, and the help opens on focus", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, { lang: "en", hash: "#build" });
  await page.locator("#bcopy").click();
  await expect(page.locator("#bcopy")).toHaveText(en["build.line.copied"] as string);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Bonzy Almanac build:unemployed;");
  await page.locator(".sidetop .info").focus();
  await expect(page.locator("#infotip")).toBeVisible();
  await expect(page.locator("#infotip")).toContainText("saved_builds.txt");
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`build in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#build" });
      await make(page, (V1[2] as Fixture).build);
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.build"] as string);
      await expect(page.locator('label[for="prof"] span')).toHaveText(s["build.occupation"] as string);
      await expect(page.locator("#bout .known h2")).toContainText(s["build.group.known"] as string, { ignoreCase: true });
      await expect(page.locator("#bout .seasons tbody tr")).toHaveCount(55);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expectNoOverflow(page);
      await page.locator(".sidetop .info").focus();
      await expectNoOverflow(page);
      noErrors();
    });
  }
}

test("traits show their own icon in both lists and in the chosen chips, and none when the icon list can't be read", async ({ page }) => {
  await open(page, { lang: "en", hash: "#build" });
  const strong = page.locator('.trait:has(input[data-t="strong"])');
  await expect(strong.locator("img.ticon")).toHaveAttribute("src", `https://bonsai0t.github.io/bonzy-almanac-static/icons/${BUILD}/trait_strong.png`);
  await expect(strong.locator("img.ticon")).toHaveAttribute("alt", "");
  await expect(page.locator('.trait:has(input[data-t="smoker"]) img.ticon')).toBeVisible();
  await strong.locator("input").check();
  await expect(page.locator('#chosen [data-rm="strong"] img.ticon')).toBeVisible();
  await page.locator("#prof").selectOption("burglar");
  await expect(page.locator("#chosen .chip.job img.ticon")).toBeVisible();

  const other = await page.context().newPage();
  await other.route("**/data/icons.json", (route) => route.abort());
  await other.goto("./#build");
  await expect(other.locator('.trait:has(input[data-t="strong"]) .tnm')).toBeVisible();
  await expect(other.locator("img.ticon")).toHaveCount(0);
});
