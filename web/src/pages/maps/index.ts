// The Maps page: traps, leather rugs, greenhouses, generators, propane and zombie population as layers of one map (widgets/point-map.ts, D20).
import type { Page } from "../../app/context";
import { pointMapPage } from "../../widgets/point-map";
import { greenhousesLayer } from "../greenhouses";
import { leatherLayer } from "../leather";
import { generatorsLayer, propaneLayer } from "../power";
import { zombiesDefaultLayer, zombiesLayer } from "../zombies";
import { trapsLayer } from "../traps";

/** The layers, in the order of their buttons; their ids are the address's layer names (router.ts MAP_LAYERS). */
export const LAYERS = [trapsLayer, leatherLayer, greenhousesLayer, generatorsLayer, propaneLayer, zombiesLayer, zombiesDefaultLayer];

export function mapsPage(): Page {
  return pointMapPage(LAYERS);
}
