// Leather map: the animal-skin rugs placed in the world's map files, each of which picks up as one tanned fur
// leather, on the game's map and as a list (widgets/point-map.ts, data/leather.json).
import type { Page } from "../../app/context";
import { loadRugs } from "../../core/data";
import type { Key } from "../../core/i18n";
import { pointMapPage } from "../../widgets/point-map";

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

export function leatherPage(): Page {
  return pointMapPage({
    route: "leather",
    load: () => loadRugs().then((data) => ({ photos: data.photos, points: data.rugs })),
    photoDir: "leather/photos",
    color: animal,
    groups: { of: animal, label: (group) => `leather.${group}` as Key },
    keys: {
      title: "nav.leather", intro: "leather.intro", leftOut: "leather.leftOut", all: "leather.all", count: "leather.count", name: "leather.rug",
      search: "leather.search", here: "leather.here", mapHelp: "leather.mapHelp", photoAlt: "leather.photoAlt", photoNote: "leather.photoNote",
    },
  });
}
