// What a search can match a recipe by, built once per language. Shared by Items and recipes and Build a character.
import type { Ctx } from "../app/context";
import { indexes, recipeOutputItems } from "./derive";
import { categoryName, itemName, personName, recipeName, skillName, tagName } from "./names";
import type { Recipe } from "../types/data";

export type IndexedRecipe = { id: string; recipe: Recipe; name: string; english: string; outputs: string[]; outputNames: string[]; hay: string; granted: boolean };

/** One entry per recipe, in id order. `hay` is lower-case. */
export function recipeIndex(ctx: Ctx): IndexedRecipe[] {
  const { names, namesEn, data } = ctx;
  const grantedBy = indexes(data.core).grantedBy;
  return Object.entries(data.core.recipes).map(([id, recipe]) => {
    const name = recipeName(names, id);
    const english = recipeName(namesEn, id);
    const outputs = recipeOutputItems(recipe);
    const outputNames = outputs.map((item) => itemName(names, item).toLowerCase());
    const granted = (grantedBy.get(id) ?? []).map((key) => personName(names, key));
    const skills = [...recipe.skills, ...recipe.autoLearn.any, ...recipe.autoLearn.all].map(([skill]) => skillName(names, skill));
    const inputs = recipe.inputs.map((input) =>
      input.kind === "tag" ? tagName(names, input.tags[0] ?? "") : input.kind === "item" ? input.ids.map((item) => itemName(names, item)).join(" ") : "",
    );
    const hay = [
      id, name, english, recipe.cat, categoryName(ctx, recipe.cat), outputNames.join(" "),
      recipe.research.items.map((item) => itemName(names, item)).join(" "), recipe.research.items.join(" "),
      recipe.literature.join(" "), recipe.literature.map((item) => itemName(names, item)).join(" "),
      granted.join(" "), skills.join(" "), inputs.join(" "),
    ].join(" ").toLowerCase();
    return { id, recipe, name, english, outputs, outputNames, hay, granted: granted.length > 0 };
  });
}
