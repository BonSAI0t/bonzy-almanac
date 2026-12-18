// Items and recipes: an item-first list on the left, the chosen item or recipe on the right (ARCHITECTURE.md, Layout).
import type { Ctx, Page } from "../../app/context";
import type { Route } from "../../app/router";
import { indexes } from "../../core/derive";
import { html, qs, setHtml, type Raw } from "../../core/dom";
import { recipeHref } from "../../core/links";
import { itemName, recipeName, skillName } from "../../core/names";
import { recipeIndex } from "../../core/recipe-index";
import { researchLevel } from "../../core/rules";
import { highlight } from "../../core/text";
import type { Recipe } from "../../types/data";
import { itemObtain, obtainLegend } from "../../widgets/obtain";
import { itemIcon } from "../../widgets/item-icon";
import { autoLearned, recipeBlockHtml, type RecipeBlockOptions } from "../../widgets/recipe-block";
import { search, VIAS, type Entry, type Filters, type Results, type Via } from "./search";

const FIRST_SHOWN = 60;
const MORE_STEP = 100;
/** "Used in" and the teaches lists show this many before "show more". */
const LIST_SHOWN = 10;

export function itemsPage(): Page {
  let host: HTMLElement | null = null;
  let stop: (() => void) | null = null;
  let show: ((route: Route) => void) | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx, route: Route) {
      host = root;
      // Stored under v1's key, so v1's saved filters carry over.
      const stored = ctx.store.get<Partial<Record<"q" | "skill" | "lvl" | "via", string> & { all: boolean }>>("rf", {});
      let filters: Filters = { query: stored.q ?? "", skill: stored.skill ?? "", level: stored.lvl ?? "", via: (stored.via ?? "") as Via, all: !!stored.all };
      const { t, tHtml, names, data } = ctx;
      const core = data.core;
      const index = recipeIndex(ctx);
      const idx = indexes(core);
      const collate = (a: string, b: string): number => a.localeCompare(b, ctx.lang.html);
      const skills = [...new Set(Object.values(core.recipes).flatMap((r) => [...r.skills, ...r.autoLearn.any, ...r.autoLearn.all].map(([skill]) => skill)))].sort(
        (a, b) => collate(skillName(names, a), skillName(names, b)),
      );
      if (!skills.includes(filters.skill)) filters.skill = "";
      let view: { kind: "item" | "recipe"; id: string } | null = null;
      let shown = FIRST_SHOWN;
      let results: Results = { recipes: [], entries: [] };

      setHtml(
        root,
        html`<h1>${t("nav.items")}</h1>
          <div class="controls items-controls">
            <label for="q"><span>${t("recipes.search")}</span><input id="q" type="search" placeholder="${t("recipes.searchPlaceholder")}" autocomplete="off" value="${filters.query}" /></label>
            <label for="skill"
              ><span>${t("recipes.mySkill")}</span>
              <select id="skill">
                <option value="">${t("recipes.anySkill")}</option>
                ${skills.map((skill) => html`<option value="${skill}" ${filters.skill === skill ? html`selected` : null}>${skillName(names, skill)}</option>`)}
              </select></label
            >
            <label for="lvl"><span>${t("recipes.level")}</span><input id="lvl" type="number" min="0" max="10" inputmode="numeric" value="${filters.level}" /></label>
            <label for="via"
              ><span>${t("recipes.route")}</span>
              <select id="via">
                ${VIAS.map(([value, key]) => html`<option value="${value}" ${filters.via === value ? html`selected` : null}>${t(key)}</option>`)}
              </select></label
            >
            <label class="check wide" for="all"><input id="all" type="checkbox" ${filters.all ? html`checked` : null} /> <span>${t("recipes.includeKnown")}</span></label>
          </div>
          <div class="stats" id="stats"></div>
          <div class="cols" id="cols">
            <div class="listcol"><ul class="entries" id="list"></ul><button type="button" class="more" id="more" hidden></button></div>
            <div class="detail" id="detail"></div>
          </div>
          <div class="legend">
            ${obtainLegend(ctx)}
            <p>${t("legend.inventive")}</p>
            <p class="cav"><b>${t("legend.caveatLabel")}</b> ${t("legend.caveat")}</p>
            <p>${tHtml("recipes.researchNoteHtml")}</p>
          </div>`,
      );
      const input = { q: qs<HTMLInputElement>(root, "#q"), skill: qs<HTMLSelectElement>(root, "#skill"), lvl: qs<HTMLInputElement>(root, "#lvl"), via: qs<HTMLSelectElement>(root, "#via"), all: qs<HTMLInputElement>(root, "#all") };
      const cols = qs(root, "#cols");
      const list = qs(root, "#list");
      const more = qs<HTMLButtonElement>(root, "#more");
      const detail = qs(root, "#detail");
      const stats = qs(root, "#stats");

      const mine = (): RecipeBlockOptions["mine"] => (filters.skill && filters.level !== "" ? { skill: filters.skill, level: Number(filters.level) } : null);
      const options = (): RecipeBlockOptions => ({ query: filters.query.trim().toLowerCase(), mine: mine() });
      const href = (kind: "item" | "recipe", id: string): string => `#${kind}:${encodeURIComponent(id)}`;

      const recipeLinks = (ids: readonly string[]): Raw => {
        const sorted = [...ids].sort((a, b) => collate(recipeName(names, a), recipeName(names, b)));
        const link = (id: string): Raw => html`<li><a href="${recipeHref(core, id)}">${recipeName(names, id)}</a> <span class="id">${id}</span></li>`;
        const rest = sorted.slice(LIST_SHOWN);
        return html`<ul class="links">${sorted.slice(0, LIST_SHOWN).map(link)}</ul>
          ${rest.length ? html`<details class="rest"><summary>${t("recipes.more", { n: rest.length })}</summary><ul class="links">${rest.map(link)}</ul></details>` : null}`;
      };
      const section = (cls: string, title: string, count: number, body: Raw): Raw =>
        html`<section class="sect ${cls}"><h3 class="sub">${title} <small data-count="${count}">${count}</small></h3>${body}</section>`;

      const itemHtml = (id: string): Raw => {
        const item = core.items[id];
        const made = [...(idx.madeBy.get(id) ?? [])].sort((a, b) => collate(recipeName(names, a), recipeName(names, b)));
        const reads = idx.readTeaches.get(id) ?? [];
        // only recipes the game lets this item teach (Item.getResearchableRecipes -> CraftRecipe.canResearch)
        const researches = (item?.researches ?? []).filter((recipe) => core.recipes[recipe] && researchLevel(core.recipes[recipe]!) !== null);
        const used = idx.usedIn.get(id) ?? [];
        return html`<div class="itemhead" data-item="${id}">
            <h2>${itemIcon(ctx, id)}${itemName(names, id)}${itemObtain(ctx, [id])}</h2>
            <span class="id">${id}</span>
            ${item ? html`<span class="meta">${item.file}</span>` : null}
          </div>
          ${section("madeby", t("items.madeBy"), made.length, made.length ? html`<div class="list">${made.map((recipe) => recipeBlockHtml(ctx, recipe, options()))}</div>` : html`<p class="alt">${t("path.raw")}</p>`)}
          ${reads.length ? section("reads", t("items.readTeaches"), reads.length, recipeLinks(reads)) : null}
          ${researches.length ? section("researches", t("items.researchTeaches"), researches.length, recipeLinks(researches)) : null}
          ${used.length ? section("usedin", t("items.usedIn"), used.length, recipeLinks(used)) : null}`;
      };

      const entryHtml = (entry: Entry, current: boolean): Raw => {
        const q = filters.query.trim().toLowerCase();
        const recipe = entry.kind === "recipe" ? core.recipes[entry.id] : null;
        return html`<li>
          <a href="${entry.kind === "recipe" ? recipeHref(core, entry.id) : href("item", entry.id)}" ${current ? html`aria-current="true"` : null}
            ><span class="ename">${entry.kind === "item" ? itemIcon(ctx, entry.id) : null}${highlight(entry.name, q)}${entry.kind === "item" ? itemObtain(ctx, [entry.id]) : null}</span
            >${recipe ? html`<span class="pill">${t(recipe.kind === "build" ? "recipe.kind.build" : "recipe.kind.craft")}</span>` : null}<span class="id">${highlight(entry.id, q)}</span></a
          >
        </li>`;
      };

      const render = (): void => {
        const all = filters.all;
        const own = mine();
        const auto = own ? results.recipes.filter((id) => autoLearned(core.recipes[id] as Recipe, own)).length : null;
        setHtml(
          stats,
          html`<span>${tHtml(all ? "recipes.countAll" : "recipes.count", { n: html`<b data-count="${results.recipes.length}" data-recipes="${results.recipes.join(" ")}">${results.recipes.length}</b>` })}</span
            >${auto === null || !own ? null : html`<span>${tHtml("recipes.autoCount", { n: html`<b>${auto}</b>`, skill: `${skillName(names, own.skill)} ${own.level}` })}</span>`}`,
        );
        const open = view ?? results.entries[0] ?? null;
        setHtml(list, html`${results.entries.slice(0, shown).map((entry) => entryHtml(entry, !!open && open.kind === entry.kind && open.id === entry.id))}`);
        more.hidden = results.entries.length <= shown;
        more.textContent = t("recipes.more", { n: results.entries.length - shown });
        cols.classList.toggle("has-view", !!view);
        const back = view ? html`<a class="back" href="#items">← ${t("nav.items")}</a>` : null;
        if (!open) setHtml(detail, html`<div class="empty">${t("recipes.empty")}</div>`);
        else if (open.kind === "item") setHtml(detail, html`${back}${itemHtml(open.id)}`);
        else if (core.recipes[open.id]) setHtml(detail, html`${back}<div class="list">${recipeBlockHtml(ctx, open.id, options())}</div>`);
        else setHtml(detail, html`${back}<div class="empty">${t("path.notFound")}</div>`);
      };
      const refresh = (): void => {
        results = search(ctx, index, filters);
        render();
      };

      show = (next: Route): void => {
        view = next.view === "item" || next.view === "recipe" ? { kind: next.view, id: next.id ?? "" } : null;
        render();
      };
      const leaveView = (): void => {
        if (!view) return;
        view = null;
        window.history.replaceState(null, "", "#items");
      };
      const onInput = (): void => {
        filters = { query: input.q.value, skill: input.skill.value, level: input.lvl.value, via: input.via.value as Via, all: input.all.checked };
        ctx.store.set("rf", { q: filters.query, skill: filters.skill, lvl: filters.level, via: filters.via, all: filters.all });
        shown = FIRST_SHOWN;
        leaveView();
        refresh();
      };
      const onClick = (event: Event): void => {
        const target = event.target as Element;
        if (target.closest("#more")) {
          shown += MORE_STEP;
          render();
          return;
        }
        const find = target.closest<HTMLElement>("[data-find]");
        if (!find) return;
        input.q.value = find.dataset["find"] ?? "";
        onInput();
        input.q.scrollIntoView({ block: "nearest" });
      };
      root.addEventListener("input", onInput);
      root.addEventListener("click", onClick);
      stop = (): void => {
        root.removeEventListener("input", onInput);
        root.removeEventListener("click", onClick);
      };
      results = search(ctx, index, filters);
      show(route);
    },
    update(route: Route) {
      show?.(route);
      // The chosen thing replaces what was on screen; bring its top into view.
      host?.querySelector("#detail")?.scrollIntoView({ block: "start" });
    },
    unmount() {
      stop?.();
      if (host) host.textContent = "";
      host = null;
      stop = null;
      show = null;
    },
  };
}
