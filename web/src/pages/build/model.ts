// What a build starts with: points, skills, known recipes, auto-learned recipes, known seasons (v1's rules).
import type { Ctx } from "../../app/context";
import { indexes } from "../../core/derive";
import { autoLearn } from "../../core/rules";
import type { Core, SkillLevel } from "../../types/data";

export type Build = { prof: string; traits: string[]; name: string };
export const NO_BUILD: Build = { prof: "unemployed", traits: [], name: "" };

export type Result = {
  points: number;
  /** Skill -> starting level, 0 to 10. */
  levels: Record<string, number>;
  inventive: boolean;
  /** "prof:<id>" and "trait:<id>" of the occupation, its traits and the chosen traits. */
  sources: string[];
  /** Recipe -> the sources that grant it. */
  known: Map<string, string[]>;
  /** Recipe -> the auto-learn levels that are met (one for "any", every one for "all"). */
  auto: Map<string, SkillLevel[]>;
  /** Granted things that are not recipes or seasons ("Generator"). */
  other: string[];
};

/** The traits an occupation brings with it. */
export const grantedTraits = (core: Core, prof: string): string[] => core.profs[prof]?.traits ?? [];

/** Traits the picked traits bring with them (GrantedTraits: Weight Gain gives Overweight), each with its giver. */
export function givenTraits(core: Core, picked: readonly string[]): [string, string][] {
  return picked.flatMap((id) => (core.traits[id]?.traits ?? []).filter((given) => core.traits[given]).map((given): [string, string] => [given, id]));
}

/** Everything a build has: the occupation's traits, the picked ones and the traits those bring. */
export const activeTraits = (core: Core, build: Build): string[] => [
  ...grantedTraits(core, build.prof),
  ...build.traits,
  ...givenTraits(core, build.traits).map(([given]) => given),
];

/** The id of an active trait that rules this one out, or null. A trait also clashes through the traits it would
 *  bring (Weight Gain with Athletic, through Overweight; CharacterTraitDefinition). */
export function excludedBy(core: Core, id: string, active: Iterable<string>): string | null {
  const mine = [id, ...(core.traits[id]?.traits ?? [])];
  for (const other of active) {
    const o = core.traits[other];
    if (!o || mine.includes(other)) continue;
    if (mine.some((m) => o.excludes.includes(m) || core.traits[m]?.excludes.includes(other))) return other;
  }
  return null;
}

/** saved_builds.txt format: name:occupation;trait;trait; */
export function buildLine(core: Core, build: Build, fallbackName: string): string {
  const name = (build.name.trim() || fallbackName).replace(/[:\r\n]/g, " ");
  const ids = build.traits.filter((id) => core.traits[id]).sort((a, b) => (core.traits[a]?.cost ?? 0) - (core.traits[b]?.cost ?? 0) || a.localeCompare(b));
  return `${name}:${build.prof};${ids.map((id) => `${id};`).join("")}`;
}

export type Parsed = { name: string; prof: string | null; traits: string[]; skipped: string[] };

/** Reads a saved_builds.txt line; null when it has no colon. Unknown and occupation-only traits are skipped. */
export function parseLine(core: Core, line: string): Parsed | null {
  const text = line.trim();
  const colon = text.indexOf(":");
  if (colon < 0) return null;
  const parts = text.slice(colon + 1).split(";").map((part) => part.trim()).filter(Boolean);
  const first = parts[0]?.toLowerCase();
  const prof = first && core.profs[first] ? first : null;
  const traits: string[] = [];
  const skipped: string[] = [];
  for (const part of prof ? parts.slice(1) : parts) {
    const id = part.toLowerCase();
    if (core.traits[id] && !core.traits[id].profOnly) traits.push(id);
    else skipped.push(part);
  }
  return { name: text.slice(0, colon), prof, traits, skipped };
}

export function evaluate(ctx: Ctx, build: Build): Result {
  const core = ctx.data.core;
  const prof = core.profs[build.prof];
  const granted = grantedTraits(core, build.prof);
  const traits = activeTraits(core, build).filter((id) => core.traits[id]);
  const points = (prof?.cost ?? 0) - build.traits.reduce((sum, id) => sum + (core.traits[id]?.cost ?? 0), 0);

  const levels: Record<string, number> = { Fitness: 5, Strength: 5 };
  const add = (xp: SkillLevel[]): void => xp.forEach(([skill, n]) => (levels[skill] = (levels[skill] ?? 0) + n));
  add(prof?.xp ?? []);
  traits.forEach((id) => add(core.traits[id]?.xp ?? []));
  for (const skill of Object.keys(levels)) levels[skill] = Math.max(0, Math.min(10, levels[skill] ?? 0));

  const inventive = granted.includes("inventive_prof") || build.traits.includes("inventive");
  const sources = [`prof:${build.prof}`, ...traits.map((id) => `trait:${id}`)];
  const active = new Set(sources);
  const known = new Map<string, string[]>();
  indexes(core).grantedBy.forEach((keys, recipe) => {
    const mine = keys.filter((key) => active.has(key));
    if (mine.length) known.set(recipe, mine);
  });

  const metas = new Set(Object.values(core.recipes).map((r) => r.meta?.toLowerCase()).filter(Boolean));
  const other = new Set<string>();
  for (const id of [...(prof?.recipes ?? []), ...traits.flatMap((trait) => core.traits[trait]?.recipes ?? [])]) {
    const bare = id.replace(/^base:/, "");
    if (core.recipes[id] || metas.has(bare.toLowerCase()) || /growing season$/i.test(id)) continue;
    other.add(bare.replace(/^\w/, (c) => c.toUpperCase()));
  }

  const auto = new Map<string, SkillLevel[]>();
  const met = ([skill, level]: SkillLevel): boolean => (levels[skill] ?? 0) >= level;
  for (const [id, recipe] of Object.entries(core.recipes)) {
    if (!recipe.learn || known.has(id)) continue;
    const need = autoLearn(recipe, inventive);
    const any = need.any.findIndex(met);
    if (any >= 0) auto.set(id, [recipe.autoLearn.any[any] as SkillLevel]);
    else if (need.all.length && need.all.every(met)) auto.set(id, recipe.autoLearn.all);
  }
  return { points, levels, inventive, sources, known, auto, other: [...other].sort() };
}
