// Loading the generated data (ARCHITECTURE.md, Boot). The only place JSON crosses into typed code.
import { SCHEMA_VERSION, type Core, type Icons, type MapData, type Greenhouses, type Meta, type Power, type Zombies, type Rugs, type Traps } from "../types/data";
import type { Strings } from "./i18n";

type NameMap = Record<string, string>;

/** data/lang/<code>.json: game names per language (DATA.md, Outputs). */
export type LangPack = {
  /** The language's own name. */
  name: string;
  rn: NameMap; // recipes
  it: NameMap; // items
  sk: NameMap; // skills
  pf: NameMap; // professions
  /** Traits: [name, description]. */
  tr: Record<string, [string, string]>;
  cr: NameMap; // crops
  st: NameMap; // stations
  cat: NameMap; // categories
  fl: NameMap; // flags
  tg: NameMap; // tags
  fd: NameMap; // fluids
  fc: NameMap; // fluid categories
};

const SECTIONS = ["rn", "it", "sk", "pf", "tr", "cr", "st", "cat", "fl", "tg", "fd", "fc"] as const;

/**
 * A language's pack holds only what the game translates; English is complete. The result has every English
 * entry, replaced by the language's own where it has one.
 */
export function withEnglish(english: LangPack, own: LangPack): LangPack {
  const merged = { ...english, name: own.name } as LangPack;
  for (const section of SECTIONS) {
    (merged as Record<string, unknown>)[section] = { ...english[section], ...own[section] };
  }
  return merged;
}

/** From data/icons.json, both empty if that file can't be read: `icons`, the icon textures the static repo has;
 *  `buildIcons`, each build recipe's icon texture. */
export type Data = { core: Core; meta: Meta; icons: ReadonlySet<string>; buildIcons: ReadonlyMap<string, string> };

export class LoadError extends Error {}
export class SchemaError extends Error {}

async function fetchJson<T>(url: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (cause) {
    throw new LoadError(`${url}: ${String(cause)}`);
  }
  if (!response.ok) throw new LoadError(`${url}: HTTP ${response.status}`);
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the JSON boundary (CONVENTIONS.md, Code)
    return (await response.json()) as any as T;
  } catch (cause) {
    throw new LoadError(`${url}: ${String(cause)}`);
  }
}

/** core.json and meta.json, fetched together. Throws SchemaError when the data is not the version this bundle was built for. */
export async function loadData(): Promise<Data> {
  const [core, meta, icons] = await Promise.all([
    fetchJson<Core>("data/core.json"),
    fetchJson<Meta>("data/meta.json"),
    fetchJson<Icons>("data/icons.json").catch(() => null),
  ]);
  if (meta.schema !== SCHEMA_VERSION || core.schema !== SCHEMA_VERSION) {
    throw new SchemaError(`data schema ${meta.schema}/${core.schema}, page expects ${SCHEMA_VERSION}`);
  }
  const usable = icons && icons.game_build === meta.game_build ? icons : null;
  return { core, meta, icons: new Set(usable?.icons ?? []), buildIcons: new Map(Object.entries(usable?.builds ?? {})) };
}

/** The trap map's data, fetched when that page is first opened. */
let traps: Promise<Traps> | null = null;
export function loadTraps(): Promise<Traps> {
  traps ??= fetchJson<Traps>("data/traps.json").catch((error: unknown) => {
    traps = null;
    throw error;
  });
  return traps;
}

/** The leather map's data, fetched when that page is first opened. */
let rugs: Promise<Rugs> | null = null;
export function loadRugs(): Promise<Rugs> {
  rugs ??= fetchJson<Rugs>("data/leather.json").catch((error: unknown) => {
    rugs = null;
    throw error;
  });
  return rugs;
}

/** The greenhouse map's data, fetched when that page is first opened. */
let greenhouses: Promise<Greenhouses> | null = null;
export function loadGreenhouses(): Promise<Greenhouses> {
  greenhouses ??= fetchJson<Greenhouses>("data/greenhouses.json").catch((error: unknown) => {
    greenhouses = null;
    throw error;
  });
  return greenhouses;
}

/** The power map's data (generators and propane), fetched when the Maps page is first opened. */
let power: Promise<Power> | null = null;
export function loadPower(): Promise<Power> {
  power ??= fetchJson<Power>("data/power.json").catch((error: unknown) => {
    power = null;
    throw error;
  });
  return power;
}

/** The zombie population map's data, fetched when the Maps page is first opened. */
let zombies: Promise<Zombies> | null = null;
export function loadZombies(): Promise<Zombies> {
  zombies ??= fetchJson<Zombies>("data/zombies.json").catch((error: unknown) => {
    zombies = null;
    throw error;
  });
  return zombies;
}

/** The map's labels and tile index (data/map.json), fetched with the trap map. */
let map: Promise<MapData> | null = null;
export function loadMap(): Promise<MapData> {
  map ??= fetchJson<MapData>("data/map.json").catch((error: unknown) => {
    map = null;
    throw error;
  });
  return map;
}

export const loadLangPack = (code: string): Promise<LangPack> => fetchJson<LangPack>(`data/lang/${code}.json`);

export const loadStrings = (code: string): Promise<Strings> => fetchJson<Strings>(`i18n/${code}.json`);
