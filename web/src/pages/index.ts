// The page table: route -> page module, and the label each page has in the navigation.
import type { Page } from "../app/context";
import type { PageId } from "../app/router";
import type { Key } from "../core/i18n";
import { bugsPage } from "./bugs";
import { buildPage } from "./build";
import { buildingsPage } from "./buildings";
import { creditsPage } from "./credits";
import { greenhousesPage } from "./greenhouses";
import { itemsPage } from "./items";
import { leatherPage } from "./leather";
import { metalPage } from "./metal";
import { pathPage } from "./path";
import { privacyPage } from "./privacy";
import { seasonsPage } from "./seasons";
import { suggestPage } from "./suggest";
import { trapsPage } from "./traps";
import { xpPage } from "./xp";

export const PAGE_LABELS: Record<PageId, Key> = {
  items: "nav.items",
  buildings: "nav.buildings",
  build: "nav.build",
  xp: "nav.xp",
  seasons: "nav.seasons",
  metal: "nav.metal",
  path: "nav.path",
  traps: "nav.traps",
  leather: "nav.leather",
  greenhouses: "nav.greenhouses",
  bugs: "nav.bugs",
  credits: "nav.credits",
  suggest: "nav.suggest",
  privacy: "nav.privacy",
};

export const PAGES: Record<PageId, Page> = {
  items: itemsPage(),
  buildings: buildingsPage(),
  build: buildPage(),
  xp: xpPage(),
  seasons: seasonsPage(),
  metal: metalPage(),
  path: pathPage(),
  traps: trapsPage(),
  leather: leatherPage(),
  greenhouses: greenhousesPage(),
  bugs: bugsPage(),
  credits: creditsPage(),
  suggest: suggestPage(),
  privacy: privacyPage(),
};
