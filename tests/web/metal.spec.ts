// Metalworking path: parity with v1's tree (tests/parity/metal.json, recorded from v1's page code and data),
// lines, highlighting, the details box, the filter and languages.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PARSED_DAY, expectNoOverflow, open, watchErrors } from "./helpers";

type Step = {
  id: string; gate: number; title: string; needs: string[]; unlocks: string[]; before: string[]; after: string[]; skills: string[];
  mustLearn: boolean; lootable: boolean; changed: boolean; note: string | null; loot: string | null; chg: string | null; recipes: string[];
};
const V1 = JSON.parse(readFileSync("tests/parity/metal.json", "utf8")) as { gates: string[]; blockers: number; nodes: Step[] };
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const en = strings("en");
const content = JSON.parse(readFileSync("content/metal.json", "utf8")) as { gates: { title: Record<string, string> }[]; nodes: { id: string; title: Record<string, string> }[] };
const node = (page: Page, id: string) => page.locator(`#tree [data-node="${id}"]`);
const withClass = (page: Page, cls: string): Promise<string[]> =>
  page.locator(`#tree .tn.${cls}`).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.node ?? "").sort());
const step = (id: string): Step => V1.nodes.find((n) => n.id === id) as Step;
// Redrawn after the 42.23.0 check (TESTING.md, Rob's call on Dec 18, 2026): knapping, carving and the wooden
// tongs need no Maintenance; the stone maul (in Level Masonry) and assembling the smithing hammer need Maintenance 1.
// The page must show these needs; unlocks and highlight sets follow from them as the page computes them.
const REDRAWN: Record<string, string[]> = { knap: [], carve: [], tongs0: [], masonry: ["maint"], shammer: ["punch", "maint"] };
for (const [id, needs] of Object.entries(REDRAWN)) step(id).needs = needs;
{
  const unlocks = new Map(V1.nodes.map((n) => [n.id, [] as string[]]));
  V1.nodes.forEach((n) => n.needs.forEach((need) => unlocks.get(need)?.push(n.id)));
  const closure = (id: string, next: (x: string) => string[]): string[] => {
    const seen = new Set<string>();
    const walk = (x: string): void => next(x).forEach((y) => (seen.has(y) ? null : (seen.add(y), walk(y))));
    walk(id);
    return [...seen].sort();
  };
  for (const n of V1.nodes) {
    n.unlocks = unlocks.get(n.id) ?? [];
    n.before = closure(n.id, (x) => step(x).needs);
    n.after = closure(n.id, (x) => unlocks.get(x) ?? []);
  }
}
const LINES = V1.nodes.reduce((sum, n) => sum + n.needs.length, 0);

test("the tree has v1's gates and steps, each with v1's needs, skills and badges", async ({ page }) => {
  await open(page, { lang: "en", hash: "#metal" });
  await expect(page.locator("#tree .ghead > div > b")).toHaveText(V1.gates);
  await expect(page.locator("#tree .tn")).toHaveCount(V1.nodes.length);
  for (const want of V1.nodes) {
    const box = node(page, want.id);
    await expect(box.locator(".tt")).toHaveText(want.title);
    await expect(box).toHaveAttribute("data-needs", want.needs.join(" "));
    expect(await box.evaluate((el) => el.closest<HTMLElement>(".gcol")?.dataset.gate)).toBe(String(want.gate));
    if (want.skills.length) await expect(box.locator(".tm .sk")).toHaveText(want.skills);
    else if (want.recipes.length) await expect(box.locator(".tm .sk")).toHaveText(en["metal.noSkill"] as string);
    await expect(box.locator(".pill", { hasText: en["metal.badge.mustLearn"] as string })).toHaveCount(want.mustLearn ? 1 : 0);
    await expect(box.locator(".pill.ok")).toHaveCount(want.lootable ? 1 : 0);
    await expect(box.locator(".pill.no")).toHaveCount(want.changed ? 1 : 0);
    if (want.needs.length) await expect(box.locator(".tdeps")).toHaveText(`needs ${want.needs.map((id) => step(id).title).join(", ")}`);
  }
  await page.locator(".blk summary").click();
  await expect(page.locator("#blockers li")).toHaveCount(V1.blockers);
  await expect(page.locator("#mtintro a")).toHaveCount(3);
  await expect(page.locator("#mtintro")).toContainText(PARSED_DAY);
});

test("a line is drawn for every need, and none on a phone", async ({ page }) => {
  await open(page, { lang: "en", hash: "#metal" });
  await expect(page.locator("#treesvg path")).toHaveCount(LINES);
  const drawn = await page.locator("#treesvg path").evaluateAll((paths) => paths.map((p) => `${(p as SVGElement).dataset.from}>${(p as SVGElement).dataset.to}`).sort());
  expect(drawn).toEqual(V1.nodes.flatMap((n) => n.needs.map((need) => `${need}>${n.id}`)).sort());
  // Each line starts and ends on its boxes.
  const off = await page.evaluate(() => {
    const tree = document.querySelector("#tree") as HTMLElement;
    const base = tree.getBoundingClientRect();
    return [...document.querySelectorAll<SVGPathElement>("#treesvg path")].filter((path) => {
      const to = tree.querySelector(`[data-node="${path.dataset.to}"]`)?.getBoundingClientRect();
      const end = path.getPointAtLength(path.getTotalLength());
      return !to || Math.abs(end.x - (to.left - base.left)) > 3 || end.y < to.top - base.top || end.y > to.bottom - base.top;
    }).length;
  });
  expect(off).toBe(0);
  await page.setViewportSize({ width: 420, height: 900 });
  await expect(page.locator("#treesvg path")).toHaveCount(0);
  await expectNoOverflow(page);
});

