// Hand-written content from content/*.json (I18N.md): each text is an object of language code -> string.

export type Localized = { en: string } & Record<string, string>;

/** The text in the given language, or English where that language has none. */
export function localized(text: Localized, code: string): string {
  const own = text[code];
  return typeof own === "string" && own !== "" ? own : text.en;
}
