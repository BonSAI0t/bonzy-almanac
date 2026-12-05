// Growing seasons: every crop's planting months, filtered by search, game month and who knows the season.
import type { Ctx, Page } from "../../app/context";
import { html, qs, setHtml } from "../../core/dom";
import { monthNames } from "../../core/text";
import { seasonSectionHtml, seasonSources } from "../../widgets/season-table";

type Filters = { query: string; month: number; includeBad: boolean; who: string };
const NO_FILTERS: Filters = { query: "", month: 0, includeBad: false, who: "" };

export function seasonsPage(): Page {
  // Kept between visits to the page, as v1's form fields were; lost on reload.
  let filters: Filters = { ...NO_FILTERS };
  let host: HTMLElement | null = null;
  let onInput: (() => void) | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx) {
      host = root;
      const { t } = ctx;
      const sources = seasonSources(ctx);
      // An occupation and a trait can share a display name (Herbalist); they are one choice, as in v1.
      const people = new Map<string, string>();
      sources.forEach((list) => list.forEach(([key, name]) => people.set(key, name)));
      const seen = new Set<string>();
      const who = [...people]
        .sort((a, b) => a[1].localeCompare(b[1], ctx.lang.html) || a[0].localeCompare(b[0]))
        .filter(([, name]) => !seen.has(name) && seen.add(name));
      if (!people.has(filters.who)) filters.who = "";

      setHtml(
        root,
        html`<h1>${t("nav.seasons")}</h1>
          <div class="controls seasons-controls">
            <label for="sq"
              ><span>${t("seasons.search")}</span
              ><input id="sq" type="search" placeholder="${t("seasons.searchPlaceholder")}" autocomplete="off" value="${filters.query}"
            /></label>
            <div class="lbl">
              <span class="lblrow"
                ><label for="sm">${t("seasons.month")}</label
                ><label class="check mini" for="sbad"><input id="sbad" type="checkbox" ${filters.includeBad ? html`checked` : null} /> <span>${t("seasons.includeBad")}</span></label></span
              >
              <select id="sm">
                <option value="0">${t("seasons.anyMonth")}</option>
                ${monthNames(ctx.lang.html).map((name, i) => html`<option value="${i + 1}" ${filters.month === i + 1 ? html`selected` : null}>${name}</option>`)}
              </select>
            </div>
            <label for="sk"
              ><span>${t("seasons.knownBy")}</span>
              <select id="sk">
                <option value="">${t("seasons.anyone")}</option>
                ${who.map(([key, name]) => html`<option value="${key}" ${filters.who === key ? html`selected` : null}>${name}</option>`)}
              </select>
            </label>
          </div>
          <div id="seasonout"></div>`,
      );

      const search = qs<HTMLInputElement>(root, "#sq");
      const month = qs<HTMLSelectElement>(root, "#sm");
      const bad = qs<HTMLInputElement>(root, "#sbad");
      const knownBy = qs<HTMLSelectElement>(root, "#sk");
      const out = qs(root, "#seasonout");

      const render = (): void => {
        const known = new Map<string, string[]>();
        sources.forEach((list, recipe) => {
          const chosen = people.get(filters.who);
          const names = [...new Set(list.map(([, name]) => name))].filter((name) => !chosen || name === chosen);
          if (names.length) known.set(recipe, names);
        });
        setHtml(
          out,
          seasonSectionHtml(ctx, {
            known,
            all: !filters.who,
            query: filters.query.trim().toLowerCase(),
            month: filters.month,
            includeBad: filters.includeBad,
            thisMonth: new Date().getMonth() + 1,
          }),
        );
      };
      onInput = (): void => {
        filters = { query: search.value, month: Number(month.value) || 0, includeBad: bad.checked, who: knownBy.value };
        render();
      };
      root.addEventListener("input", onInput);
      render();
    },
    unmount() {
      if (host && onInput) host.removeEventListener("input", onInput);
      if (host) host.textContent = "";
      host = null;
      onInput = null;
    },
    reset() {
      filters = { ...NO_FILTERS };
    },
  };
}
