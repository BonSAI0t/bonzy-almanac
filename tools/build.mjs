// Bundles web/src into dist/ and copies the static files, the data and the UI strings beside it.
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";

const out = "dist";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: { main: "web/src/main.ts" },
  bundle: true,
  format: "esm",
  target: "es2020",
  outdir: out,
  sourcemap: true,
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

// SEO files and the page head, from the data (tools/seo.ts). Bundled to a temporary module so it can use the
// site's own TypeScript (names, rules, indexes) and say exactly what the site says.
const seoJs = "parser/out/seo.mjs";
await build({ entryPoints: ["tools/seo.ts"], bundle: true, format: "esm", platform: "node", outfile: seoJs, logLevel: "warning" });
const { writeSeo } = await import(`./../${seoJs}?${Date.now()}`);
writeSeo(out);
