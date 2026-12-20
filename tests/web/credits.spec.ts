// Credits page: parity with v1 (TESTING.md: entries and links), translations, live indicators, no overflow.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNoOverflow, open, watchErrors } from "./helpers";

type Text = Record<string, string>;
type Credit = { name: string; twitch?: string; youtube?: string; ideas: { text: Text; link?: { href: string; label: string }; after?: Text }[] };
const CREDITS = (JSON.parse(readFileSync("content/credits.json", "utf8")) as { credits: Credit[] }).credits;
const strings = (code: string): Record<string, string> => JSON.parse(readFileSync(`i18n/${code}.json`, "utf8"));

test("shows v1's entries, links and ideas", async ({ page }) => {
  await open(page, { lang: "en", hash: "#credits" });
  const cards = page.locator(".credit");
  await expect(cards).toHaveCount(CREDITS.length);

  const retanaru = cards.nth(0);
  await expect(retanaru.locator("h2")).toHaveText("Retanaru");
  await expect(retanaru.locator(".who a")).toHaveText(["twitch.tv/retanaru", "youtube.com/@Retanaru"]);
  await expect(retanaru.locator(".who a").nth(0)).toHaveAttribute("href", "https://www.twitch.tv/retanaru");
  await expect(retanaru.locator(".who a").nth(1)).toHaveAttribute("href", "https://www.youtube.com/@Retanaru");
  await expect(retanaru.locator("li")).toHaveText([
    "General feedback on the site",
    "Clicking the book logo takes you back to the start",
    "Build a character laid out like the in-game screen (points always visible, positive and negative traits split)",
    "The Metalworking path, from his Build 42.8.1 Metalworking Tech Tree and video From Stone To Steel In B42.8.1, plus corrections",
  ]);
  await expect(retanaru.locator("li a")).toHaveAttribute("href", "https://www.youtube.com/watch?v=MElOC7Krygc");

  const sabertoothy = cards.nth(1);
  await expect(sabertoothy.locator("h2")).toHaveText("sabertoothy");
  await expect(sabertoothy.locator(".who a")).toHaveText(["twitch.tv/sabertoothy"]);
  await expect(sabertoothy.locator("li")).toHaveText(["Search tags so Google can find the Almanac"]);

  await expect(page.locator("#page .note a")).toHaveAttribute("href", "https://www.twitch.tv/sogoodbonzy");
  await expect(page.locator("#page .note")).toContainText("Thanks to everyone");
});

test("every external link opens in a new tab without an opener", async ({ page }) => {
  await open(page, { lang: "en", hash: "#credits" });
  for (const link of await page.locator("#page a").all()) {
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");
  }
});

test("live indicators follow Twitch, per channel", async ({ page }) => {
  await open(page, { lang: "en", hash: "#credits", live: ["retanaru"] });
  const en = strings("en");
  await expect(page.locator('[data-live="retanaru"]')).toHaveText(en["credits.liveNow"] as string);
  await expect(page.locator('[data-live="retanaru"]')).toHaveClass(/\bon\b/);
  await expect(page.locator('[data-live="sabertoothy"]')).toHaveText(en["twitch.offline"] as string);
  await expect(page.locator(".twitch .live-lbl")).toBeHidden();
});

for (const code of ["en", "de", "jp", "th", "ru", "ar"]) {
  for (const width of [420, 1200, 1650]) {
    test(`credits in ${code} at ${width}px: translated, no overflow, no errors`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const noErrors = watchErrors(page);
      await open(page, { lang: code, hash: "#credits" });
      const s = strings(code);
      await expect(page.locator("#page h1")).toHaveText(s["nav.credits"] as string);
      const first = CREDITS[0] as Credit;
      await expect(page.locator(".credit").first().locator("li").first()).toHaveText(first.ideas[0]?.text[code] as string);
      const linked = first.ideas[3];
      await expect(page.locator(".credit").first().locator("li").nth(3)).toHaveText(
        `${(linked?.text[code] as string).trimEnd()} ${linked?.link?.label}${linked?.after?.[code]}`,
      );
      await expect(page.locator('[data-live="retanaru"]')).toHaveText(s["twitch.offline"] as string);
      await expect(page.locator("html")).not.toHaveAttribute("data-i18n-missing", /.*/);
      await expectNoOverflow(page);
      noErrors();
    });
  }
}

test("leaving the page and coming back shows it again", async ({ page }) => {
  await open(page, { lang: "en", hash: "#credits" });
  await page.locator('.tabs a[data-page="build"]').click();
  await expect(page.locator(".credit")).toHaveCount(0);
  await page.locator('.tabs a[data-page="credits"]').click();
  await expect(page.locator(".credit")).toHaveCount(CREDITS.length);
});

test("a Reddit credit links the profile and the suggestion", async ({ page }) => {
  await open(page, { lang: "en", hash: "#credits" });
  const card = page.locator(".credit").nth(2);
  await expect(card.locator("h2")).toHaveText("Regnum_Caelorum");
  await expect(card.locator(".who a")).toHaveAttribute("href", "https://www.reddit.com/user/Regnum_Caelorum/");
  await expect(card.locator("li a")).toHaveAttribute("href", "https://www.reddit.com/r/projectzomboid/s/dtyZovdEnB");
});