// Notes rewritten after the 42.23.0 check (TESTING.md): the page shows the corrected text, not v1's.
const CONTENT = JSON.parse(readFileSync("content/metal.json", "utf8")) as { nodes: { id: string; note: Record<string, string> }[] };
const CORRECTED = new Set(["maint", "tongs0", "sfurnace"]);
const noteOf = (id: string, v1: string): string => (CORRECTED.has(id) ? (CONTENT.nodes.find((n) => n.id === id)?.note["en"] ?? v1) : v1);

for (const id of ["nails", "castanvil", "aforge", "maint", "bs1"]) {
  test(`hovering and opening "${id}" lights v1's steps and shows v1's details`, async ({ page }) => {
    const want = step(id);
    await open(page, { lang: "en", hash: "#metal" });
    await node(page, id).hover();
    expect(await withClass(page, "sel")).toEqual([id]);
    expect(await withClass(page, "anc")).toEqual(want.before);
    expect(await withClass(page, "des")).toEqual(want.after);
    expect((await withClass(page, "fade")).length).toBe(V1.nodes.length - 1 - want.before.length - want.after.length);
    const hot = await page.locator("#treesvg path.hot").count();
    expect(hot).toBeGreaterThan(0);
    await expect(page.locator("#treesvg path.cold")).toHaveCount(LINES - hot);

    await node(page, id).click();
    const box = page.locator(".popup.open");
    await expect(box).toHaveAttribute("role", "dialog");
    await expect(box.locator("h3").first()).toHaveText(want.title);
    for (const text of [want.note && noteOf(id, want.note), want.loot, want.chg]) if (text) await expect(box).toContainText(text);
    await expect(box.locator(".needs a")).toHaveText(want.needs.map((n) => step(n).title));
    await expect(box.locator(".unlocks a")).toHaveText(want.unlocks.map((n) => step(n).title));
    expect(await box.locator(".r").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.recipe))).toEqual(want.recipes);
    await expect(page.locator(".popup .xclose")).toBeFocused();
    expect(await withClass(page, "anc")).toEqual(want.before);

    await page.keyboard.press("Escape");
    await expect(page.locator(".popup.open")).toHaveCount(0);
    await expect(node(page, id)).toBeFocused();
  });
}

test("the details box follows its links, shows the station, and closes on the button or a click outside", async ({ page }) => {
  await open(page, { lang: "en", hash: "#metal" });
  await node(page, "nails").click();
  await expect(page.locator('.popup .r[data-recipe="Forge_Nails"] .station')).toHaveText("at Primitive or better Forge");
  await page.locator('.popup .needs a[data-go="heading"]').click();
  await expect(page.locator(".popup h3").first()).toHaveText(step("heading").title);
  expect(await withClass(page, "sel")).toEqual(["heading"]);
  await page.locator(".popup .xclose").click();
  await expect(page.locator(".popup.open")).toHaveCount(0);
  expect(await withClass(page, "sel")).toEqual([]);
  await node(page, "wire").click();
  await page.locator(".popback").click({ position: { x: 5, y: 5 } });
  await expect(page.locator(".popup.open")).toHaveCount(0);
  await node(page, "wire").click();
  await page.locator(".popup .r a.cfind").first().click();
  await expect(page).toHaveURL(/#item:/);
  await expect(page.locator(".popup")).toHaveCount(0);
});

test("the filter dims steps that do not match, by title, note or recipe", async ({ page }) => {
  await open(page, { lang: "en", hash: "#metal" });
  await page.locator("#mq").fill("crucible");
  const lit = await page.locator("#tree .tn:not(.dim)").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.node));
  expect(lit).toContain("crucible");
  expect(lit).toContain("cement");
  expect(lit.length).toBeLessThan(V1.nodes.length);
  await expect(node(page, "crucible").locator("mark")).toHaveText("Crucible");
  await page.locator('.tabs a[data-page="credits"]').click();
  await page.locator('.tabs a[data-page="metal"]').click();
  await expect(page.locator("#mq")).toHaveValue("crucible");
  await page.locator(".home").click();
  await page.locator('.tabs a[data-page="metal"]').click();
  await expect(page.locator("#mq")).toHaveValue("");
  await expect(page.locator("#tree .tn.dim")).toHaveCount(0);
});

test("a narrow window says the tree scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await open(page, { lang: "en", hash: "#metal" });
  await expect(page.locator("#scrollhint")).toBeVisible();
  await page.locator("#treewrap").evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect(page.locator("#scrollhint")).toBeHidden();
  await expectNoOverflow(page);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`metal in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#metal" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.metal"] as string);
      await expect(page.locator("#tree .ghead > div > b").first()).toHaveText(content.gates[0]!.title[code] as string);
      await expect(node(page, "nails").locator(".tt")).toHaveText(content.nodes.find((n) => n.id === "nails")!.title[code] as string);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expectNoOverflow(page);
      await node(page, "nails").click();
      await expect(page.locator(".popup.open .needs b")).toHaveText(s["metal.needsHeading"] as string);
      await expectNoOverflow(page);
      const box = await page.locator(".popup.open").boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
      noErrors();
    });
  }
}

test("a step with builds links each to the Building page", async ({ page }) => {
  await open(page, { lang: "en", hash: "#metal" });
  await node(page, "nails").click();
  await expect(page.locator(".popup .tobuild")).toHaveCount(0);
  await page.locator(".popup .xclose").click();
  await node(page, "aforge").click();
  const links = page.locator(".popup .tobuild a");
  await expect(links).toHaveCount(2);
  await links.first().click();
  await expect(page).toHaveURL(/#building:/);
  await expect(page.locator("#detail article.r")).toBeVisible();
  await expect(page.locator(".popup")).toHaveCount(0);
});
