// Trap map: the traps placed in the world's map files, on the game's map and as a list (widgets/point-map.ts).
import type { Page } from "../../app/context";
import { loadTraps } from "../../core/data";
import { pointMapPage } from "../../widgets/point-map";

export { parseView } from "../../widgets/point-map";

/** Each trap type has its own color (tokens --trap-*), the same as the lab's trap maps. */
const COLORS: Record<string, string> = {
  "Base.TrapSnare": "snare",
  "Base.TrapBox": "box",
  "Base.TrapCage": "cage",
  "Base.TrapCrate": "crate",
  "Base.TrapStick": "stick",
  "Base.TrapMouse": "mouse",
};

export function trapsPage(): Page {
  return pointMapPage({
    route: "traps",
    load: () => loadTraps().then((data) => ({ photos: data.photos, points: data.traps.map((trap) => ({ ...trap, tiles: 1 })) })),
    photoDir: "traps/photos",
    color: (item) => COLORS[item] ?? "other",
    keys: {
      title: "nav.traps", intro: "traps.intro", leftOut: "traps.leftOut", all: "traps.all", count: "traps.count", name: "traps.trap",
      search: "traps.search", here: "traps.here", mapHelp: "traps.mapHelp", photoAlt: "traps.photoAlt", photoNote: "traps.photoNote",
    },
  });
}
