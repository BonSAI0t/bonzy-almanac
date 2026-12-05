// Growing seasons as a table: one row per crop, one cell per game month. Used by the Growing seasons
// page and, with a build's known seasons, by Build a character.
import type { Ctx } from "../app/context";
import { html, type Raw } from "../core/dom";
import type { Key } from "../core/i18n";
import { highlight, monthNames } from "../core/text";
import type { Crop } from "../types/data";

export type MonthKind = "best" | "sow" | "risk" | "bad" | "out";

const KIND_LABEL: Record<MonthKind, Key> = {
  best: "seasons.legend.best",
  sow: "seasons.legend.sow",
  risk: "seasons.legend.poor",
  bad: "seasons.legend.bad",
  out: "seasons.legend.out",
};
// Best first when a month is chosen.
const RANK: Record<MonthKind, number> = { best: 0, sow: 1, risk: 2, out: 3, bad: 4 };
const LEGEND_ORDER: MonthKind[] = ["best", "sow", "risk", "out", "bad"];

/** What planting in `month` (1 to 12) means for a crop. */
export function monthKind(crop: Crop, month: number): MonthKind {
  if (crop.best.includes(month)) return "best";
  if (crop.risk.includes(month)) return "risk";
  if (crop.sow.includes(month)) return "sow";
  if (crop.bad.includes(month)) return "bad";
  return "out";
}

export type SeasonOptions = {
  /** Season recipe id -> display names of the occupations and traits that start knowing it. */
  known: ReadonlyMap<string, readonly string[]>;
  /** Show every crop, not only the known ones. */
  all: boolean;
  /** Lower-case search text, or "". */
  query: string;
  /** 1 to 12, or 0 for any month. */
  month: number;
  /** With a month chosen, also show crops for which it is a bad month. */
  includeBad: boolean;
  /** The real-world month to outline, 1 to 12. */
  thisMonth: number;
};

type Row = { id: string; crop: Crop; name: string };

/** The crops the options select, in display order. */
export function seasonRows(ctx: Ctx, options: SeasonOptions): Row[] {
  const { names, namesEn, data } = ctx;
  const { query, month } = options;
  const rows: Row[] = [];
  for (const [id, crop] of Object.entries(data.core.crops)) {
    if (!options.all && !options.known.has(crop.recipe)) continue;
    if (month && !crop.sow.includes(month) && !(options.includeBad && crop.bad.includes(month))) continue;
    const name = names.cr[id] ?? id;
    if (query) {
      const things = [crop.produce, ...crop.seeds];
      const haystack = [name, namesEn.cr[id] ?? "", ...things.map((i) => names.it[i] ?? ""), ...things.map((i) => namesEn.it[i] ?? "")];
      if (!haystack.join(" ").toLowerCase().includes(query)) continue;
    }
    rows.push({ id, crop, name });
  }
  const byName = (a: Row, b: Row): number => a.name.localeCompare(b.name, ctx.lang.html);
  rows.sort(month ? (a, b) => RANK[monthKind(a.crop, month)] - RANK[monthKind(b.crop, month)] || byName(a, b) : byName);
  return rows;
}

function rowHtml(ctx: Ctx, row: Row, options: SeasonOptions, months: string[]): Raw {
  const { t, names } = ctx;
  const { crop } = row;
  const chosen = options.month ? monthKind(crop, options.month) : null;
  const how: string[] = [];
  const sources = options.known.get(crop.recipe);
  if (sources?.length) how.push(t("seasons.knownFrom", { x: sources.join(", ") }));
  // An empty seed packet teaches nothing a full one doesn't; v1 left them out too.
  const books = crop.literature.filter((id) => !id.endsWith("_Empty"));
  if (books.length) how.push(t("seasons.learnFrom", { x: books.map((id) => names.it[id] ?? id).join(", ") }));
  return html`<tr data-crop="${row.id}">
    <th scope="row">
      <div class="cropname">
        ${highlight(row.name, options.query)}
        ${chosen ? html`<span class="pill mpill ${chosen}">${months[options.month - 1]}: ${t(KIND_LABEL[chosen])}</span>` : null}
        ${crop.cold ? html`<span class="pill">${t("seasons.coldHardy")}</span>` : null}
      </div>
      ${how.length ? html`<div class="cropsub">${how.join(" · ")}</div>` : null}
    </th>
    ${months.map((month, i) => {
      const kind = monthKind(crop, i + 1);
      const label = `${month}: ${t(KIND_LABEL[kind])}`;
      return html`<td class="m"><i class="mc ${kind}${i + 1 === options.thisMonth ? " now" : ""}" role="img" title="${label}" aria-label="${label}"></i></td>`;
    })}
  </tr>`;
}

/** The whole section: heading with a count, legend, table and note; or a line saying why it is empty. */
export function seasonSectionHtml(ctx: Ctx, options: SeasonOptions): Raw {
  const { t } = ctx;
  const months = monthNames(ctx.lang.html);
  const rows = seasonRows(ctx, options);
  const heading = html`<h2>${t("seasons.title")} <small data-count="${rows.length}">${t(options.all ? "seasons.count" : "seasons.knownCount", { n: rows.length })}</small></h2>`;
  if (!rows.length) {
    const why =
      !options.all && !options.month
        ? t("seasons.noKnowledge")
        : options.month && !options.includeBad && !options.query
          ? t("seasons.noneInMonth", { m: months[options.month - 1] ?? "" })
          : t("seasons.empty");
    return html`<section class="sect">${heading}<p class="note">${why}</p></section>`;
  }
  return html`<section class="sect">
    ${heading}
    <div class="lg">
      ${LEGEND_ORDER.map((kind) => html`<span><i class="mc ${kind}" aria-hidden="true"></i>${t(KIND_LABEL[kind])}</span>`)}
      <span>${t("seasons.legend.thisMonth")}</span>
    </div>
    <div class="seasons">
      <table>
        <thead>
          <tr>
            <th scope="col">${t("seasons.crop")}</th>
            ${months.map((month) => html`<th scope="col" class="m">${month}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${rows.map((row) => rowHtml(ctx, row, options, months))}
        </tbody>
      </table>
    </div>
    <p class="note">${t("seasons.note")}</p>
  </section>`;
}

/** Season recipe id -> who starts knowing it, as [key, display name] pairs; key is "prof:<id>" or "trait:<id>". */
export function seasonSources(ctx: Ctx): Map<string, [string, string][]> {
  const sources = new Map<string, [string, string][]>();
  const add = (recipes: readonly string[], key: string, name: string): void => {
    for (const recipe of recipes) {
      if (!/growing season$/i.test(recipe)) continue;
      const list = sources.get(recipe) ?? [];
      list.push([key, name]);
      sources.set(recipe, list);
    }
  };
  for (const [id, prof] of Object.entries(ctx.data.core.profs)) add(prof.recipes, `prof:${id}`, ctx.names.pf[id] ?? id);
  for (const [id, trait] of Object.entries(ctx.data.core.traits)) add(trait.recipes, `trait:${id}`, ctx.names.tr[id]?.[0] ?? id);
  return sources;
}
