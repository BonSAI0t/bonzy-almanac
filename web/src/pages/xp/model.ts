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

/** One thing a craft uses up: an item (or any of several), a tag, or a fluid. Tools kept are not listed. */
/** `drain` marks an item the game uses up a use at a time (Thread, Glue): `qty` counts uses, not whole items. */
export type Use = { kind: "item" | "tag" | "fluid"; id: string; qty: number; renewable: boolean; drain: boolean };
/** A recipe as a training pick: XP per craft, the level it needs, and what each craft uses up. */
/** `repair` marks a recipe that works on a damaged or dull item (a repair or a sharpening): it can only be made
 *  when something needs it, so it is no way to train at will. */
export type Pick = { id: string; amount: number; need: number; uses: Use[]; perItem: number; repair: boolean };

/** Input flags of an item a recipe repairs or sharpens (RecipeCodeOnCreate: genericFixer, sharpenBladeGeneric). */
const REPAIR_FLAGS = ["IsDamaged", "IsSharpenable"];

/** Obtain flags that never run out: foraged, farmed, from animals, fished. */
const RENEWABLE = new Set(["F", "G", "A", "S"]);

function itemRenewable(core: Core, id: string): boolean {
  return (core.items[id]?.obtain ?? []).some((f) => RENEWABLE.has(f));
}

/** What one craft uses up: inputs in "use" or "destroy" mode and fluids; a range counts its lowest amount. */
export function usedUp(core: Core, recipe: Core["recipes"][string]): Use[] {
  const out: Use[] = [];
  for (const input of recipe.inputs) {
    if (input.kind === "fluid") {
      const water = input.fluids.includes("Water") || input.categories.includes("Water");
      out.push({ kind: "fluid", id: input.fluids[0] ?? input.categories[0] ?? "", qty: input.amount, renewable: water, drain: false });
      continue;
    }
    if (input.mode !== "use" && input.mode !== "destroy") continue;
    const qty = typeof input.qty === "number" ? input.qty : input.qty.min;
    if (input.kind === "item") {
      const id = input.ids[0] ?? "";
      out.push({ kind: "item", id, qty, renewable: input.ids.some((i) => itemRenewable(core, i)), drain: core.items[id]?.type === "base:drainable" });
    } else {
      const members = input.tags.flatMap((t) => core.tags[t]?.items ?? []);
      const drain = members.length > 0 && members.every((i) => core.items[i]?.type === "base:drainable");
      out.push({ kind: "tag", id: input.tags[0] ?? "", qty, renewable: members.some((i) => itemRenewable(core, i)), drain });
    }
  }
  return out;
}

/** Every recipe that awards XP in this skill, as a training pick. A fluid counts as one item used up. */
export function picks(core: Core, skill: SkillId): Pick[] {
  return xpRecipes(core, skill).map(({ id, amount }) => {
    const recipe = core.recipes[id]!;
    const uses = usedUp(core, recipe);
    const count = uses.reduce((n, u) => n + (u.kind === "fluid" ? 1 : u.qty), 0);
    const need = recipe.skills.find(([s]) => s === skill)?.[1] ?? 0;
    const repair = recipe.inputs.some((i) => i.flags.some((f) => REPAIR_FLAGS.includes(f)));
    return { id, amount, need, uses, perItem: count > 0 ? amount / count : Infinity, repair };
  });
}

/** Most XP per item used up first, then most XP per craft, then id. */
export const byEfficiency = (a: Pick, b: Pick): number =>
  b.perItem - a.perItem || b.amount - a.amount || a.id.localeCompare(b.id);

/** Picks that use up something, all of it renewable. */
export const renewablePicks = (list: readonly Pick[]): Pick[] =>
  list.filter((p) => !p.repair && p.uses.length > 0 && p.uses.every((u) => u.renewable)).sort(byEfficiency);

/** Repairs and sharpenings, most XP first. */
export const repairPicks = (list: readonly Pick[]): Pick[] =>
  list.filter((p) => p.repair).sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

/** The XP multiplier from the starting skill bonus (0 to 3) and traits (IsoGameCharacter.XP.AddXP; recipe
 *  skills are never Fitness, Strength or Running, so their exceptions don't apply). */
export function multiplier(skill: SkillId, bonus: number, learner: "" | "fast" | "slow", crafty: boolean): number {
  let m = bonus <= 0 ? 0.25 : bonus === 1 ? 1 : bonus === 2 ? 1.33 : 1.66;
  if (learner === "fast") m *= 1.3;
  if (learner === "slow") m *= 0.7;
  if (crafty && groupOf(skill) === "Crafting") m *= 1.3;
  return m;
}

/** For each level from 0 to 9, the best pick a player at that level can make and the crafts it takes to reach
 *  the next level at the given multiplier; null where no recipe is open yet. */
export function climb(skill: SkillId, list: readonly Pick[], mult: number): { from: number; pick: Pick | null; crafts: number }[] {
  const per = levelXp(skill);
  return per.map((needed, from) => {
    const pick = list.filter((p) => !p.repair && p.need <= from).sort(byEfficiency)[0] ?? null;
    return { from, pick, crafts: pick ? Math.ceil(needed / (pick.amount * mult)) : 0 };
  });
}
