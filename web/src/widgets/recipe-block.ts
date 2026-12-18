// The one recipe display (ARCHITECTURE.md, Layout), used on item pages, search results and the craft path.
import effects from "../../../content/effects.json";
import type { Ctx } from "../app/context";
import { localized, type Localized } from "../core/content";
import { indexes, inputItems, recipeOutputItems } from "../core/derive";
import { html, type Raw } from "../core/dom";
import { recipeHref } from "../core/links";
import { categoryName, flagName, fluidCategoryName, fluidName, itemName, personName, recipeName, skillName, tagName } from "../core/names";
import { autoLearn } from "../core/rules";
import { highlight } from "../core/text";
import type { Input, Output, Qty, Recipe, SkillLevel } from "../types/data";
import { itemObtain } from "./obtain";
import { researchRows } from "./research-block";
import { buildIcon, itemIcon } from "./item-icon";

export type RecipeBlockOptions = {
  /** Lower-case search text to mark in the name and id, or "". */
  query: string;
  /** "My skill": the chosen skill and level, or null. */
  mine: { skill: string; level: number } | null;
};

/** How many of a tag group's members are named before "…". */
const TAG_MEMBERS_SHOWN = 40;

const qtyText = (qty: Qty): string => (typeof qty === "number" ? String(qty) : `${qty.min}–${qty.max}`);
const itemLink = (ctx: Ctx, id: string): Raw => html`${itemIcon(ctx, id)}<a class="cfind" href="#item:${encodeURIComponent(id)}">${itemName(ctx.names, id)}</a>`;

/** True when the chosen skill and level already auto-learn the recipe (v1's rule). */
export function autoLearned(recipe: Recipe, mine: RecipeBlockOptions["mine"]): boolean {
  if (!mine) return false;
  const met = ([skill, level]: SkillLevel): boolean => skill === mine.skill && mine.level >= level;
  const { any, all } = recipe.autoLearn;
  return any.some(met) || (all.length > 0 && all.every(met));
}

function componentHtml(ctx: Ctx, input: Input): Raw {
  const { t, names, data } = ctx;
  const or = ` ${t("common.or")} `;
  let name: Raw;
  let members: Raw | null = null;
  if (input.kind === "fluid") {
    const list = input.fluids.length ? input.fluids.map((id) => fluidName(names, id)) : input.categories.map((id) => fluidCategoryName(names, id));
    name = html`${list.join(or)}`;
  } else if (input.kind === "tag") {
    const label = input.tags.map((tag) => tagName(names, tag));
    const ids = inputItems(data.core, input);
    name = html`<button type="button" class="cfind" data-find="${label.join(" ")}" title="${t("components.find", { x: label.join(" ") })}">${label.join(or)}</button
      >${itemObtain(ctx, ids)}`;
    const shown = [...new Set(ids.map((id) => itemName(names, id)))];
    if (shown.length) {
      members = html`<div class="alt">${t("components.anyOf")} ${shown.slice(0, TAG_MEMBERS_SHOWN).join(", ")}${shown.length > TAG_MEMBERS_SHOWN ? " …" : null}</div>`;
    }
  } else {
    const ids = input.ids.filter((id) => id !== "*");
    name = html`${ids.map((id, i) => html`${i ? or : null}${itemLink(ctx, id)}${itemObtain(ctx, [id])}`)}`;
  }
  const flags = input.flags.filter((flag) => !/^Prop\d$/.test(flag));
  const amount = input.kind === "fluid" ? `${input.amount}L` : `${qtyText(input.qty)}x`;
  return html`<li>
    <span class="qty">${amount}</span>
    <div>
      ${name}${input.mode === "keep" ? html`<span class="k" title="${t("components.kept")}">K</span>` : null}${input.mode === "destroy"
        ? html`<span class="k">${t("components.destroyed")}</span>`
        : null}${members}${flags.length ? html`<div class="flags">${flags.map((flag) => flagName(names, flag)).join(", ")}</div>` : null}
    </div>
  </li>`;
}

function outputHtml(ctx: Ctx, recipeId: string, output: Output): Raw {
  const { t, names } = ctx;
  if (output.kind === "item") {
    return html`<li>${qtyText(output.qty) === "1" ? null : `${qtyText(output.qty)}x `}${itemLink(ctx, output.id)}${itemObtain(ctx, [output.id])}</li>`;
  }
  if (output.kind === "build") return html`<li>${recipeName(names, output.object || recipeId)}</li>`;
  if (output.kind === "unknown") {
    // A hand-written label from the lab's reading of the game's code (content/effects.json), else the generic line.
    const effect = (effects.effects as Record<string, Localized>)[recipeId];
    if (effect) return html`<li class="effect">${localized(effect, ctx.lang.code)}</li>`;
    return html`<li><span class="alt">${t("recipe.makes.unknown")}</span>${output.detail ? html` <span class="id">${output.detail}</span>` : null}</li>`;
  }
  const count = output.qty === 1 ? null : `${output.qty}x `;
  const paired = new Set(output.pairs.map((pair) => pair.output));
  return html`${output.pairs.map(
    (pair) => html`<li class="pair">${itemLink(ctx, pair.input)} <span class="arrow" aria-hidden="true">→</span> ${count}${itemLink(ctx, pair.output)}${itemObtain(ctx, [pair.output])}</li>`,
  )}${output.default && !paired.has(output.default) ? html`<li>${count}${itemLink(ctx, output.default)}${itemObtain(ctx, [output.default])}</li>` : null}`;
}

