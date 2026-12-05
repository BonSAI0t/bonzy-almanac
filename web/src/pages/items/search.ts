// Search for Items and recipes: which recipes pass the filters (v1's rules), and the item-first list they give.
import type { Ctx } from "../../app/context";
import { itemName } from "../../core/names";
import type { IndexedRecipe } from "../../core/recipe-index";

export type Via = "" | "auto" | "research" | "book" | "grant" | "none";
export type Filters = { query: string; skill: string; level: string; via: Via; all: boolean };
export const NO_FILTERS: Filters = { query: "", skill: "", level: "", via: "", all: false };
/** The "unlock via" choices and their labels. */
export const VIAS: [Via, "route.any" | "route.auto" | "route.research" | "route.book" | "route.grant" | "route.none"][] = [
  ["", "route.any"], ["auto", "route.auto"], ["research", "route.research"], ["book", "route.book"], ["grant", "route.grant"], ["none", "route.none"],
];

/** One line of the list: an item, or a recipe that makes no item (a build, or a result the game decides). */
export type Entry = { kind: "item" | "recipe"; id: string; name: string; score: number };
export type Results = { recipes: string[]; entries: Entry[] };

/** 0 exact name or output, 1 name contains the query, 2 an output contains it, 9 matched some other way. */
export function nameScore(r: IndexedRecipe, q: string): number {
  if (!q) return 9;
  const name = r.name.toLowerCase();
  const english = r.english.toLowerCase();
  if (name === q || english === q || r.outputNames.includes(q)) return 0;
  if (name.includes(q) || english.includes(q)) return 1;
  if (r.outputNames.some((output) => output.includes(q))) return 2;
  return 9;
}

/** The skill and "unlock via" filters, shared with Building. */
export function skillAndViaPass(r: IndexedRecipe, skill: string, via: Via): boolean {
  const { recipe } = r;
  const auto = recipe.autoLearn.any.length + recipe.autoLearn.all.length > 0;
  if (skill && ![...recipe.skills, ...recipe.autoLearn.any, ...recipe.autoLearn.all].some(([s]) => s === skill)) return false;
  if (via === "auto" && !auto) return false;
  if (via === "research" && !(recipe.research.items.length || recipe.research.fromOutput.length)) return false;
  if (via === "book" && !recipe.literature.length) return false;
  if (via === "grant" && !r.granted) return false;
  if (via === "none" && (!recipe.learn || auto || recipe.research.items.length || recipe.literature.length || r.granted)) return false;
  return true;
}

function passes(r: IndexedRecipe, f: Filters, q: string): boolean {
  if (!f.all && !r.recipe.learn && !(q && nameScore(r, q) < 9)) return false;
  if (q && !r.hay.includes(q)) return false;
  return skillAndViaPass(r, f.skill, f.via);
}

export function search(ctx: Ctx, index: readonly IndexedRecipe[], f: Filters): Results {
  const { names, namesEn, data } = ctx;
  const q = f.query.trim().toLowerCase();
  const collate = (a: string, b: string): number => a.localeCompare(b, ctx.lang.html);
  const passing = index.filter((r) => passes(r, f, q));
  const entries = new Map<string, Entry>();
  const put = (kind: Entry["kind"], id: string, name: string, score: number): void => {
    const key = `${kind}:${id}`;
    const old = entries.get(key);
    if (!old) entries.set(key, { kind, id, name, score });
    else if (score < old.score) old.score = score;
  };
  // An item's own name counts for more than the name of a recipe that makes it.
  const itemScore = (id: string): number => {
    if (!q) return 9;
    const name = itemName(names, id).toLowerCase();
    const english = itemName(namesEn, id).toLowerCase();
    if (name === q || english === q) return 0;
    if (name.includes(q) || english.includes(q)) return 1;
    return id.toLowerCase().includes(q) ? 3 : 9;
  };
  for (const r of passing) {
    const score = nameScore(r, q);
    if (!r.outputs.length) put("recipe", r.id, r.name, Math.min(score, 2) === score ? score + 1 : 5);
    for (const item of r.outputs) {
      const own = itemScore(item);
      // With a search, a recipe found by its name lists its outputs after the items that match by name.
      put("item", item, itemName(names, item), own < 9 ? own : score < 9 ? 4 : 5);
    }
  }
  // Items no passing recipe makes (loot, magazines) are found by their own name or id.
  if (q && !f.skill && !f.via) {
    for (const id of Object.keys(data.core.items)) {
      const own = itemScore(id);
      if (own < 9) put("item", id, itemName(names, id), own);
    }
  }
  const list = [...entries.values()].sort((a, b) => a.score - b.score || collate(a.name, b.name) || a.id.localeCompare(b.id));
  return { recipes: passing.map((r) => r.id), entries: list };
}
