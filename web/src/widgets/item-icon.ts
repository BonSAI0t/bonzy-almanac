// An item's own icon, from the static repo (D7, D16): the texture the game draws for it (core.json `icon`),
// shown only when data/icons.json says the static repo has it. Decorative: the item's name is always beside it.
import type { Ctx } from "../app/context";
import { config } from "../config";
import { html, type Raw } from "../core/dom";

export function itemIcon(ctx: Ctx, id: string): Raw | null {
  const icon = ctx.data.core.items[id]?.icon;
  if (!icon || !ctx.data.icons.has(icon)) return null;
  const src = `${config.staticBase}icons/${ctx.data.meta.game_build}/${icon}.png`;
  return html`<img class="iicon" src="${src}" alt="" width="20" height="20" loading="lazy" decoding="async" />`;
}
