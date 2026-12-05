// Building: everything the build menu can place (walls, furniture, workstations, farm and outdoor objects), the
// sister of Items and recipes. A list on the left, the chosen build's recipe on the right (ARCHITECTURE.md, Layout).
import type { Ctx, Page } from "../../app/context";
import type { Route } from "../../app/router";
import { html, qs, setHtml, type Raw } from "../../core/dom";
import { categoryName, skillName } from "../../core/names";
import { recipeIndex, type IndexedRecipe } from "../../core/recipe-index";
import { highlight } from "../../core/text";
import { buildIcon } from "../../widgets/item-icon";
import { recipeBlockHtml, type RecipeBlockOptions } from "../../widgets/recipe-block";
import { nameScore, skillAndViaPass, VIAS, type Via } from "../items/search";

type Filters = { query: string; cat: string; skill: string; level: string; via: Via };

export function buildingsPage(): Page {
  let host: HTMLElement | null = null;
  let stop: (() => void) | null = null;
  let show: ((route: Route) => void) | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx, route: Route) {
      host = root;
      const { t, tHtml, names } = ctx;
      const collate = (a: string, b: string): number => a.localeCompare(b, ctx.lang.html);
      const builds = recipeIndex(ctx).filter((r) => r.recipe.kind === "build");
      const cats = [...new Set(builds.map((r) => r.recipe.cat).filter(Boolean))].sort((a, b) => collate(categoryName(ctx, a), categoryName(ctx, b)));
      const skills = [...new Set(builds.flatMap((r) => [...r.recipe.skills, ...r.recipe.autoLearn.any, ...r.recipe.autoLearn.all].map(([skill]) => skill)))].sort(
        (a, b) => collate(skillName(names, a), skillName(names, b)),
      );
      const stored = ctx.store.get<Partial<Filters>>("bdf", {});
      let filters: Filters = { query: stored.query ?? "", cat: stored.cat ?? "", skill: stored.skill ?? "", level: stored.level ?? "", via: (stored.via ?? "") as Via };
      if (!cats.includes(filters.cat)) filters.cat = "";
      if (!skills.includes(filters.skill)) filters.skill = "";
      let view: string | null = null;
      let results: IndexedRecipe[] = [];

      setHtml(
        root,
        html`<h1>${t("nav.buildings")}</h1>
          <div class="controls items-controls buildings-controls">
            <label for="q"><span>${t("recipes.search")}</span><input id="q" type="search" placeholder="${t("buildings.searchPlaceholder")}" autocomplete="off" value="${filters.query}" /></label>
            <label for="cat"
              ><span>${t("buildings.category")}</span>
              <select id="cat">
                <option value="">${t("buildings.anyCategory")}</option>
                ${cats.map((cat) => html`<option value="${cat}" ${filters.cat === cat ? html`selected` : null}>${categoryName(ctx, cat)}</option>`)}
              </select></label
            >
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
          </div>
          <div class="stats" id="stats"></div>
          <div class="cols" id="cols">
            <div class="listcol"><ul class="entries" id="list"></ul></div>
            <div class="detail" id="detail"></div>
          </div>
          <div class="legend">
            <p>${t("legend.inventive")}</p>
            <p>${tHtml("recipes.researchNoteHtml")}</p>
          </div>`,
      );
      const input = {
        q: qs<HTMLInputElement>(root, "#q"), cat: qs<HTMLSelectElement>(root, "#cat"), skill: qs<HTMLSelectElement>(root, "#skill"),
        lvl: qs<HTMLInputElement>(root, "#lvl"), via: qs<HTMLSelectElement>(root, "#via"),
      };
      const cols = qs(root, "#cols");
      const list = qs(root, "#list");
      const detail = qs(root, "#detail");
      const stats = qs(root, "#stats");

      const options = (): RecipeBlockOptions => ({
        query: filters.query.trim().toLowerCase(),
        mine: filters.skill && filters.level !== "" ? { skill: filters.skill, level: Number(filters.level) } : null,
      });
      const href = (id: string): string => `#building:${encodeURIComponent(id)}`;
      /** "Carpentry 3, Woodwork 2": what the build asks for, short. */
      const needs = (r: IndexedRecipe): string => r.recipe.skills.map(([skill, level]) => `${skillName(names, skill)} ${level}`).join(", ");

      const entryHtml = (r: IndexedRecipe, current: boolean): Raw => {
        const q = filters.query.trim().toLowerCase();
        const cat = categoryName(ctx, r.recipe.cat);
        const skill = needs(r);
        return html`<li>
          <a href="${href(r.id)}" ${current ? html`aria-current="true"` : null}
            ><span class="ename">${buildIcon(ctx, r.id)}${highlight(r.name, q)}</span>${cat ? html`<span class="pill">${cat}</span>` : null}${skill
              ? html`<span class="needs">${skill}</span>`
              : null}<span class="id">${highlight(r.id, q)}</span></a
          >
        </li>`;
      };

      const render = (): void => {
        setHtml(stats, html`<span>${tHtml("buildings.count", { n: html`<b data-count="${results.length}">${results.length}</b>` })}</span>`);
        const open = view ?? results[0]?.id ?? null;
        setHtml(list, html`${results.map((r) => entryHtml(r, r.id === open))}`);
        cols.classList.toggle("has-view", !!view);
        const back = view ? html`<a class="back" href="#buildings">← ${t("nav.buildings")}</a>` : null;
        if (!open) setHtml(detail, html`<div class="empty">${t("buildings.empty")}</div>`);
        else if (ctx.data.core.recipes[open]?.kind === "build") setHtml(detail, html`${back}<div class="list">${recipeBlockHtml(ctx, open, options())}</div>`);
        else setHtml(detail, html`${back}<div class="empty">${t("path.notFound")}</div>`);
      };
      // Search matches by name first; then by category, the two builds the game gives none last.
      const refresh = (): void => {
        const q = filters.query.trim().toLowerCase();
        results = builds
          .filter((r) => (!q || r.hay.includes(q)) && (!filters.cat || r.recipe.cat === filters.cat) && skillAndViaPass(r, filters.skill, filters.via))
          .sort((a, b) => (q ? nameScore(a, q) - nameScore(b, q) : 0) || Number(!a.recipe.cat) - Number(!b.recipe.cat) || collate(categoryName(ctx, a.recipe.cat), categoryName(ctx, b.recipe.cat)) || collate(a.name, b.name) || a.id.localeCompare(b.id));
        render();
      };

      show = (next: Route): void => {
        view = next.view === "building" ? next.id : null;
        render();
      };
      const onInput = (): void => {
        filters = { query: input.q.value, cat: input.cat.value, skill: input.skill.value, level: input.lvl.value, via: input.via.value as Via };
        ctx.store.set("bdf", filters);
        if (view) {
          view = null;
          window.history.replaceState(null, "", "#buildings");
        }
        refresh();
      };
      // A tag in a recipe ("Any hammer") searches Items and recipes for it, as it does there.
      const onClick = (event: Event): void => {
        const find = (event.target as Element).closest<HTMLElement>("[data-find]");
        if (!find) return;
        ctx.store.set("rf", { ...ctx.store.get<Record<string, unknown>>("rf", {}), q: find.dataset["find"] ?? "" });
        window.location.hash = "#items";
      };
      root.addEventListener("input", onInput);
      root.addEventListener("click", onClick);
      stop = (): void => {
        root.removeEventListener("input", onInput);
        root.removeEventListener("click", onClick);
      };
      refresh();
      show(route);
    },
    update(route: Route) {
      show?.(route);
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
