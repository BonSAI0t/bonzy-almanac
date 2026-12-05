// Color theme: follows the system unless the user picks light or dark. Stored as v1 did, in bz_theme.
import type { Store } from "../core/store";

export const THEME_MODES = ["auto", "light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export function readTheme(store: Store): ThemeMode {
  const saved = store.get<string>("theme", "auto");
  return (THEME_MODES as readonly string[]).includes(saved) ? (saved as ThemeMode) : "auto";
}

/** Sets <html data-theme> (absent for auto) and remembers the choice. public/theme-init.js does the same before first paint. */
export function applyTheme(mode: ThemeMode, store: Store): void {
  const root = document.documentElement;
  if (mode === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", mode);
  store.set("theme", mode);
}
