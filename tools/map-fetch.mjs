// Copies the game's map tiles and the map data (labels, tile index) from the lab dashboard's trap map
// (DATA.md, Map export). Tiles go into a checkout of the static repo (D16), never into this repo; the map
// data goes to a JSON file that `parser/traps.py --map` reads.
// Usage: node tools/map-fetch.mjs <dashboard base, e.g. http://127.0.0.1:8765> <static repo dir> <game build> <map json out>
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [base, staticDir, build, mapOut] = process.argv.slice(2);
if (!base || !staticDir || !build || !mapOut) {
  console.error("usage: node tools/map-fetch.mjs <dashboard base> <static repo dir> <game build> <map json out>");
  process.exit(2);
}
const CONCURRENCY = 8;

const response = await fetch(`${base}/api/trapmap`, { cache: "no-store" });
if (!response.ok) throw new Error(`${base}/api/trapmap: HTTP ${response.status}`);
const map = await response.json();
mkdirSync(dirname(mapOut), { recursive: true });
writeFileSync(mapOut, JSON.stringify({ labels: map.labels, authored: map.authored, pyramid: map.pyramid }, null, 1) + "\n");

const jobs = Object.entries(map.pyramid.have).flatMap(([level, cells]) =>
  cells.map((cell) => ({ level, x: Math.floor(cell / 1000), y: cell % 1000 })),
);
let done = 0;
let skipped = 0;
async function worker() {
  for (;;) {
    const job = jobs.pop();
    if (!job) return;
    const file = join(staticDir, "map", "tiles", build, job.level, `tile${job.x}x${job.y}.png`);
    if (existsSync(file)) {
      skipped++;
      continue;
    }
    const tile = await fetch(`${base}/api/maptile?l=${job.level}&x=${job.x}&y=${job.y}`);
    if (!tile.ok || tile.headers.get("content-type") !== "image/png") throw new Error(`tile ${job.level}/${job.x}/${job.y}: HTTP ${tile.status}`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(await tile.arrayBuffer()));
    if (++done % 500 === 0) console.log(`${done} tiles`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`${done} tiles written, ${skipped} already there; map data in ${mapOut}`);
