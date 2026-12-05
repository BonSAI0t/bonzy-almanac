// The 28 languages: v1's codes and native names (I18N.md, Languages). `html` is the BCP 47 tag for <html lang> and Intl.

export type Lang = { code: string; name: string; html: string };

export const LANGS: readonly Lang[] = [
  { code: "en", name: "English", html: "en-US" },
  { code: "ar", name: "Español (Argentina)", html: "es-AR" },
  { code: "ca", name: "Català", html: "ca" },
  { code: "ch", name: "繁體中文", html: "zh-Hant" },
  { code: "cn", name: "简体中文", html: "zh-Hans" },
  { code: "cs", name: "Čeština", html: "cs" },
  { code: "da", name: "Dansk", html: "da" },
  { code: "de", name: "Deutsch", html: "de" },
  { code: "es", name: "Español", html: "es" },
  { code: "es-cl", name: "Español (Chile)", html: "es-CL" },
  { code: "es-mx", name: "Español (México)", html: "es-MX" },
  { code: "fi", name: "Suomi", html: "fi" },
  { code: "fr", name: "Français", html: "fr" },
  { code: "hu", name: "Magyar", html: "hu" },
  { code: "id", name: "Bahasa Indonesia", html: "id" },
  { code: "it", name: "Italiano", html: "it" },
  { code: "jp", name: "日本語", html: "ja" },
  { code: "ko", name: "한국어", html: "ko" },
  { code: "nl", name: "Nederlands", html: "nl" },
  { code: "no", name: "Norsk", html: "nb" },
  { code: "pl", name: "Polski", html: "pl" },
  { code: "pt", name: "Português", html: "pt-PT" },
  { code: "ptbr", name: "Português (Brasil)", html: "pt-BR" },
  { code: "ro", name: "Română", html: "ro" },
  { code: "ru", name: "Русский", html: "ru" },
  { code: "th", name: "ไทย", html: "th" },
  { code: "tr", name: "Türkçe", html: "tr" },
  { code: "ua", name: "Українська", html: "uk" },
];

export const ENGLISH: Lang = LANGS[0] as Lang;

export function langByCode(code: string | null | undefined): Lang | null {
  return LANGS.find((l) => l.code === code) ?? null;
}

// Browser language tags whose site code is not simply the tag's first part.
const BROWSER_TAGS: Record<string, string> = {
  "es-ar": "ar",
  "es-cl": "es-cl",
  "es-mx": "es-mx",
  "zh-tw": "ch",
  "zh-hk": "ch",
  "zh-hant": "ch",
  zh: "cn",
  ja: "jp",
  nb: "no",
  nn: "no",
  "pt-br": "ptbr",
  uk: "ua",
};

/** The saved choice if there is one, else the first browser language the site has, else English. */
export function detectLang(saved: string | null, browserLanguages: readonly string[]): Lang {
  const stored = langByCode(saved);
  if (stored) return stored;
  for (const tag of browserLanguages) {
    const full = tag.toLowerCase();
    const base = full.split("-")[0] ?? full;
    const match = langByCode(BROWSER_TAGS[full]) ?? langByCode(BROWSER_TAGS[base]) ?? langByCode(base);
    if (match) return match;
  }
  return ENGLISH;
}
