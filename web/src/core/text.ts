// Small text helpers for search boxes.
import { esc, raw, type Raw } from "./dom";

/** The text with the first match of the (lower-case) query wrapped in <mark>. */
export function highlight(text: string, query: string): Raw {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return raw(esc(text));
  return raw(`${esc(text.slice(0, at))}<mark>${esc(text.slice(at, at + query.length))}</mark>${esc(text.slice(at + query.length))}`);
}

/** Short month names, January first, in the given language. */
export function monthNames(htmlLang: string): string[] {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat(htmlLang, { month: "short" });
  } catch {
    format = new Intl.DateTimeFormat("en-US", { month: "short" });
  }
  return Array.from({ length: 12 }, (_, i) => format.format(new Date(2026, i, 15)));
}
