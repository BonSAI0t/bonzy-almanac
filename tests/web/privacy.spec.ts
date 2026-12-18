// Privacy: reached from every footer and from /privacy/ (the lab's YouTube app links there); not a tab.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));
const DOC = JSON.parse(readFileSync("content/privacy.json", "utf8")) as { sections: { title: Record<string, string>; links: string[] }[] };

test("the footer links the privacy page, which lists every service the site uses, and it is not a tab", async ({ page }) => {
  const noErrors = watchErrors(page);
  await open(page, { lang: "en", hash: "#items" });
  await expect(page.locator('.tabs a[data-page="privacy"]')).toBeHidden();
  await page.locator(".foot .privacylink a").click();
  await expect(page).toHaveURL(/#privacy$/);
  await expect(page.locator("#page h1")).toHaveText("Privacy");
  await expect(page.locator(".privacy h2")).toHaveText(DOC.sections.map((s) => s.title.en!));
  await expect(page.locator(".privacy")).toContainText("Last updated");
  for (const href of DOC.sections.flatMap((s) => s.links)) await expect(page.locator(`.privlinks a[href="${href}"]`)).toHaveCount(1);
  noErrors();
});

test("/privacy/ forwards to the privacy page", async ({ page }) => {
  await open(page, { lang: "en", hash: "#items" });
  await page.goto("./privacy/");
  await expect(page).toHaveURL(/\/#privacy$/);
  await expect(page.locator("#page h1")).toHaveText("Privacy");
});

for (const code of ["de", "jp", "ar", "th"]) {
  test(`privacy reads in ${code}`, async ({ page }) => {
    const noErrors = watchErrors(page);
    for (const width of [420, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      // The privacy tab is hidden, so open() waits on a visible page first.
      await open(page, { lang: code, hash: "#items" });
      await page.evaluate(() => (window.location.hash = "#privacy"));
      await expect(page.locator("#page h1")).toHaveText(strings(code)["nav.privacy"]!);
      await expect(page.locator(".privacy h2").first()).toHaveText(DOC.sections[0]!.title[code]!);
      await expectNoOverflow(page);
    }
    noErrors();
  });
}
