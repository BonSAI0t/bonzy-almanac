// How-to-get markers: v1's six icons (craftable, lootable, forageable, farmable, animals, fishing).
import type { Ctx } from "../app/context";
import { html, raw, type Raw } from "../core/dom";
import type { Key } from "../core/i18n";
import type { Obtain } from "../types/data";

const ORDER: Obtain[] = ["C", "L", "F", "G", "A", "S"];
const LABEL: Record<Obtain, Key> = {
  C: "obtain.craft",
  L: "obtain.loot",
  F: "obtain.forage",
  G: "obtain.farm",
  A: "obtain.animals",
  S: "obtain.fishing",
};
const PATH: Record<Obtain, string> = {
  C: '<path d="M2.5 13.5 8 8M7 3.5l3-1.5 4 4-1.5 3z"/>',
  L: '<path d="M2 5.5h12v8H2zM1.5 3h13v2.5h-13zM6.5 8h3"/>',
  F: '<path d="M3 13C3 6 7 3 13 3c0 6-3 10-10 10zM3 13l6-6"/>',
  G: '<path d="M8 14V7M8 9C8 5 5 4 2.5 4.5 3 7.5 5 9 8 9zM8 7c0-3 2-4.5 5.5-4.5C13.5 5.5 11 7 8 7z"/>',
  A: '<path d="M4 6a1.5 1.5 0 1 1 .1 0M8 4.5a1.5 1.5 0 1 1 .1 0M12 6a1.5 1.5 0 1 1 .1 0M8 8c-2.5 0-4 2.5-4 4s1.5 1.5 4 1.5 4 0 4-1.5S10.5 8 8 8z"/>',
  S: '<path d="M1.5 8c2-3 6-4 9.5 0-3.5 4-7.5 3-9.5 0zM11 8l3.5-2.5v5z"/>',
};

/** The markers for a set of ways, in v1's order; nothing when the set is empty. */
export function obtainIcons(ctx: Ctx, ways: Iterable<Obtain>): Raw | null {
  const have = new Set(ways);
  const shown = ORDER.filter((way) => have.has(way));
  if (!shown.length) return null;
  return html`<span class="obt"
    >${shown.map((way) => {
      const label = ctx.t(LABEL[way]);
      return html`<span class="oi o${way}" role="img" title="${label}" aria-label="${label}"><svg viewBox="0 0 16 16" aria-hidden="true">${raw(PATH[way])}</svg></span>`;
    })}</span
  >`;
}

/** The markers for one item, or for any of several (a tag group, a recipe's outputs). */
export function itemObtain(ctx: Ctx, ids: readonly string[]): Raw | null {
  return obtainIcons(ctx, ids.flatMap((id) => ctx.data.core.items[id]?.obtain ?? []));
}

export function obtainLegend(ctx: Ctx): Raw {
  return html`<p class="olegend"><span>${ctx.t("obtain.legend")}</span> ${ORDER.map((way) => html`<span>${obtainIcons(ctx, [way])} ${ctx.t(LABEL[way])}</span> `)}</p>`;
}
