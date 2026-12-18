// Building: every build recipe, its filters, the opened build, and languages.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { BUILD, expectNoOverflow, open, watchErrors } from "./helpers";

const core = JSON.parse(readFileSync("data/core.json", "utf8")) as {
  recipes: Record<string, { kind: string; cat: string; skills: [string, number][]; literature: string[] }>;
};
const builds = Object.entries(core.recipes).filter(([, r]) => r.kind === "build");
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const ids = (page: import("@playwright/test").Page) => page.locator("#list li .id").allTextContents();

test("lists every build recipe and nothing else", async ({ page }) => {
  const noErrors = watchErrors(page);
  await open(page, { lang: "en", hash: "#buildings" });
  await expect(page.locator("#stats b")).toHaveText(String(builds.length));
  expect(builds.length).toBeGreaterThan(190);
  expect((await ids(page)).sort()).toEqual(builds.map(([id]) => id).sort());
  // the two builds the game gives no category come last
  const last = (await ids(page)).slice(-2).sort();
  expect(last).toEqual(builds.filter(([, r]) => !r.cat).map(([id]) => id).sort());
  noErrors();
});

test("category, skill, unlock and search filters narrow the list", async ({ page }) => {
  await open(page, { lang: "en", hash: "#buildings" });
  await page.locator("#cat").selectOption("Masonry");
  expect((await ids(page)).sort()).toEqual(builds.filter(([, r]) => r.cat === "Masonry").map(([id]) => id).sort());
  await page.locator("#cat").selectOption("");
  await page.locator("#via").selectOption("book");
  expect((await ids(page)).sort()).toEqual(builds.filter(([, r]) => r.literature.length).map(([id]) => id).sort());
  await page.locator("#via").selectOption("");
  await page.locator("#skill").selectOption("Welding");
  expect(await page.locator("#list li").count()).toBeGreaterThan(10);
  await page.locator("#skill").selectOption("");
  await page.locator("#q").fill("advanced forge");
  expect((await ids(page))[0]).toBe("Advanced_Forge");
  await page.locator("#q").fill("zzzz");
  await expect(page.locator("#detail .empty")).toHaveText(strings("en")["buildings.empty"] as string);
  // filters survive a reload; the logo link clears them
  await page.locator("#q").fill("forge");
  await page.reload();
  await expect(page.locator("#q")).toHaveValue("forge");
  await page.locator(".home").click();
  await page.locator(".tabs a[data-page=buildings]").click();
  await expect(page.locator("#q")).toHaveValue("");
});

test("a build's address opens it, with its recipe; on a phone the list steps aside", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 900 });
  await open(page, { lang: "en", hash: "#building:Advanced_Forge" });
  await expect(page.locator("#detail article.r")).toHaveAttribute("data-recipe", "Advanced_Forge");
  await expect(page.locator("#list")).toBeHidden();
  await page.locator("#detail .back").click();
  await expect(page).toHaveURL(/#buildings$/);
  await expect(page.locator("#list")).toBeVisible();
  await page.goto("./#building:NoSuchThing");
  await expect(page.locator("#detail .empty")).toBeVisible();
});

test("a tag in a build's recipe searches Items and recipes for it", async ({ page }) => {
  await open(page, { lang: "en", hash: "#building:Advanced_Forge" });
  const tag = page.locator("#detail button[data-find]").first();
  const label = (await tag.getAttribute("data-find")) ?? "";
  await tag.click();
  await expect(page).toHaveURL(/#items$/);
  await expect(page.locator("#q")).toHaveValue(label);
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`building in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#building:Advanced_Forge" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.buildings"] as string);
      await expect(page.locator('label[for="cat"] span')).toHaveText(s["buildings.category"] as string);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expectNoOverflow(page);
      noErrors();
    });
  }
}

test("each build shows the build menu's icon in the list and before its name, and none when the icon list can't be read", async ({ page }) => {
  await open(page, { lang: "en", hash: "#building:SandbagWall" });
  const src = `https://bonsai0t.github.io/bonzy-almanac-static/icons/${BUILD}/Build_SandbagWall.png`;
  await expect(page.locator('#list a[href="#building:SandbagWall"] img.bicon')).toHaveAttribute("src", src);
  await expect(page.locator("#detail .r h3 img.bicon")).toHaveAttribute("src", src);
  await expect(page.locator("#detail .r h3 img.bicon")).toHaveAttribute("alt", "");
  await page.goto("./#recipe:Forge_Bar");
  await expect(page.locator("#detail img.bicon")).toHaveCount(0);

  const other = await page.context().newPage();
  await other.route("**/data/icons.json", (route) => route.abort());
  await other.goto("./#building:SandbagWall");
  await expect(other.locator("#detail .r h3")).toBeVisible();
  await expect(other.locator("img.bicon")).toHaveCount(0);
});
