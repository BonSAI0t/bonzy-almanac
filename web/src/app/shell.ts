// The frame around every page: header (logo, name, game build and data date, Twitch, language, theme),
// page links, an error banner, the page root and the footer. Re-mounted whole when the language changes.
import { config } from "../config";
import { indieCreditHtml } from "../widgets/indie-credit";
import { stampHtml } from "./stamp";
import { html, qs, raw, setHtml, type Raw } from "../core/dom";
import { formatDate } from "../core/format";
import type { I18n, Key } from "../core/i18n";
import type { Lang } from "../core/langs";
import type { Store } from "../core/store";
import { PAGE_LABELS } from "../pages";
import type { Meta } from "../types/data";
import { bindLangPicker, langPickerHtml } from "./lang-picker";
import { PAGE_IDS, type Route } from "./router";
import { applyTheme, readTheme, THEME_MODES, type ThemeMode } from "./theme";

export type ShellOptions = {
  i18n: I18n;
  lang: Lang;
  /** Null when the data could not be loaded; the header and footer then leave the data date out. */
  meta: Meta | null;
  store: Store;
  live: boolean;
  /** The public view total, or null to leave the line out. */
  views: string | null;
  onLang(code: string): void;
  /** The logo was clicked: stored filters are already cleared and the address is the start page. */
  onHome(): void;
};

export type Shell = {
  pageRoot: HTMLElement;
  setRoute(route: Route): void;
  setLive(live: boolean): void;
  setViews(views: string | null): void;
  showError(key: Key): void;
  focusLangButton(): void;
  destroy(): void;
};

// Stored filters (v1's, Building's and the bug tracker's) and the build, cleared by the logo link.
const RESET_KEYS = ["rf", "bf", "bdf", "build", "bugsort", "bugfixed"];

const THEME_LABELS: Record<ThemeMode, Key> = { auto: "theme.auto", light: "theme.light", dark: "theme.dark" };

const link = (href: string, text: string): Raw => html`<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

export function mountShell(app: HTMLElement, options: ShellOptions): Shell {
  const { i18n, lang, meta, store } = options;
  const { t, tHtml } = i18n;
  const date = meta ? formatDate(meta.parsed_at, lang.html) : null;
  const theme = readTheme(store);
  const twitch = link(config.twitchUrl, config.twitchLabel);

  document.documentElement.lang = lang.html;
  setHtml(
    app,
    html`<header class="hdr">
        <div class="hdr-bar">
          <a class="home" href="#items" title="${t("shell.home.title")}"
            ><img src="logo/bonzy-book-140.png" alt="${t("shell.home.alt")}" width="40" height="40"
          /></a>
          <div class="brand">
            <p class="site-name">${config.siteName}</p>
            ${meta && date ? html`<p class="databuild"><span class="id">${meta.game_build}</span> · ${date}</p>` : null}
          </div>
          ${stampHtml(t("shell.stamp"))}
          <div class="hdr-tools">
            <a class="twitch" href="${config.twitchUrl}" target="_blank" rel="noopener">
              <span class="dot" aria-hidden="true"></span><span class="twitch-name">${config.twitchLabel}</span
              ><span class="twitch-short">${config.twitchShortLabel}</span><span class="live-lbl" hidden>${t("twitch.live")}</span>
            </a>
            ${langPickerHtml(lang, t("lang.label"))}
            <div class="theme" role="group" aria-label="${t("theme.label")}">
              ${THEME_MODES.map(
                (mode) =>
                  html`<button type="button" data-mode="${mode}" aria-pressed="${String(mode === theme)}">${t(THEME_LABELS[mode])}</button>`,
              )}
            </div>
          </div>
        </div>
        <nav class="tabs" aria-label="${t("nav.label")}">
          ${PAGE_IDS.map((id) => html`<a href="#${id}" data-page="${id}" ${id === "path" || id === "privacy" || id === "leather" || id === "greenhouses" ? raw("hidden") : null}>${t(id === "traps" ? "nav.maps" : PAGE_LABELS[id])}</a>`)}
        </nav>
      </header>
      <p class="banner" role="alert" hidden></p>
      <main class="page" id="page" tabindex="-1"></main>
      <footer class="foot">
        ${date ? html`<p>${t("shell.tagline", { date })}</p>` : null}
        <p>${tHtml("footer.aiHtml")}</p>
        ${lang.code === "en" ? null : html`<p>${t("footer.translate")}</p>`}
        <p>${tHtml("footer.made", { link: twitch })}</p>
        <p>${tHtml("footer.license", { mit: html`<a href="${config.mitUrl}" rel="noopener">${t("footer.mit")}</a>` })}</p>
        ${indieCreditHtml("indiecredit")}
        <p class="views" hidden></p>
        <p class="build">${tHtml("footer.build", { n: __BUILD__.n, id: __BUILD__.full === "dev" ? __BUILD__.id : html`<a href="${config.repoUrl}/commit/${__BUILD__.full}" rel="noopener"><code>${__BUILD__.id}</code></a>` })}</p>
        <p class="privacylink"><a href="#privacy">${t("nav.privacy")}</a></p>
      </footer>`,
  );

  const twitchLink = qs<HTMLAnchorElement>(app, ".twitch");
  const themeGroup = qs(app, ".theme");
  const home = qs<HTMLAnchorElement>(app, ".home");
  const banner = qs(app, ".banner");

  const setLive = (live: boolean): void => {
    qs(twitchLink, ".dot").classList.toggle("live", live);
    qs(twitchLink, ".live-lbl").hidden = !live;
    twitchLink.title = t(live ? "twitch.liveNow" : "twitch.offline");
  };
  setLive(options.live);

  const viewsLine = qs(app, ".foot .views");
  const setViews = (views: string | null): void => {
    viewsLine.hidden = views === null;
    viewsLine.textContent = views === null ? "" : t("footer.views", { n: views });
  };
  setViews(options.views);

  const onTheme = (event: Event): void => {
    const mode = (event.target as Element).closest<HTMLElement>("[data-mode]")?.dataset.mode as ThemeMode | undefined;
    if (!mode) return;
    applyTheme(mode, store);
    themeGroup.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.mode === mode)));
  };
  const onHome = (event: Event): void => {
    event.preventDefault();
    RESET_KEYS.forEach((key) => store.remove(key));
    if (window.location.hash !== "#items") window.history.pushState(null, "", "#items");
    window.scrollTo({ top: 0 });
    options.onHome();
  };
  themeGroup.addEventListener("click", onTheme);
  home.addEventListener("click", onHome);
  const unbindLang = bindLangPicker(app, options.onLang);

  return {
    pageRoot: qs(app, "#page"),
    setRoute(route) {
      app.querySelectorAll<HTMLAnchorElement>(".tabs a").forEach((a) => {
        // The trap, leather and greenhouse maps share one tab, Maps (the pages switch between them).
        const page = route.page === "leather" || route.page === "greenhouses" ? "traps" : route.page;
        if (a.dataset.page === page) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
        // The craft path link appears once a path has been opened, and keeps pointing at it.
        if (a.dataset.page === "path" && route.view === "path") {
          a.hidden = false;
          a.setAttribute("href", route.hash);
        }
      });
    },
    setLive,
    setViews,
    showError(key) {
      banner.textContent = t(key);
      banner.hidden = false;
    },
    focusLangButton() {
      qs<HTMLButtonElement>(app, ".langbtn").focus();
    },
    destroy() {
      themeGroup.removeEventListener("click", onTheme);
      home.removeEventListener("click", onHome);
      unbindLang();
    },
  };
}
