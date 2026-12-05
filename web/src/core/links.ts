// Where a recipe opens: a build on the Building page, any other recipe on Items and recipes.
import type { Core } from "../types/data";

export function recipeHref(core: Core, id: string): string {
  return `#${core.recipes[id]?.kind === "build" ? "building" : "recipe"}:${encodeURIComponent(id)}`;
}
