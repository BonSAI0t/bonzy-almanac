// Browser tests (TESTING.md). They run against the built site in dist/, served by tools/serve.mjs.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/web",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4173/", browserName: "chromium" },
  webServer: {
    command: "npm run build && node tools/serve.mjs 4173",
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: !process.env.CI,
  },
});
