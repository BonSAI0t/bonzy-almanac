// The traps layer of the Maps page: the traps placed in the world's map files (widgets/point-map.ts).
import { loadTraps } from "../../core/data";
import type { MapLayer } from "../../widgets/point-map";

/** Each trap type has its own color (tokens --trap-*), the same as the lab's trap maps. */
const COLORS: Record<string, string> = {
  "Base.TrapSnare": "snare",
  "Base.TrapBox": "box",
  "Base.TrapCage": "cage",
  "Base.TrapCrate": "crate",
  "Base.TrapStick": "stick",
  "Base.TrapMouse": "mouse",
};

export const trapsLayer: MapLayer = {
    id: "traps",
    load: () => loadTraps().then((data) => ({ photos: data.photos, points: data.traps.map((trap) => ({ ...trap, tiles: 1 })) })),
    photoDir: "traps/photos",
    color: (item) => COLORS[item] ?? "other",
    keys: {
      label: "maps.layer.traps", intro: "traps.intro", leftOut: "traps.leftOut", all: "traps.all", count: "traps.count", name: "traps.trap",
      search: "traps.search", here: "traps.here", photoAlt: "traps.photoAlt", photoNote: "traps.photoNote",
    },
};
