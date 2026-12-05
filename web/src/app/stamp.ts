// The "v2 · New & improved!" stamp in the header: a rubber-stamp ring with stars, tilted, in stamp red.
// The ring and stars are drawn here; the words are HTML so every language fits and wraps.
import { config } from "../config";
import { html, raw, type Raw } from "../core/dom";

/** A five-pointed star centered on x, y with outer radius r, as SVG points. */
function star(x: number, y: number, r: number): string {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.42 : r;
    points.push(`${(x + d * Math.cos(a)).toFixed(2)},${(y + d * Math.sin(a)).toFixed(2)}`);
  }
  return points.join(" ");
}

// Stars around the ring, in the top and bottom arcs only: the banner crosses the middle.
const STARS = Array.from({ length: 18 }, (_, i) => (i * 360) / 18)
  .filter((deg) => Math.abs(Math.sin((deg * Math.PI) / 180)) > 0.45)
  .map((deg) => {
    const a = (deg * Math.PI) / 180;
    return `<polygon points="${star(50 + 43.5 * Math.cos(a), 50 + 43.5 * Math.sin(a), 3.3)}"/>`;
  })
  .join("");

const RING = raw(
  `<svg class="stamp-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">` +
    `<circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" stroke-width="3"/>` +
    `<circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" stroke-width="1.6"/>` +
    `<g fill="currentColor">${STARS}</g></svg>`,
);

export function stampHtml(words: string): Raw {
  return html`<span class="stamp" role="img" aria-label="${config.siteVersion}: ${words}"
    >${RING}<span class="stamp-v" aria-hidden="true">${config.siteVersion}</span
    ><span class="stamp-t" aria-hidden="true">${words}</span></span
  >`;
}
