// The view counter (BACKLOG.md, v1 fixes): GoatCounter counts visits and page changes on the live site only,
// and the footer shows the public total. Nothing here may break the page: every failure just hides the line.
import { config } from "../config";

type GoatCounter = { count(vars: { path: string; title: string; event: boolean }): void };

/** The public total, as GoatCounter formats it ("12 345"), or null if it can't be read. */
export async function fetchViews(): Promise<string | null> {
  try {
    const response = await fetch(config.goatcounter.total);
    if (!response.ok) return null;
    const body = (await response.json()) as { count?: unknown };
    return body.count == null ? null : String(body.count).replace(/[  ]/g, " ");
  } catch {
    return null;
  }
}

/** Loads GoatCounter's script on the live site only, so tests and local builds never count. */
export function startCounting(): void {
  if (window.location.hostname !== config.liveHost) return;
  const script = document.createElement("script");
  script.async = true;
  script.src = config.goatcounter.script;
  script.dataset.goatcounter = config.goatcounter.count;
  document.body.append(script);
}

/** Counts a page change as "/#<page>", with every craft path as "#path", as v1 did. */
export function countPage(hash: string): void {
  try {
    const counter = (window as unknown as { goatcounter?: GoatCounter }).goatcounter;
    if (!counter?.count) return;
    counter.count({ path: window.location.pathname + hash.replace(/^#path:.*/, "#path"), title: document.title, event: false });
  } catch {
    // counting must never break the page
  }
}
