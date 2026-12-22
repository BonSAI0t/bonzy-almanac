// Hash routes (ARCHITECTURE.md, Router): #items, #item:<id>, #recipe:<id>, #buildings, #building:<id>, #path:<id>, #build, #xp, #xp:<skill>, #seasons, #metal,
// #maps (or #maps:<layer>+<layer>:<x>,<y>,<width>; the old #traps, #leather and #greenhouses open it with that layer), #bugs, #bug:<id>, #credits, #suggest, #privacy.

export const PAGE_IDS = ["items", "buildings", "build", "xp", "seasons", "metal", "path", "maps", "bugs", "credits", "suggest", "privacy"] as const;
export type PageId = (typeof PAGE_IDS)[number];

export type Route = {
  page: PageId;
  /** What the page should open: an item, a recipe, a build, a skill, a craft path or a bug, by id. */
  view: "item" | "recipe" | "building" | "skill" | "path" | "bug" | null;
  id: string | null;
  /** The hash this route is written as. Differs from the address when an old or unknown hash was given. */
  hash: string;
};

/** The Maps page's layers (pages/maps LAYERS); each was a page of its own, and its old address opens the map with it. */
const MAP_LAYERS = ["traps", "leather", "greenhouses", "generators", "propane", "zombies", "zombies-default"];

// v1 addresses that moved.
const V1_PAGES: Record<string, PageId> = { recipes: "items" };

const HOME: Route = { page: "items", view: null, id: null, hash: "#items" };

export function parseHash(hash: string): Route {
  const text = hash.replace(/^#/, "");
  const colon = text.indexOf(":");
  const head = colon < 0 ? text : text.slice(0, colon);
  let id: string | null = null;
  if (colon >= 0) {
    try {
      id = decodeURIComponent(text.slice(colon + 1)) || null;
    } catch {
      id = null;
    }
  }
  if (id && (head === "item" || head === "recipe")) {
    return { page: "items", view: head, id, hash: `#${head}:${encodeURIComponent(id)}` };
  }
  if (id && head === "xp") return { page: "xp", view: "skill", id, hash: `#xp:${encodeURIComponent(id)}` };
  if (id && head === "bug") return { page: "bugs", view: "bug", id, hash: `#bug:${encodeURIComponent(id)}` };
  if (id && head === "building") return { page: "buildings", view: "building", id, hash: `#building:${encodeURIComponent(id)}` };
  // The Maps page keeps its layers and view in the address: #maps:traps+leather:<x>,<y>,<width>.
  if (MAP_LAYERS.includes(head)) id = id ? `${head}:${id}` : head;
  if (head === "maps" || MAP_LAYERS.includes(head)) {
    return id ? { page: "maps", view: null, id, hash: `#maps:${encodeURIComponent(id).replace(/%2C/gi, ",").replace(/%2B/gi, "+").replace(/%3A/gi, ":")}` } : { page: "maps", view: null, id: null, hash: "#maps" };
  }
  if (head === "path") return id ? { page: "path", view: "path", id, hash: `#path:${encodeURIComponent(id)}` } : HOME;
  const page = V1_PAGES[head] ?? (PAGE_IDS as readonly string[]).find((p) => p === head);
  if (!page || colon >= 0) return HOME;
  return { page: page as PageId, view: null, id: null, hash: `#${page}` };
}

export type Router = { current(): Route; stop(): void };

/** Calls onRoute now and on every hash change. An old or unknown hash is rewritten in place, so Back still works. */
export function startRouter(onRoute: (route: Route) => void): Router {
  let route = HOME;
  const apply = (): void => {
    route = parseHash(window.location.hash);
    if (window.location.hash !== route.hash) window.history.replaceState(null, "", route.hash);
    onRoute(route);
  };
  window.addEventListener("hashchange", apply);
  apply();
  return {
    current: () => route,
    stop: () => window.removeEventListener("hashchange", apply),
  };
}
