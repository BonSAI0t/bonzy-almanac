// What a page is given when it is mounted (ARCHITECTURE.md, State).
import type { Data, LangPack } from "../core/data";
import type { I18n } from "../core/i18n";
import type { Lang } from "../core/langs";
import type { Store } from "../core/store";
import type { Live } from "./live";
import type { Route } from "./router";

export type Ctx = I18n & {
  data: Data;
  /** Game names in the current language, with English filling what the game leaves untranslated. */
  names: LangPack;
  /** Game names in English, so a search also finds the English name. */
  namesEn: LangPack;
  lang: Lang;
  store: Store;
  live: Live;
};

export type Page = {
  mount(root: HTMLElement, ctx: Ctx, route: Route): void;
  unmount(): void;
  /** The route changed but the page did not (another item was opened). Without it the page is mounted again. */
  update?(route: Route): void;
  /** Forget filters and choices kept between visits. Called when the logo link resets the site. */
  reset?(): void;
};