export function recipeBlockHtml(ctx: Ctx, id: string, options: RecipeBlockOptions): Raw {
  const { t, names, namesEn, data } = ctx;
  const recipe = data.core.recipes[id];
  if (!recipe) return html``;
  const { mine, query } = options;
  const have = autoLearned(recipe, mine);
  const chip = ([skill, level]: SkillLevel, lower?: number): Raw => {
    const met = mine && mine.skill === skill && mine.level >= level;
    return html`<span class="sk ${met ? "met" : ""}"
      >${skillName(names, skill)} ${level}${lower === undefined ? null : html` <span class="inv">(${lower} ${names.tr["inventive"]?.[0] ?? "Inventive"})</span>`}</span
    >`;
  };
  const joined = (list: SkillLevel[], lowered: SkillLevel[], word: string): Raw =>
    html`${list.map((entry, i) => html`${i ? ` ${word} ` : null}${chip(entry, lowered[i]?.[1])}`)}`;
  const lowered = autoLearn(recipe, true);

  const rows: [string, Raw][] = [];
  if (recipe.skills.length) rows.push([t("recipe.row.craft"), html`${recipe.skills.map((entry) => html`${chip(entry)} `)}`]);
  if (recipe.xp.length) {
    rows.push([t("recipe.row.xp"), html`${recipe.xp.map(([skill, amount], i) => html`${i ? ", " : null}<a class="xplink" href="#xp:${skill}">${skillName(names, skill)}</a> +${amount}`)}`]);
  }
  if (recipe.autoLearn.any.length) rows.push([t("recipe.row.autoAny"), joined(recipe.autoLearn.any, lowered.any, t("common.or"))]);
  if (recipe.autoLearn.all.length) rows.push([t("recipe.row.autoAll"), joined(recipe.autoLearn.all, lowered.all, t("common.and"))]);
  rows.push(...researchRows(ctx, recipe));
  if (recipe.literature.length) {
    rows.push([
      t("recipe.row.literature"),
      html`${recipe.literature.map((item, i) => html`${i ? ", " : null}${itemLink(ctx, item)} <span class="id">(${item})</span>${itemObtain(ctx, [item])}`)}`,
    ]);
  }
  const granted = [...new Set((indexes(data.core).grantedBy.get(id) ?? []).map((key) => personName(names, key)))].sort((a, b) => a.localeCompare(b, ctx.lang.html));
  if (granted.length) rows.push([t("recipe.row.grant"), html`${granted.join(", ")}`]);
  rows.push([
    t("recipe.row.components"),
    recipe.inputs.length ? html`<ul class="clist">${recipe.inputs.map((input) => componentHtml(ctx, input))}</ul>` : html`<span class="alt">${t("components.noneInScript")}</span>`,
  ]);
  rows.push([t("components.makes"), html`<ul class="olist">${recipe.outputs.map((output) => outputHtml(ctx, id, output))}</ul>`]);

  const name = recipeName(names, id);
  const english = recipeName(namesEn, id);
  const category = categoryName(ctx, recipe.cat);
  // Only real stations have a name; the rest of the list is how the recipe may be done (in hand, on any surface).
  const stations = recipe.station.map((station) => names.st[station]).filter((name): name is string => !!name);
  return html`<article class="r ${have ? "have" : ""}" data-recipe="${id}">
    <div class="top">
      <h3 class="name">${recipe.kind === "build" ? buildIcon(ctx, id) : null}${highlight(name, query)}${itemObtain(ctx, recipeOutputItems(recipe))}</h3>
      <span class="id">${highlight(id, query)}</span>
      ${english !== name ? html`<span class="alt">${english}</span>` : null}
      ${recipe.kind === "build"
        ? html`<a class="pill buildlink" href="${recipeHref(data.core, id)}" title="${t("nav.buildings")}">${t("recipe.kind.build")}</a>`
        : html`<span class="pill">${t("recipe.kind.craft")}</span>`}
      ${category ? html`<span class="pill">${category}</span>` : null}
      ${stations.length ? html`<span class="pill station">${t("metal.at", { x: stations.join(" / ") })}</span>` : null}
      ${recipe.learn ? null : html`<span class="pill">${t("recipe.status.everyone")}</span>`}
      ${recipe.research.mode === "cannot" ? html`<span class="pill no">${t("recipe.status.noResearch")}</span>` : null}
      ${recipe.research.mode === "always" ? html`<span class="pill ok">${t("recipe.status.alwaysResearch")}</span>` : null}
      ${have ? html`<span class="pill ok">${t("recipe.status.autoHave")}</span>` : null}
      <a class="pathbtn" href="#path:${encodeURIComponent(id)}">${t("recipe.pathButton")}</a>
    </div>
    <dl class="grid">
      ${rows.map(([label, content]) => html`<dt>${label}</dt><dd>${content}</dd>`)}
    </dl>
    <div class="rfoot"><span class="meta">${recipe.file}</span><span class="verify">${t("verify.unchecked")}</span></div>
  </article>`;
}
