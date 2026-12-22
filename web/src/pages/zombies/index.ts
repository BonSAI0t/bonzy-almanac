// The zombie population layers of the Maps page: each map cell's Target population at the start of a new game,
// as the lab read it from the game's debug population window, under the TGSRR sandbox settings and the default
// ones (data/zombies.json). Cells are shaded by bands of that number; nothing is computed from it.
import { loadZombies } from "../../core/data";
import { formatNumber } from "../../core/format";
import type { MapLayer, MapPoint } from "../../widgets/point-map";
import type { ZombieWorld } from "../../types/data";

/** The lower bound of each band (bands "1" to "4"), per world. */
const BANDS = { tgsrr: [1, 1000, 5000, 10000], default: [1, 50, 150, 300] } as const;
type World = keyof typeof BANDS;

const band = (world: World, n: number): string => String(BANDS[world].filter((low) => n >= low).length);

function layer(world: World, id: string, keys: Pick<MapLayer["keys"], "label" | "intro">): MapLayer {
  const bands = BANDS[world];
  return {
    id,
    cells: true,
    load: () =>
      loadZombies().then((data) => {
        const w: ZombieWorld = data.worlds[world];
        const points: MapPoint[] = w.cells.map((c) => ({ x: c.x * data.cell, y: c.y * data.cell, z: 0, item: band(world, c.n), tiles: data.cell * data.cell, photo: false, n: c.n }));
        return { photos: null, points };
      }),
    photoDir: "",
    color: (item) => `zom-${item}`,
    name: (point, t, lang) => t(point.n === 1 ? "zombies.cellOne" : "zombies.cell", { n: formatNumber(point.n ?? 0, lang), x: point.x / 256, y: point.y / 256 }),
    groups: {
      of: (item) => item,
      ordered: true,
      label: (group, t, lang) => {
        const i = Number(group) - 1;
        const low = bands[i] as number;
        const next = bands[i + 1];
        if (i === 0) return t("zombies.under", { n: formatNumber(next as number, lang) });
        return next === undefined ? t("zombies.over", { n: formatNumber(low, lang) }) : t("zombies.range", { a: formatNumber(low, lang), b: formatNumber(next - 1, lang) });
      },
    },
    keys: {
      ...keys,
      leftOut: "zombies.leftOut",
      all: "zombies.all", count: "zombies.count", name: "zombies.name", search: "zombies.search",
      here: "maps.here", photoAlt: "traps.photoAlt", photoNote: "maps.photoNote",
    },
  };
}

export const zombiesLayer = layer("tgsrr", "zombies", { label: "maps.layer.zombies", intro: "zombies.intro" });
export const zombiesDefaultLayer = layer("default", "zombies-default", { label: "maps.layer.zombiesDefault", intro: "zombies.introDefault" });
