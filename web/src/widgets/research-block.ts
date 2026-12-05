// How a recipe is researched (ARCHITECTURE.md, Layout): the skill needed, then what to hold, grouped by
// display name with a count of the variants that teach this recipe, and an expander listing each variant id.
import type { Ctx } from "../app/context";
import { html, type Raw } from "../core/dom";
import { itemName, skillName } from "../core/names";
import { researchLevel, researchSkills } from "../core/rules";
import type { Recipe } from "../types/data";
import { itemObtain } from "./obtain";

/** "Carpentry 4 (2 Inventive)" chips joined by "or"/"and"; null when the recipe has nothing to say about research. */
export function researchNeeds(ctx: Ctx, recipe: Recipe): Raw | null {
  const { t, names } = ctx;
  const mode = recipe.research.mode;
  if (mode === "cannot") return html`<span class="pill no">${t("recipe.status.noResearch")}</span>`;
  if (!recipe.learn && mode !== "always") return null;
  const level = researchLevel(recipe);
  if (mode === "always" || level === null || level === 0) return html`<span class="pill ok">${t("research.anyLevel")}</span>`;
  const lower = researchLevel(recipe, true);
  const inventive = names.tr["inventive"]?.[0] ?? "Inventive";
  const { mode: join, skills } = researchSkills(recipe);
  if (!skills.length) return html`<span class="sk">${t("research.level", { n: level })}</span>`;
  const chips = skills.map((skill) => html`<span class="sk">${skillName(names, skill)} ${level} <span class="inv">(${lower} ${inventive})</span></span>`);
  const word = ` ${t(join === "all" ? "common.and" : "common.or")} `;
  return html`${chips.map((chip, i) => html`${i ? word : null}${chip}`)}`;
}

/** Items grouped by display name: one link per name with "×n" when several variants share it, then every id. */
export function variantList(ctx: Ctx, ids: readonly string[]): Raw {
  const { t, names } = ctx;
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const name = itemName(names, id);
    const group = groups.get(name);
    if (group) group.push(id);
    else groups.set(name, [id]);
  }
  const sorted = [...groups].sort((a, b) => a[0].localeCompare(b[0], ctx.lang.html));
  return html`<span class="variants"
      >${sorted.map(
        ([name, variants], i) =>
          html`${i ? ", " : null}<a class="cfind" href="#item:${encodeURIComponent(variants[0] ?? "")}">${name}</a>${variants.length > 1
              ? html` <span class="vcount">×${variants.length}</span>`
              : null}${itemObtain(ctx, variants)}`,
      )}</span
    >
    <details class="vids">
      <summary>${t("components.items", { n: ids.length })}</summary>
      <ul>
        ${sorted.flatMap(([name, variants]) => variants.map((id) => html`<li><a class="id" href="#item:${encodeURIComponent(id)}">${id}</a> <span>${name}</span></li>`))}
      </ul>
    </details>`;
}

/** The research rows of a recipe block, as [label, content] pairs. */
export function researchRows(ctx: Ctx, recipe: Recipe): [string, Raw][] {
  const { t } = ctx;
  const rows: [string, Raw][] = [];
  const { items, fromOutput, mode } = recipe.research;
  if (items.length) rows.push([t("recipe.row.researchItems"), variantList(ctx, items)]);
  if (fromOutput.length && recipe.learn) rows.push([t("recipe.row.researchOutput"), variantList(ctx, fromOutput)]);
  const needs = researchNeeds(ctx, recipe);
  if (needs && (items.length || fromOutput.length || mode !== "normal")) rows.push([t("recipe.row.researchNeeds"), needs]);
  return rows;
}
