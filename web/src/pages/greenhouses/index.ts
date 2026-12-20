// Greenhouse map: the map's rooms named "greenhouse", where the farming code treats crops as in a greenhouse
// (SFarmingSystem:changeHealth), on the game's map and as a list (widgets/point-map.ts, data/greenhouses.json).
import type { Page } from "../../app/context";
import { loadGreenhouses } from "../../core/data";
import type { Key } from "../../core/i18n";
import { pointMapPage } from "../../widgets/point-map";

/** Size classes by floor squares, for the filter chips and the dots' colors (tokens --glass-*). */
const size = (squares: number): string => (squares >= 60 ? "large" : squares >= 20 ? "medium" : "small");

export function greenhousesPage(): Page {
  return pointMapPage({
    route: "greenhouses",
    // Each greenhouse is drawn at its middle square, which the lab checked is inside the room.
    load: () =>
      loadGreenhouses().then((data) => ({
        photos: data.photos,
        points: data.greenhouses.map((g) => ({ x: g.x, y: g.y, z: g.z, item: size(g.squares), tiles: 1, photo: g.photo, squares: g.squares })),
      })),
    photoDir: "greenhouses/photos",
    color: (group) => `glass-${group}`,
    name: (point, t) => t("greenhouses.name", { n: point.squares ?? 0 }),
    groups: { of: (group) => group, label: (group) => `greenhouses.${group}` as Key },
    keys: {
      title: "nav.greenhouses", intro: "greenhouses.intro", more: "greenhouses.crops", all: "greenhouses.all", count: "greenhouses.count", name: "greenhouses.greenhouse",
      search: "greenhouses.search", here: "greenhouses.here", mapHelp: "greenhouses.mapHelp", photoAlt: "greenhouses.photoAlt", photoNote: "greenhouses.photoNote",
    },
  });
}
