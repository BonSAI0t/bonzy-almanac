// The generators and propane layers of the Maps page: power objects placed in the world's map files
// (widgets/point-map.ts, data/power.json). Both read the same file.
import { loadPower } from "../../core/data";
import type { Key } from "../../core/i18n";
import type { MapLayer, MapPoint } from "../../widgets/point-map";

/** Each generator has its own color (tokens --gen-*). */
const GENERATORS: Record<string, string> = {
  "Base.Generator": "gen",
  "Base.Generator_Blue": "gen-blue",
  "Base.Generator_Yellow": "gen-yellow",
  "Base.Generator_Old": "gen-old",
};

const points = (kinds: string[]): Promise<{ photos: string | null; points: MapPoint[] }> =>
  loadPower().then((data) => ({
    photos: data.photos,
    // A barbecue is no item: its "item" is its group, with or without its tank.
    points: data.things
      .filter((thing) => kinds.includes(thing.kind))
      .map((thing) => ({ x: thing.x, y: thing.y, z: thing.z, item: thing.item ?? (thing.tank ? "bbq-tank" : "bbq-empty"), tiles: 1, photo: thing.photo })),
  }));

export const generatorsLayer: MapLayer = {
  id: "generators",
  load: () => points(["generator"]),
  photoDir: "power/photos",
  color: (item) => GENERATORS[item] ?? "other",
  keys: {
    label: "maps.layer.generators", intro: "generators.intro", leftOut: "generators.leftOut", all: "generators.all", count: "generators.count",
    name: "generators.generator", search: "generators.search", here: "maps.here", photoAlt: "traps.photoAlt", photoNote: "maps.photoNote",
  },
};

/** A standing tank is the Propane Tank item; a barbecue is named by whether it has its tank. */
const PROPANE: Record<string, { group: string; label: Key }> = {
  "Base.PropaneTank": { group: "tank", label: "propane.tank" },
  "bbq-tank": { group: "bbq-tank", label: "propane.bbqTank" },
  "bbq-empty": { group: "bbq-empty", label: "propane.bbqEmpty" },
};
const BY_GROUP = Object.fromEntries(Object.values(PROPANE).map((p) => [p.group, p.label]));

export const propaneLayer: MapLayer = {
  id: "propane",
  load: () => points(["propane_tank", "propane_bbq"]),
  photoDir: "power/photos",
  color: (item) => `propane-${PROPANE[item]?.group ?? "tank"}`,
  name: (point, t) => (point.item.startsWith("bbq-") ? t(PROPANE[point.item]!.label) : null),
  groups: { of: (item) => PROPANE[item]?.group ?? item, label: (group, t) => t(BY_GROUP[group] as Key) },
  keys: {
    label: "maps.layer.propane", intro: "propane.intro", all: "propane.all", count: "propane.count",
    name: "propane.thing", search: "propane.search", here: "maps.here", photoAlt: "traps.photoAlt", photoNote: "maps.photoNote",
  },
};
