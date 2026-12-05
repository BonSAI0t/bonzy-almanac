// Experience rules from the game's code (PerkFactory.java, IsoGameCharacter.XP.AddXP), for the Experience page.
import type { Core, SkillId } from "../../types/data";

/** The skills panel's groups and their skills (each skill's parent in PerkFactory.init). Doctor (First Aid) is
 *  in Survival there. Group ids are named by the language packs' `sk` like skills. */
export const GROUPS: readonly (readonly [string, readonly SkillId[]])[] = [
  ["PhysicalCategory", ["Fitness", "Strength", "Sprinting", "Lightfoot", "Nimble", "Sneak"]],
  ["Combat", ["Axe", "Blunt", "SmallBlunt", "LongBlade", "SmallBlade", "Spear", "Maintenance"]],
  ["Firearm", ["Aiming", "Reloading"]],
  ["Crafting", ["Woodwork", "Carving", "Cooking", "Electricity", "Glassmaking", "FlintKnapping", "Masonry", "Blacksmith", "Mechanics", "Pottery", "Tailoring", "MetalWelding"]],
  ["Survivalist", ["Doctor", "Fishing", "PlantScavenging", "Tracking", "Trapping"]],
  ["FarmingCategory", ["Farming", "Husbandry", "Butchering"]],
];

// PerkFactory.init's values; AddPerk stores each times 1.5, which is what the game uses.
const NORMAL = [50, 100, 200, 500, 1000, 2000, 3000, 4000, 5000, 6000].map((n) => Math.floor(n * 1.5));
const PASSIVE = [1000, 2000, 4000, 6000, 12000, 20000, 40000, 60000, 80000, 100000].map((n) => Math.floor(n * 1.5));

/** XP needed for each of levels 1 to 10 (PerkFactory.AddPerk): Fitness and Strength need far more. */
export function levelXp(skill: SkillId): readonly number[] {
  return skill === "Fitness" || skill === "Strength" ? PASSIVE : NORMAL;
}

/** Recipes that award XP in this skill, with the amount, largest first. */
export function xpRecipes(core: Core, skill: SkillId): { id: string; amount: number }[] {
  const out: { id: string; amount: number }[] = [];
  for (const [id, recipe] of Object.entries(core.recipes)) {
    for (const [s, amount] of recipe.xp) if (s === skill) out.push({ id, amount });
  }
  return out.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
}

/** Skill books for this skill, by first level. */
export function skillBooks(core: Core, skill: SkillId): { id: string; from: number; to: number; multiplier: number }[] {
  return Object.entries(core.items)
    .flatMap(([id, item]) => (item.trains && item.trains.skill === skill ? [{ id, ...item.trains }] : []))
    .sort((a, b) => a.from - b.from || a.id.localeCompare(b.id));
}

/** The skill's group, or null for a skill outside the panel. */
export function groupOf(skill: SkillId): string | null {
  return GROUPS.find(([, skills]) => skills.includes(skill))?.[0] ?? null;
}
