// Display names for game things, from the language pack (CONVENTIONS.md: game names come from data).
import type { Ctx } from "../app/context";
import type { Key } from "./i18n";
import type { LangPack } from "./data";

const tail = (id: string): string => id.split(".").pop() ?? id;
const spaced = (id: string): string => id.replace(/([a-z])([A-Z])/g, "$1 $2");

export const itemName = (names: LangPack, id: string): string => names.it[id] ?? tail(id);
export const recipeName = (names: LangPack, id: string): string => names.rn[id] ?? id;
export const skillName = (names: LangPack, id: string): string => names.sk[id] ?? id;
export const tagName = (names: LangPack, id: string): string => names.tg[id] ?? id.replace(/^base:/, "");
export const fluidName = (names: LangPack, id: string): string => names.fd[id] ?? spaced(id);
export const fluidCategoryName = (names: LangPack, id: string): string => names.fc[id] ?? spaced(id);
export const flagName = (names: LangPack, id: string): string => names.fl[id] ?? spaced(id);

/** The name of an occupation or trait given as "prof:<id>" or "trait:<id>". */
export function personName(names: LangPack, key: string): string {
  const id = key.slice(key.indexOf(":") + 1);
  return key.startsWith("prof:") ? (names.pf[id] ?? id) : (names.tr[id]?.[0] ?? id);
}

/** A recipe category in the page's language; "" for a recipe with none. */
export function categoryName(ctx: Ctx, category: string): string {
  if (!category) return "";
  const text = ctx.t(`category.${category}` as Key);
  return text === `category.${category}` ? category : text;
}
