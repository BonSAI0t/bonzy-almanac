// The greenhouse layer of the Maps page: the map's rooms named "greenhouse", where the farming code treats crops
// as in a greenhouse (SFarmingSystem:changeHealth) (widgets/point-map.ts, data/greenhouses.json).
import { loadGreenhouses } from "../../core/data";
import type { Key } from "../../core/i18n";
import type { MapLayer } from "../../widgets/point-map";

/** Size classes by floor squares, for the filter chips and the dots' colors (tokens --glass-*). */
const size = (squares: number): string => (squares >= 60 ? "large" : squares >= 20 ? "medium" : "small");

export const greenhousesLayer: MapLayer = {
    id: "greenhouses",
    // Each greenhouse is drawn at its middle square, which the lab checked is inside the room.
    load: () =>
      loadGreenhouses().then((data) => ({
        photos: data.photos,
        points: data.greenhouses.map((g) => ({ x: g.x, y: g.y, z: g.z, item: size(g.squares), tiles: 1, photo: g.photo, squares: g.squares })),
      })),
    photoDir: "greenhouses/photos",
    color: (group) => `glass-${group}`,
    name: (point, t) => t("greenhouses.name", { n: point.squares ?? 0 }),
    groups: { of: (group) => group, label: (group, t) => t(`greenhouses.${group}` as Key) },
    keys: {
      label: "maps.layer.greenhouses", intro: "greenhouses.intro", more: "greenhouses.crops", all: "greenhouses.all", count: "greenhouses.count", name: "greenhouses.greenhouse",
      search: "greenhouses.search", here: "greenhouses.here", photoAlt: "greenhouses.photoAlt", photoNote: "greenhouses.photoNote",
    },
};
