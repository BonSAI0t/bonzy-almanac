// UI strings (I18N.md). English is bundled, so it is always there to fall back on; other languages are fetched.
import en from "../../../i18n/en.json";
import { esc, Raw, raw } from "./dom";

export type Key = keyof typeof en;
export type Strings = Partial<Record<Key, string>>;
export type Vars = Record<string, string | number>;
export type HtmlVars = Record<string, string | number | Raw>;

export type I18n = {
  /** Plain text. Escape it on the way into the page (the html tag does). */
  t(key: Key, vars?: Vars): string;
  /** Safe HTML: the string's own markup is kept only for keys ending "Html"; values are escaped unless raw(). */
  tHtml(key: Key, vars?: HtmlVars): Raw;
  /** Keys this language lacked, answered in English. */
  missing: ReadonlySet<Key>;
};

const ENGLISH: Record<Key, string> = en;
const PLACEHOLDER = /\{(\w+)\}/g;

export function createI18n(strings: Strings | null): I18n {
  const missing = new Set<Key>();
  const lookup = (key: Key): string => {
    const own = strings?.[key];
    if (typeof own === "string" && own !== "") return own;
    if (strings) missing.add(key);
    return ENGLISH[key] ?? key;
  };
  return {
    missing,
    t(key, vars) {
      const text = lookup(key);
      if (!vars) return text;
      return text.replace(PLACEHOLDER, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
    },
    tHtml(key, vars) {
      const text = lookup(key);
      const template = key.endsWith("Html") ? text : esc(text);
      if (!vars) return raw(template);
      return raw(
        template.replace(PLACEHOLDER, (whole, name: string) => {
          if (!(name in vars)) return whole;
          const value = vars[name];
          return value instanceof Raw ? value.html : esc(value);
        }),
      );
    },
  };
}
