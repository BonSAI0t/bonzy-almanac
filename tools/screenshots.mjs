// Screenshots of the built site for review (CONVENTIONS.md, Process). Writes screenshots/<name>.png.
// Usage: node tools/screenshots.mjs [hash ...]      e.g. node tools/screenshots.mjs "#items" "#build"
// Needs dist/ (npm run build). Twitch calls are stubbed.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const hashes = process.argv.slice(2).length ? process.argv.slice(2) : ["#items"];
const SHOTS = [
  { lang: "en", width: 420, theme: "light" },
  { lang: "en", width: 1200, theme: "light" },
  { lang: "en", width: 1200, theme: "dark" },
  { lang: "fr", width: 420, theme: "dark" },
  { lang: "fr", width: 1200, theme: "light" },
  { lang: "th", width: 420, theme: "light" },
  { lang: "ru", width: 1200, theme: "light" },
];
const port = 4174;
const server = spawn(process.execPath, ["tools/serve.mjs", String(port)], { stdio: "ignore" });
mkdirSync("screenshots", { recursive: true });
const browser = await chromium.launch();
try {
  for (const hash of hashes) {
    for (const shot of SHOTS) {
      const context = await browser.newContext({ viewport: { width: shot.width, height: 800 }, colorScheme: shot.theme });
      const page = await context.newPage();
      await page.route("https://gql.twitch.tv/**", (route) =>
        route.fulfill({ json: { data: Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`u${i}`, { stream: null }])) } }),
      );
      await page.route("https://decapi.me/**", (route) => route.fulfill({ body: "offline" }));
      await page.addInitScript((code) => localStorage.setItem("bz_lang", JSON.stringify(code)), shot.lang);
      for (let attempt = 0; ; attempt++) {
        try {
          await page.goto(`http://127.0.0.1:${port}/${hash}`);
          break;
        } catch (error) {
          if (attempt > 20) throw error;
          await new Promise((r) => setTimeout(r, 150));
        }
      }
      await page.locator('.tabs a[aria-current="page"]').waitFor();
      await page.evaluate(() => document.fonts.ready);
      const name = `${hash.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home"}-${shot.lang}-${shot.width}-${shot.theme}`;
      await page.screenshot({ path: `screenshots/${name}.png`, fullPage: true });
      await context.close();
      console.log(`screenshots/${name}.png`);
    }
  }
} finally {
  await browser.close();
  server.kill();
}
