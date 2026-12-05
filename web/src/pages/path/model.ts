// The craft path: everything that goes into a recipe, traced back until nothing is left to craft (v1's rules).
import { indexes, inputItems, recipeOutputItems } from "../../core/derive";
import type { Core, Input, Recipe } from "../../types/data";

export type PathNode = {
  key: string;
  kind: "root" | "item" | "tag" | "fluid";
  /** The component this box stands for; null for the root. */
  input: Input | null;
  /** The items that can fill it. */
  options: string[];
  /** The recipe used to make it (the root's own recipe for the root); null when it is not crafted here. */
  recipe: string | null;
  /** Some recipe could make it, even if none is used. */
  craftable: boolean;
  /** Ingredient key -> true when it is a kept tool. */
  kids: Map<string, boolean>;
  parents: Set<string>;
  /** Columns from the root: the longest way down to this box. */
  depth: number;
  steps: number;
};
export type Path = { nodes: Map<string, PathNode>; /** Ingredients left out because the path got too big. */ cut: number };
/** Node key -> the recipe chosen for it, or "-" for "don't craft it". */
export type Picks = ReadonlyMap<string, string>;

const MAX_NODES = 140;
const MAX_STEPS = 8;

const selfUse = (recipe: Recipe, item: string): boolean => recipe.inputs.some((input) => input.kind === "item" && input.ids.includes(item));

export function pathRules(core: Core) {
  const { madeBy } = indexes(core);
  const makers = (item: string): string[] => (madeBy.get(item) ?? []).filter((id) => !selfUse(core.recipes[id] as Recipe, item));
  const score = (recipe: Recipe): number => (recipe.learn ? 100 : 0) + Math.max(0, ...recipe.skills.map(([, level]) => level)) * 10 + recipe.inputs.length;
  // A reverse step (untie, unstack, unpack): one of its inputs is itself made from the target.
  const reverse = (recipe: Recipe, item: string): boolean =>
    recipe.inputs.some((input) => input.kind === "item" && input.ids.some((x) => (madeBy.get(x) ?? []).some((id) => selfUse(core.recipes[id] as Recipe, item))));
  /** Recipes that make the item, best first: forward steps before reverse ones, then the least demanding. */
  const waysFor = (item: string): string[] =>
    makers(item).sort((a, b) => {
      const [ra, rb] = [core.recipes[a] as Recipe, core.recipes[b] as Recipe];
      return Number(reverse(ra, item)) - Number(reverse(rb, item)) || score(ra) - score(rb);
    });
  /** Lootable, forageable, farmable, from animals or from fishing: there is a way to get it without crafting. */
  const otherSource = (options: readonly string[]): boolean => options.some((item) => (core.items[item]?.obtain ?? []).some((way) => way !== "C"));
  const pick = (key: string, options: readonly string[], picks: Picks): string | null => {
    const chosen = picks.get(key);
    if (chosen === "-") return null;
    if (chosen && core.recipes[chosen]) return chosen;
    let best: string | null = null;
    let low = Infinity;
    for (const item of options) {
      for (const id of makers(item)) {
        const recipe = core.recipes[id] as Recipe;
        const s = score(recipe) + (reverse(recipe, item) ? 1000 : 0);
        if (s < low) [low, best] = [s, id];
      }
    }
    return best;
  };
  const keyOf = (input: Input, options: readonly string[]): string =>
    input.kind === "fluid" ? `fl:${(input.fluids.length ? input.fluids : input.categories).join("|")}` : input.kind === "tag" ? `tg:${input.tags.join("|")}` : `it:${options.join("|")}`;

  function build(rootId: string, picks: Picks): Path | null {
    const root = core.recipes[rootId];
    if (!root) return null;
    const nodes = new Map<string, PathNode>();
    let cut = 0;
    const above = (key: string): Set<string> => {
      const out = new Set<string>();
      const stack = [key];
      while (stack.length) for (const p of nodes.get(stack.pop() as string)?.parents ?? []) if (!out.has(p)) (out.add(p), stack.push(p));
      return out;
    };
    const first: PathNode = { key: "root", kind: "root", input: null, options: recipeOutputItems(root), recipe: rootId, craftable: true, kids: new Map(), parents: new Set(), depth: 0, steps: 0 };
    nodes.set("root", first);
    const queue = [first];
    while (queue.length) {
      const node = queue.shift() as PathNode;
      const recipe = node.recipe ? core.recipes[node.recipe] : null;
      if (!recipe) continue;
      if (node.steps >= MAX_STEPS) {
        cut += recipe.inputs.length;
        continue;
      }
      for (const input of recipe.inputs) {
        const options = inputItems(core, input);
        const key = keyOf(input, options);
        if (key === node.key || (node.key !== "root" && above(node.key).has(key))) continue;
        let child = nodes.get(key);
        const fresh = !child;
        if (!child) {
          if (nodes.size >= MAX_NODES) {
            cut++;
            continue;
          }
          child = { key, kind: input.kind, input, options, recipe: null, craftable: false, kids: new Map(), parents: new Set(), depth: 0, steps: node.steps + 1 };
          nodes.set(key, child);
        }
        node.kids.set(key, input.kind !== "fluid" && input.mode === "keep");
        child.parents.add(node.key);
        if (fresh && input.kind !== "fluid") {
          const made = pick(key, options, picks);
          child.craftable = !!made || options.some((item) => makers(item).length > 0);
          // Something you can find is crafted only when asked to.
          if (made && (picks.has(key) || !otherSource(options))) {
            child.recipe = made;
            queue.push(child);
          }
        }
      }
    }
    for (let i = 0; i < 60; i++) {
      let moved = false;
      nodes.forEach((node) => node.kids.forEach((_, key) => {
        const kid = nodes.get(key) as PathNode;
        if (kid.depth < node.depth + 1) [kid.depth, moved] = [node.depth + 1, true];
      }));
      if (!moved) break;
    }
    return { nodes, cut };
  }
  return { build, waysFor, makers, otherSource };
}
