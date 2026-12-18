// Game rules the site states, computed from core.json (DATA.md, Research rule). The same functions as
// parser/rules.py; tests/rules keeps the two in step.
import type { Recipe, SkillLevel } from "../types/data";

/** Skill level needed to research the recipe, or null if it can't be researched. */
export function researchLevel(recipe: Recipe, inventive = false): number | null {
  const r = recipe.research;
  // CraftRecipe.canBeResearched: never with CannotBeResearched, and never for a recipe nobody has to learn.
  if (r.mode === "cannot" || !recipe.learn) return null;
  // CraftRecipe.canAlwaysBeResearched: the CanAlwaysBeResearched tag means at any level.
  if (r.mode === "always") return 0;
  // CraftRecipe.getResearchSkillLevel: two thirds of the highest craft skill; with none, of the highest skill
  // including auto-learn; with neither, 0 (anyone can research it). Kept within 0..10. getHighestSkillRequirement
  // reads AutoLearnAll only when the recipe also has AutoLearnAny (a null check), so AutoLearnAll alone counts for nothing.
  let level: number;
  if (r.level !== null) level = Math.trunc(r.level);
  else {
    const craft = Math.max(0, ...recipe.skills.map(([, l]) => l));
    const auto = [...recipe.autoLearn.any, ...(recipe.autoLearn.any.length ? recipe.autoLearn.all : [])];
    const every = Math.max(craft, ...auto.map(([, l]) => l));
    const highest = craft || every;
    level = highest > 0 ? Math.max(1, Math.floor((highest * 2) / 3 + 0.5)) : 0;
  }
  level = Math.min(10, Math.max(0, level));
  return inventive ? Math.max(0, level - 2) : level;
}

/** The auto-learn levels, one lower (never below 1) with Inventive. */
export function autoLearn(recipe: Recipe, inventive = false): { all: SkillLevel[]; any: SkillLevel[] } {
  const lower = (list: SkillLevel[]): SkillLevel[] => list.map(([skill, level]) => [skill, inventive ? Math.max(1, level - 1) : level]);
  return { all: lower(recipe.autoLearn.all), any: lower(recipe.autoLearn.any) };
}

/** Which skills count for research, and whether one is enough ("any") or all are needed. */
export function researchSkills(recipe: Recipe): { mode: "any" | "all"; skills: string[] } {
  const r = recipe.research;
  const craft = recipe.skills.map(([skill]) => skill);
  let mode: "any" | "all" = "any";
  let skills: string[] = [];
  if (r.all.length) [mode, skills] = ["all", r.all];
  else if (r.any.length) skills = [...r.any, ...craft];
  else if (craft.length) skills = craft;
  else if (recipe.autoLearn.any.length) skills = recipe.autoLearn.any.map(([skill]) => skill);
  else if (recipe.autoLearn.all.length) [mode, skills] = ["all", recipe.autoLearn.all.map(([skill]) => skill)];
  return { mode, skills: [...new Set(skills)] };
}
