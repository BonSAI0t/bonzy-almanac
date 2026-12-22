// The leather layer of the Maps page: the animal-skin rugs placed in the world's map files, each of which picks
// up as one tanned fur leather (widgets/point-map.ts, data/leather.json).
import { loadRugs } from "../../core/data";
import type { Key } from "../../core/i18n";
import type { MapLayer } from "../../widgets/point-map";

/** One color per animal (tokens --rug-*): the leather's item id starts with it; young animals go with theirs. */
const ANIMALS: [string, string][] = [
  ["Base.Deer", "deer"],
  ["Base.Fawn", "deer"],
  ["Base.Cow", "cow"],
  ["Base.Calf", "cow"],
  ["Base.Sheep", "sheep"],
  ["Base.Lamb", "sheep"],
  ["Base.Pig", "pig"],
  ["Base.Rabbit", "rabbit"],
];

const animal = (item: string): string => ANIMALS.find(([prefix]) => item.startsWith(prefix))?.[1] ?? "other";

export const leatherLayer: MapLayer = {
    id: "leather",
    load: () => loadRugs().then((data) => ({ photos: data.photos, points: data.rugs })),
    photoDir: "leather/photos",
    color: animal,
    groups: { of: animal, label: (group, t) => t(`leather.${group}` as Key) },
    keys: {
      label: "maps.layer.leather", intro: "leather.intro", leftOut: "leather.leftOut", all: "leather.all", count: "leather.count", name: "leather.rug",
      search: "leather.search", here: "leather.here", photoAlt: "leather.photoAlt", photoNote: "leather.photoNote",
    },
};
