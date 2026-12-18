// Bundles web/src into dist/ and copies the static files, the data and the UI strings beside it.
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";

const out = "dist";

// The build stamp in every footer: how many commits the built repo has (rises with every push) and the commit's
// short id. The deploy checks out the whole history so the count is right; without git both are "dev".
const git = (args) => {
  try {
    return execSync(`git ${args}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "dev";
  }
};
const stamp = { n: git("rev-list --count HEAD"), id: git("rev-parse --short=7 HEAD"), full: git("rev-parse HEAD") };
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: { main: "web/src/main.ts" },
  bundle: true,
  format: "esm",
  target: "es2020",
  outdir: out,
  sourcemap: true,
  define: { __BUILD__: JSON.stringify(stamp) },
  logLevel: "info",
});
await build({
  entryPoints: { main: "web/src/styles/main.css" },
  bundle: true,
  outdir: out,
  logLevel: "info",
});

cpSync("web/index.html", `${out}/index.html`);
if (existsSync("web/public")) cpSync("web/public", out, { recursive: true });
if (existsSync("data")) cpSync("data", `${out}/data`, { recursive: true });
if (existsSync("i18n")) cpSync("i18n", `${out}/i18n`, { recursive: true });
// The bug tracker's list is read at run time (pages/bugs), and the vote Worker reads the published copy.
cpSync("content/bugs.json", `${out}/content/bugs.json`);

// SEO files and the page head, from the data (tools/seo.ts). Bundled to a temporary module so it can use the
// site's own TypeScript (names, rules, indexes) and say exactly what the site says.
const seoJs = "parser/out/seo.mjs";
await build({ entryPoints: ["tools/seo.ts"], bundle: true, format: "esm", platform: "node", outfile: seoJs, logLevel: "warning" });
const { writeSeo } = await import(`./../${seoJs}?${Date.now()}`);
writeSeo(out);
