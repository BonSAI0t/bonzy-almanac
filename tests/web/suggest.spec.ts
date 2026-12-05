// Suggestions: the form opens a prefilled GitHub issue; nothing is sent from the site itself.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const build = (JSON.parse(readFileSync("data/meta.json", "utf8")) as { game_build: string }).game_build;

/** Records the address the page asks the browser to open, instead of opening it. */
async function catchOpen(page: import("@playwright/test").Page): Promise<() => Promise<string | null>> {
  await page.addInitScript(() => {
    (window as unknown as { opened: string | null }).opened = null;
    window.open = ((url: string) => {
      (window as unknown as { opened: string }).opened = url;
      return null;
    }) as typeof window.open;
  });
  return () => page.evaluate(() => (window as unknown as { opened: string | null }).opened);
}

test("the form opens a new GitHub issue with the visitor's text filled in", async ({ page }) => {
  const noErrors = watchErrors(page);
  const opened = await catchOpen(page);
  await open(page, { lang: "en", hash: "#suggest" });
  await page.locator("#spage").selectOption("xp");
  await page.locator('input[name=skind][value=wrong]').check();
  await page.locator("#stitle").fill("Fitness level 1 is 1,500 XP");
  await page.locator("#sdetails").fill("The game shows 1500.\nSecond line & more");
  await page.locator("#ssend").click();
  const url = new URL((await opened())!);
  expect(`${url.origin}${url.pathname}`).toBe("https://github.com/BonSAI0t/bonzy-almanac/issues/new");
  expect(url.searchParams.get("title")).toBe("[Wrong] Fitness level 1 is 1,500 XP");
  const body = url.searchParams.get("body")!;
  expect(body).toContain("**Page:** xp");
  expect(body).toContain("**Kind:** Something is wrong");
  expect(body).toContain("The game shows 1500.\nSecond line & more");
  expect(body).toContain(`Game build ${build}, site language en`);
  noErrors();
});

test("a title is needed; the list of earlier suggestions is linked", async ({ page }) => {
  const opened = await catchOpen(page);
  await open(page, { lang: "en", hash: "#suggest" });
  await page.locator("#ssend").click();
  expect(await opened()).toBeNull();
  await expect(page.locator("#stitle")).toBeFocused();
  await expect(page.locator(".sactions a")).toHaveAttribute("href", "https://github.com/BonSAI0t/bonzy-almanac/issues");
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  test(`suggestions read in ${code}`, async ({ page }) => {
    const noErrors = watchErrors(page);
    for (const width of [420, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, { lang: code, hash: "#suggest" });
      await expect(page.locator("#page h1")).toHaveText(strings(code)["nav.suggest"] as string);
      await expect(page.locator("#ssend")).toHaveText(strings(code)["suggest.send"] as string);
      await expectNoOverflow(page);
    }
    noErrors();
  });
}
