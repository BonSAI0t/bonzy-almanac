// Indexes computed once from core.json (DATA.md, Derived indexes): made by, used in, taught by, granted by.
import type { Core, Input, Output, Recipe } from "../types/data";

export type Indexes = {
  /** Item -> recipes that make it, mapper outputs included. */
  madeBy: ReadonlyMap<string, readonly string[]>;
  /** Item -> recipes that take it as a component, "Any of" alternatives and tag groups included. */
  usedIn: ReadonlyMap<string, readonly string[]>;
  /** Item -> recipes that reading it teaches. */
  readTeaches: ReadonlyMap<string, readonly string[]>;
  /** Recipe -> occupations and traits that start with it, as "prof:<id>" and "trait:<id>". */
  grantedBy: ReadonlyMap<string, readonly string[]>;
};

/** Every item an output can produce. */
export function outputItems(output: Output): string[] {
  if (output.kind === "item") return [output.id];
  if (output.kind !== "mapped") return [];
  const ids = output.pairs.map((pair) => pair.output);
  if (output.default) ids.push(output.default);
  return [...new Set(ids)];
}

export const recipeOutputItems = (recipe: Recipe): string[] => [...new Set(recipe.outputs.flatMap(outputItems))];

/** Every item an input accepts. "*" (any item) accepts nothing in particular. */
export function inputItems(core: Core, input: Input): string[] {
  if (input.kind === "item") return input.ids.filter((id) => id !== "*");
  if (input.kind === "tag") return [...new Set(input.tags.flatMap((tag) => core.tags[tag]?.items ?? []))];
  return [];
}

const cache = new WeakMap<Core, Indexes>();

export function indexes(core: Core): Indexes {
  const known = cache.get(core);
  if (known) return known;
  const madeBy = new Map<string, string[]>();
  const usedIn = new Map<string, string[]>();
  const readTeaches = new Map<string, string[]>();
  const grantedBy = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, value: string): void => {
    const list = map.get(key);
    if (!list) map.set(key, [value]);
    else if (!list.includes(value)) list.push(value);
  };
  const byMeta = new Map<string, string[]>();
  for (const [id, recipe] of Object.entries(core.recipes)) {
    for (const item of recipeOutputItems(recipe)) add(madeBy, item, id);
    for (const input of recipe.inputs) for (const item of inputItems(core, input)) add(usedIn, item, id);
    for (const item of recipe.literature) add(readTeaches, item, id);
    if (recipe.meta) add(byMeta, recipe.meta.toLowerCase(), id);
  }
  const grant = (key: string, recipes: readonly string[]): void => {
    for (const granted of recipes) {
      if (core.recipes[granted]) add(grantedBy, granted, key);
      // A grant can name a group of recipes (MetaRecipe), with or without "base:".
      for (const id of byMeta.get(granted.replace(/^base:/, "").toLowerCase()) ?? []) add(grantedBy, id, key);
    }
  };
  for (const [id, prof] of Object.entries(core.profs)) grant(`prof:${id}`, prof.recipes);
  for (const [id, trait] of Object.entries(core.traits)) grant(`trait:${id}`, trait.recipes);
  const built: Indexes = { madeBy, usedIn, readTeaches, grantedBy };
  cache.set(core, built);
  return built;
}
