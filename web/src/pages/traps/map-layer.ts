// The game's map under the trap map: tiles from the static repo (D16) and the place labels from data/map.json.
// Everything is drawn in world squares, inside the page's SVG, so it moves and zooms with the dots.
import type { MapData, MapLabel } from "../../types/data";

const SVG = "http://www.w3.org/2000/svg";
/** Labels show when one screen pixel covers at most this many squares: towns from afar, other places closer. */
const TOWNS_BELOW = 34;
const PLACES_BELOW = 8;
/** A trap is "near" a label within this many squares; past that it is near the closest town. */
const NEAR = 800;

export type MapView = { x: number; y: number; w: number; h: number };

/** "WEST POINT" -> "West Point"; names already in mixed case are kept. */
export const placeName = (label: MapLabel): string =>
  label.name === label.name.toUpperCase() ? label.name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()) : label.name;

/** The place a square is near: a town within NEAR, else any label within NEAR, else the closest town. */
export function nearPlace(map: MapData, x: number, y: number): string {
  const dist = (label: MapLabel): number => Math.hypot(label.x - x, label.y - y);
  const closest = (labels: MapLabel[]): MapLabel | null => labels.reduce<MapLabel | null>((best, l) => (!best || dist(l) < dist(best) ? l : best), null);
  const town = closest(map.labels.filter((l) => l.kind === "town"));
  const other = closest(map.labels.filter((l) => l.kind !== "town"));
  if (town && dist(town) <= NEAR) return placeName(town);
  if (other && dist(other) <= NEAR) return placeName(other);
  return town ? placeName(town) : "";
}

/** Draws tiles and labels into two SVG groups. `draw` is called with the view and the squares one screen pixel covers. */
export function mapLayer(tilesGroup: SVGGElement, labelsGroup: SVGGElement, map: MapData, tileBase: string) {
  const levels = Object.keys(map.tiles).map(Number).sort((a, b) => a - b);
  const top = levels[levels.length - 1] ?? 0;
  const have = new Map(levels.map((level) => [level, new Set((map.tiles[String(level)] ?? []).map(([x, y]) => `${x},${y}`))]));
  // Tiles stay in the page while they are in view, so moving the map does not fetch them again.
  const shown = new Map<string, SVGImageElement>();

  const labels = map.labels.map((label) => {
    const text = document.createElementNS(SVG, "text");
    text.textContent = label.kind === "town" ? label.name.toUpperCase() : placeName(label);
    text.setAttribute("class", `maplbl maplbl-${label.kind}`);
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "middle");
    labelsGroup.appendChild(text);
    return { label, text };
  });

  /** Puts the tiles of one level that cover the view into `keep`, creating the missing ones. */
  const place = (level: number, view: MapView, keep: Set<string>, sharp: boolean): void => {
    const span = map.tile * 2 ** level;
    const cells = have.get(level);
    if (!cells) return;
    for (let tx = Math.max(0, Math.floor(view.x / span)); tx * span < view.x + view.w; tx++) {
      for (let ty = Math.max(0, Math.floor(view.y / span)); ty * span < view.y + view.h; ty++) {
        if (!cells.has(`${tx},${ty}`)) continue;
        const key = `${level}/${tx}/${ty}`;
        keep.add(key);
        let image = shown.get(key);
        if (!image) {
          image = document.createElementNS(SVG, "image");
          image.setAttribute("href", `${tileBase}${level}/tile${tx}x${ty}.png`);
          image.setAttribute("x", String(tx * span));
          image.setAttribute("y", String(ty * span));
          // A hair larger than its square, so no seam shows between neighbours.
          image.setAttribute("width", String(span + span / 256));
          image.setAttribute("height", String(span + span / 256));
          image.setAttribute("preserveAspectRatio", "none");
          image.setAttribute("data-level", String(level));
          image.addEventListener("error", () => image?.setAttribute("visibility", "hidden"));
          shown.set(key, image);
        }
        image.classList.toggle("sharp", sharp);
        // Detail tiles above the coarse ones.
        tilesGroup.appendChild(image);
      }
    }
  };

  return {
    draw(view: MapView, squaresPerPixel: number): void {
      const keep = new Set<string>();
      // The coarsest level is always under everything, so there is a picture while detail loads.
      place(top, view, keep, false);
      const level = Math.max(0, Math.min(top, Math.floor(Math.log2(Math.max(1, squaresPerPixel)))));
      if (level < top) place(level, view, keep, squaresPerPixel < 1);
      for (const [key, image] of shown) {
        if (!keep.has(key)) {
          image.remove();
          shown.delete(key);
        }
      }
      for (const { label, text } of labels) {
        const on = squaresPerPixel <= (label.kind === "town" ? TOWNS_BELOW : PLACES_BELOW);
        const inside = label.x > view.x && label.x < view.x + view.w && label.y > view.y && label.y < view.y + view.h;
        text.setAttribute("visibility", on && inside ? "visible" : "hidden");
        if (!on || !inside) continue;
        text.setAttribute("x", String(label.x));
        text.setAttribute("y", String(label.y));
        // As a style: a presentation attribute loses to any stylesheet rule that sets a font size.
        text.style.fontSize = `${(label.kind === "town" ? 13 : 11) * squaresPerPixel}px`;
      }
    },
  };
}
