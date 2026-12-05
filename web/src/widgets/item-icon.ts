// Game icons from the static repo (D7, D16): the texture the game draws for an item or a trait (core.json `icon`),
// shown only when data/icons.json says the static repo has it. Decorative: the name is always beside it.
import type { Ctx } from "../app/context";
import { config } from "../config";
import { html, type Raw } from "../core/dom";

function gameIcon(ctx: Ctx, icon: string | null | undefined, cls: string, size: number): Raw | null {
  if (!icon || !ctx.data.icons.has(icon)) return null;
  const src = `${config.staticBase}icons/${ctx.data.meta.game_build}/${icon}.png`;
  return html`<img class="${cls}" src="${src}" alt="" width="${String(size)}" height="${String(size)}" loading="lazy" decoding="async" />`;
}

export function itemIcon(ctx: Ctx, id: string): Raw | null {
  return gameIcon(ctx, ctx.data.core.items[id]?.icon, "iicon", 20);
}

/** The game draws trait icons at 18 px; shown at that size, crisp. */
export function traitIcon(ctx: Ctx, id: string): Raw | null {
  return gameIcon(ctx, ctx.data.core.traits[id]?.icon, "ticon", 18);
}
