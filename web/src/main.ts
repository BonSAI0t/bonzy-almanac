// Boot: load data and the language, mount the shell, start the router. The only module with side effects.
import type { Ctx, Page } from "./app/context";
import { startLive } from "./app/live";
import { countPage, fetchViews, startCounting } from "./app/views";
import { parseHash, startRouter, type Route, type Router } from "./app/router";
import { mountShell, type Shell } from "./app/shell";
import { applyTheme, readTheme } from "./app/theme";
import { config } from "./config";
import { loadData, loadLangPack, loadStrings, SchemaError, withEnglish, type Data, type LangPack } from "./core/data";
import { createI18n, type I18n, type Key } from "./core/i18n";
import { detectLang, ENGLISH, langByCode, type Lang } from "./core/langs";
import { browserStorage, createStore } from "./core/store";
import { PAGE_LABELS, PAGES } from "./pages";

type Language = { lang: Lang; i18n: I18n; names: LangPack | null; namesEn: LangPack | null };

/** Strings and game names for one language. A language that fails to load falls back to English, as v1 did. */
async function loadLanguage(lang: Lang): Promise<Language> {
  const namesEn = await loadLangPack(ENGLISH.code).catch(() => null);
  const english = (): Language => ({ lang: ENGLISH, i18n: createI18n(null), names: namesEn, namesEn });
  if (lang.code === ENGLISH.code || !namesEn) return english();
  try {
    const [strings, own] = await Promise.all([loadStrings(lang.code), loadLangPack(lang.code)]);
    return { lang, i18n: createI18n(strings), names: withEnglish(namesEn, own), namesEn };
  } catch (error) {
    console.warn(`language ${lang.code} could not be loaded; showing English`, error);
    return english();
  }
}

async function boot(app: HTMLElement): Promise<void> {
  const store = createStore(browserStorage());
  applyTheme(readTheme(store), store);

  let data: Data | null = null;
  let dataError: Key | null = null;
  let language: Language;
  let shell: Shell | null = null;
  let router: Router | null = null;
  let page: Page | null = null;
  const live = startLive(config.twitchLogin, config.liveCheckMs);
  let views: string | null = null;

  const show = (route: Route, fresh = true): void => {
    if (!fresh && shell && page?.update && page === PAGES[route.page]) {
      shell.setRoute(route);
      page.update(route);
      return;
    }
    page?.unmount();
    page = null;
    if (!shell) return;
    shell.setRoute(route);
    document.title = `${language.i18n.t(PAGE_LABELS[route.page])} · ${config.siteName}`;
    if (data && language.names && language.namesEn) {
      const ctx: Ctx = { ...language.i18n, data, names: language.names, namesEn: language.namesEn, lang: language.lang, store, live };
      page = PAGES[route.page];
      page.mount(shell.pageRoot, ctx, route);
    }
    // Keys this language lacks show in English; the attribute makes that visible to tests (I18N.md).
    const missing = [...language.i18n.missing];
    if (missing.length) document.documentElement.setAttribute("data-i18n-missing", missing.join(" "));
    else document.documentElement.removeAttribute("data-i18n-missing");
  };

  const render = (): void => {
    shell?.destroy();
    shell = mountShell(app, {
      i18n: language.i18n,
      lang: language.lang,
      meta: data?.meta ?? null,
      store,
      live: live.isLive(config.twitchLogin),
      views,
      onLang: (code) => void setLang(code),
      onHome: () => {
        Object.values(PAGES).forEach((p) => p.reset?.());
        show(parseHash(window.location.hash));
      },
    });
    if (dataError) shell.showError(dataError);
    else if (!language.names) shell.showError("shell.error.load");
    if (router) show(router.current());
  };

  const setLang = async (code: string): Promise<void> => {
    const lang = langByCode(code);
    if (!lang) return;
    language = await loadLanguage(lang);
    store.set("lang", language.lang.code);
    render();
    shell?.focusLangButton();
  };

  const saved = store.get<string | null>("lang", null);
  const wanted = detectLang(saved, navigator.languages ?? [navigator.language]);
  const [loadedData, loadedLanguage] = await Promise.all([
    loadData().catch((error: unknown) => {
      console.error(error);
      dataError = error instanceof SchemaError ? "shell.error.schema" : "shell.error.load";
      return null;
    }),
    loadLanguage(wanted),
  ]);
  data = loadedData;
  language = loadedLanguage;

  render();
  router = startRouter((route) => {
    show(route, false);
    countPage(route.hash);
  });
  startCounting();
  void fetchViews().then((total) => {
    views = total;
    shell?.setViews(total);
  });
  live.subscribe(() => shell?.setLive(live.isLive(config.twitchLogin)));
}

const app = document.getElementById("app");
if (app) void boot(app);
