// The Maps page: things placed in the world's map files (traps, leather rugs, greenhouses, generators, propane), each kind a layer that
// can be turned on and off, as dots on a grid of world squares and a list; and per-cell values (the zombie
// population), as shaded squares under the dots. The game's map lies under the dots when
// its tiles load (map-layer.ts), but the page works as data alone (D7). The layers on and the view are kept in the
// address (#maps:<layer>+<layer>:<x>,<y>,<width>; either part left out when it is the default), so a link opens
// the same thing.
import type { Ctx, Page } from "../app/context";
import type { Route } from "../app/router";
import { config } from "../config";
import { loadMap } from "../core/data";
import { html, qs, raw, setHtml, type Raw } from "../core/dom";
import type { Key } from "../core/i18n";
import { itemName } from "../core/names";
import { mapLayer, nearPlace } from "../pages/traps/map-layer";
import type { MapData } from "../types/data";
import { indieCreditHtml } from "./indie-credit";
import { createPopup, type Popup } from "./popup";

/** Grid lines every this many squares, when the view is wider than FINE_BELOW squares; else every FINE. */
const COARSE = 1000;
const FINE = 100;
const FINE_BELOW = 3000;
const PAD = 400;
const MIN_WIDTH = 120;
/** Dots closer than this many screen pixels to a press are all "here". */
const NEAR_PX = 12;
const SVG = "http://www.w3.org/2000/svg";
type View = { x: number; y: number; w: number };

/** One thing on the map: the world square of its north corner, its floor and item (or group, for a greenhouse),
 *  its size in tiles (a rug of 4 or 9; 1 for a trap or a greenhouse's middle square), whether the lab
 *  photographed it, a greenhouse's floor squares, and a cell's value (its zombies). */
export type MapPoint = { x: number; y: number; z: number; item: string; tiles: number; photo: boolean; squares?: number; n?: number };

/** One kind of thing on the map. */
export type MapLayer = {
  /** Its name in the address. */
  id: string;
  /** Each point is a square area of `tiles` squares (a map cell), drawn shaded under the dots in its own color
   *  whatever else is on, and chosen by pressing inside it when no dot is near. Such a layer starts off. */
  cells?: boolean;
  load: () => Promise<{ photos: string | null; points: MapPoint[] }>;
  /** Photos are at <staticBase><photoDir>/<photos>/<x>_<y>_<z>.jpg. */
  photoDir: string;
  /** The color class of an item (t-<color>, tokens.css), used when the layer is the only one on; with several
   *  on, each layer has one color (t-layer-<id>). */
  color: (item: string) => string;
  /** A point's name when it is not an item (a greenhouse, a barbecue); without it, or when it gives null, the name
   *  is the item's, linked to its page. */
  name?: (point: MapPoint, t: Ctx["t"], lang: string) => string | null;
  /** The filter chips shown when the layer is the only one on: by item when absent; else each item's group and
   *  the group's label (the leather map's animals), sorted by label, or by group id when `ordered`. */
  groups?: { of: (item: string) => string; label: (group: string, t: Ctx["t"], lang: string) => string; ordered?: boolean };
  keys: {
    /** label: the layer's button; intro, more and leftOut: its notes. The rest are used when it is the only one on. */
    label: Key; intro: Key; more?: Key; leftOut?: Key; all: Key; count: Key; name: Key;
    search: Key; here: Key; photoAlt: Key; photoNote: Key;
  };
};

/** "<x>,<y>,<width>" -> a view, or null. */
export function parseView(id: string | null): View | null {
  const parts = (id ?? "").split(",").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [x, y, w] = parts as [number, number, number];
  return { x, y, w };
}

/** A map id ("traps+leather:1200,7000,800", either part optional) -> the layers named (none when the id names
 *  none it knows) and the view (null for the whole map). */
export function parseMapId(id: string | null, layers: readonly string[]): { on: string[]; view: View | null } {
  let on: string[] = [];
  let view: View | null = null;
  for (const part of (id ?? "").split(":")) {
    const asked = parseView(part);
    if (asked) view = asked;
    else {
      const names = part.split("+");
      on = layers.filter((layer) => names.includes(layer));
    }
  }
  return { on, view };
}

export function pointMapPage(layers: MapLayer[]): Page {
  const ids = layers.map((layer) => layer.id);
  let type = "";
  let query = "";
  /** Whether the list beside the map is hidden, so the map takes the full width; kept like the filters. */
  let noList = false;
  /** The layers last on, kept like the filters: the Maps tab (#maps, no layers named) opens them again. */
  let lastOn: string[] | null = null;
  let stop: (() => void) | null = null;
  let goTo: ((route: Route) => void) | null = null;
  let host: HTMLElement | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx, route: Route) {
      host = root;
      const { t, names } = ctx;
      setHtml(root, html`<h1>${t("nav.maps")}</h1><p class="note" id="mapintro">${t("maps.intro")}</p><div id="trapbody"></div>`);
      const body = qs(root, "#trapbody");
      let cleanup: (() => void) | null = null;
      stop = (): void => cleanup?.();
      // A route that arrives before the data is kept until it is there. The address is read too: the page
      // rewrites it as the view moves, so after a language switch it is newer than the router's route.
      const here = /^#maps:(.+)$/.exec(window.location.hash)?.[1];
      let pending: Route = here ? { ...route, id: decodeURIComponent(here) } : route;
      goTo = (next: Route): void => {
        pending = next;
      };

      type Loaded = { photos: string | null; points: MapPoint[] } | null;
      const show = (loaded: Loaded[], map: MapData | null): void => {
        type Trap = MapPoint & { layer: number };
        const all: Trap[] = loaded.flatMap((data, layer) => (data ? data.points.map((point) => ({ ...point, layer })) : []));
        const failed = layers.filter((_, i) => !loaded[i]).map((layer) => layer.id);
        const ready = ids.filter((id) => !failed.includes(id));
        const layerOf = (trap: Trap): MapLayer => layers[trap.layer] as MapLayer;
        /** The layers on when none are named: all but the cell layers. */
        const defaults = ready.filter((id) => !layers.find((l) => l.id === id)?.cells);
        /** The layers a route asks for: those it names, else the ones last on, else the defaults. */
        const wanted = (next: Route): string[] => {
          const named = parseMapId(next.id, ready).on;
          const kept = (lastOn ?? []).filter((id) => ready.includes(id));
          return named.length ? named : kept.length ? kept : defaults;
        };
        let on: string[] = wanted(pending);
        lastOn = on;
        /** The layer on, when only one is: its own colors, filters and words are used. */
        const single = (): MapLayer | null => (on.length === 1 ? (layers.find((layer) => layer.id === on[0]) ?? null) : null);
        const groupOf = (trap: Trap): string => layerOf(trap).groups?.of(trap.item) ?? trap.item;
        const colorOf = (trap: Trap): string => (single() || layerOf(trap).cells ? layerOf(trap).color(trap.item) : `layer-${layerOf(trap).id}`);
        /** The middle of a thing, in world squares: a 3 by 3 rug's is 1.5 squares in from its north corner. */
        const mid = (trap: Trap): [number, number] => {
          const half = Math.sqrt(trap.tiles) / 2;
          return [trap.x + half, trap.y + half];
        };
        const near = all.map((trap) => (map ? nearPlace(map, ...mid(trap)) : ""));
        const own = (trap: Trap): string | null => layerOf(trap).name?.(trap, t, ctx.lang.html) ?? null;
        const name = (trap: Trap): string => own(trap) ?? itemName(names, trap.item);
        /** The name, linked to the item's page when it is an item. */
        const linked = (trap: Trap): Raw => (own(trap) !== null ? html`${name(trap)}` : html`<a href="#item:${encodeURIComponent(trap.item)}">${name(trap)}</a>`);
        /** The lab's in-game photo of a spot, in the static repo (SCHEMA.md). */
        const photo = (trap: Trap): string | null => {
          const photos = loaded[trap.layer]?.photos;
          return trap.photo && photos ? `${config.staticBase}${layerOf(trap).photoDir}/${photos}/${trap.x}_${trap.y}_${trap.z}.jpg` : null;
        };
        // The world shown: the hand-made map when there is one, else every thing with a margin, on whole grid lines.
        const lo = (values: number[]): number => Math.floor((Math.min(...values) - PAD) / COARSE) * COARSE;
        const hi = (values: number[]): number => Math.ceil((Math.max(...values) + PAD) / COARSE) * COARSE;
        const [x0, x1] = map ? [0, map.extent.x] : [lo(all.map((trap) => trap.x)), hi(all.map((trap) => trap.x))];
        const [y0, y1] = map ? [0, map.extent.y] : [lo(all.map((trap) => trap.y)), hi(all.map((trap) => trap.y))];
        const ratio = (y1 - y0) / (x1 - x0);
        const full: View = { x: x0, y: y0, w: x1 - x0 };
        let view = full;
        let selected: number[] = [];

        setHtml(
          body,
          html`<div class="trapbar maplayers" id="maplayers" role="group" aria-label="${t("maps.layers")}">
              ${layers.map((layer) => {
                const n = all.filter((trap) => layerOf(trap) === layer).length;
                return html`<button type="button" class="chipbtn" data-layer="${layer.id}" aria-pressed="false" ${failed.includes(layer.id) ? raw("disabled") : null}><span class="sw t-layer-${layer.id}" aria-hidden="true"></span>${t(layer.keys.label)} <b>${n}</b></button>`;
              })}
            </div>
            ${failed.length ? html`<p class="note" id="traperror">${t("shell.error.load")}</p>` : null}
            <div id="mapnotes"></div>
            <div class="trapbar" id="traptypes"></div>
            <div class="trapcols${noList ? " nolist" : ""}">
              <div class="trapmap">
                <div class="trapzoom">
                  <button type="button" id="trapin" aria-label="${t("traps.zoomIn")}" title="${t("traps.zoomIn")} (+)">+</button>
                  <button type="button" id="trapout" aria-label="${t("traps.zoomOut")}" title="${t("traps.zoomOut")} (−)">−</button>
                  <button type="button" id="trapfit" title="${t("traps.fit")} (0)">${t("traps.fit")}</button>
                  <button type="button" id="traplistbtn" aria-controls="traplist" aria-expanded="${String(!noList)}">${t(noList ? "maps.showList" : "maps.hideList")}</button>
                </div>
                <div class="trapframe">
                  <svg id="trapsvg" class="${map ? "hasmap" : ""}" tabindex="0" role="img" aria-label="${t("maps.mapHelp")}" style="aspect-ratio: ${String(1 / ratio)}"
                    ><g id="maptiles"></g><g id="trapgrid"></g><g id="maplabels"></g><g id="trapdots"></g
                  ></svg>
                  <span class="trapxy" id="trapxy" aria-hidden="true"></span>
                </div>
                ${map ? indieCreditHtml("mapcredit", "mapcredit") : null}
                <div class="trapsel" id="trapsel" aria-live="polite"></div>
              </div>
              <div class="traplist" id="traplist">
                <div class="traphead">
                  <input type="search" id="trapq" />
                  <span class="trapcount" id="trapcount"></span>
                </div>
                <table>
                  <thead><tr><th id="trapnamecol"></th>${map ? html`<th>${t("traps.near")}</th>` : null}<th>${t("traps.square")}</th><th>${t("traps.floor")}</th></tr></thead>
                  <tbody id="traprows"></tbody>
                </table>
              </div>
            </div>`,
        );
        const svg = qs<SVGSVGElement>(body, "#trapsvg");
        const grid = qs<SVGGElement>(svg, "#trapgrid");
        const dots = qs<SVGGElement>(svg, "#trapdots");
        const layer = map ? mapLayer(qs<SVGGElement>(svg, "#maptiles"), qs<SVGGElement>(svg, "#maplabels"), map, `${config.staticBase}map/tiles/${map.game_build}/`) : null;
        const rows = qs(body, "#traprows");
        const caption = qs(body, "#trapsel");
        const readout = qs(body, "#trapxy");
        const search = qs<HTMLInputElement>(body, "#trapq");
        search.value = query;
        const matches = (i: number): boolean => {
          const trap = all[i] as Trap;
          if (!on.includes(layerOf(trap).id)) return false;
          if (type && groupOf(trap) !== type) return false;
          const q = query.trim().toLowerCase();
          return !q || `${name(trap)} ${near[i]} ${trap.x},${trap.y} ${trap.x}, ${trap.y}`.toLowerCase().includes(q);
        };
        // With place names the list goes by place, then name, then square; without, in the data's order.
        // Cells come after the dots, the most populous first.
        const order = all.map((_, i) => i);
        const isCell = (trap: Trap): boolean => Boolean(layerOf(trap).cells);
        if (map) {
          const by = (a: number, b: number): number => {
            const [ta, tb] = [all[a] as Trap, all[b] as Trap];
            if (isCell(ta) || isCell(tb)) return Number(isCell(ta)) - Number(isCell(tb)) || (tb.n ?? 0) - (ta.n ?? 0) || ta.y - tb.y || ta.x - tb.x;
            return (near[a] ?? "").localeCompare(near[b] ?? "", ctx.lang.html) || name(ta).localeCompare(name(tb), ctx.lang.html) || ta.y - tb.y || ta.x - tb.x;
          };
          order.sort(by);
        }
        const shown = (): number[] => order.filter(matches);
        /** A word of the layer on when there is only one, else the page's own. */
        const word = (pick: (keys: MapLayer["keys"]) => Key, own: Key): Key => {
          const one = single();
          return one ? pick(one.keys) : own;
        };

        /** The layer buttons, the notes of the layers on, and the filters of the layer on when only one is. */
        const controls = (): void => {
          body.querySelectorAll<HTMLElement>("#maplayers [data-layer]").forEach((b) => b.setAttribute("aria-pressed", String(on.includes(b.dataset["layer"] ?? ""))));
          const one = single();
          setHtml(
            qs(body, "#mapnotes"),
            html`${layers
              .filter((l) => on.includes(l.id))
              .map(
                (l) => html`<details class="mapnote" data-layer="${l.id}" ${one ? raw("open") : null}><summary>${t(l.keys.label)}</summary>
                  <p class="note">${t(l.keys.intro)}</p>${l.keys.more ? html`<p class="note">${t(l.keys.more)}</p>` : null}${l.keys.leftOut ? html`<p class="note">${t(l.keys.leftOut)}</p>` : null}</details>`,
              )}`,
          );
          const members = all.filter((trap) => one && layerOf(trap) === one);
          const label = (group: string): string => (one?.groups ? one.groups.label(group, t, ctx.lang.html) : itemName(names, group));
          const types = [...new Set(members.map(groupOf))].sort((a, b) => (one?.groups?.ordered ? a.localeCompare(b) : label(a).localeCompare(label(b), ctx.lang.html)));
          if (!types.includes(type)) type = "";
          setHtml(
            qs(body, "#traptypes"),
            html`${one
              ? ["", ...types].map((id) => {
                  const these = members.filter((trap) => groupOf(trap) === id);
                  return html`<button type="button" class="chipbtn" data-type="${id}" aria-pressed="${String(id === type)}">${id ? html`<span class="sw t-${one.color((these[0] as Trap).item)}" aria-hidden="true"></span>` : null}${id ? label(id) : t(one.keys.all)} <b>${id ? these.length : members.length}</b></button>`;
                })
              : null}`,
          );
          qs(body, "#traptypes").hidden = !one;
          qs(body, "#trapnamecol").textContent = t(word((k) => k.name, "maps.name"));
          search.placeholder = t(word((k) => k.search, "maps.search"));
          search.setAttribute("aria-label", search.placeholder);
        };

        /** Squares one screen pixel covers. From the SVG's own transform, which allows for letterboxing
         *  when the map is capped by the window's height. */
        const perPixel = (): number => {
          const m = svg.getScreenCTM();
          return m && m.a > 0 ? 1 / m.a : view.w / (svg.getBoundingClientRect().width || 1);
        };
        const clamp = (v: View): View => {
          const w = Math.min(full.w, Math.max(MIN_WIDTH, v.w));
          return { w, x: Math.min(x1 - w, Math.max(x0, v.x)), y: Math.min(y1 - w * ratio, Math.max(y0, v.y)) };
        };
        /** Writes the layers and the view into the address without a new history entry (replaceState fires no hashchange). */
        const remember = (): void => {
          if (host !== root) return;
          const parts = [on.join("+") === defaults.join("+") ? "" : on.join("+"), view.w >= full.w ? "" : `${Math.round(view.x)},${Math.round(view.y)},${Math.round(view.w)}`].filter(Boolean);
          const hash = parts.length ? `#maps:${parts.join(":")}` : "#maps";
          if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
        };
        const el = (tag: string, attrs: Record<string, string | number>, text?: string): SVGElement => {
          const node = document.createElementNS(SVG, tag);
          for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
          if (text !== undefined) node.textContent = text;
          return node;
        };
        const draw = (): void => {
          const { x, y, w } = view;
          const h = w * ratio;
          svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
          const step = w > FINE_BELOW ? COARSE : FINE;
          const parts: SVGElement[] = [];
          layer?.draw({ x, y, w, h }, perPixel());
          const font = w * 0.022;
          // About eight numbers along the top, whatever the zoom.
          const every = step * Math.max(1, Math.ceil(w / step / 8));
          for (let gx = Math.ceil(x / step) * step; gx <= x + w; gx += step) {
            parts.push(el("line", { x1: gx, y1: y, x2: gx, y2: y + h, class: "grid" }));
            if (gx % every === 0 && gx > x + font * 3 && gx < x + w - font * 2) {
              parts.push(el("text", { x: gx, y: y + font * 1.2, "font-size": font, "text-anchor": "middle", class: "tick" }, String(gx)));
            }
          }
          for (let gy = Math.ceil(y / step) * step; gy <= y + h; gy += step) {
            parts.push(el("line", { x1: x, y1: gy, x2: x + w, y2: gy, class: "grid" }));
            if (gy % every === 0 && gy > y + font * 2) parts.push(el("text", { x: x + font * 0.3, y: gy - font * 0.3, "font-size": font, class: "tick" }, String(gy)));
          }
          grid.replaceChildren(...parts);
          parts.length = 0;
          const r = w * 0.008;
          // Cells first, under the dots; chosen ones are drawn last, on top.
          const ids = shown();
          const cell = (i: number): boolean => Boolean(layerOf(all[i] as Trap).cells);
          for (const i of [...ids.filter((n) => !selected.includes(n)), ...selected.filter((n) => ids.includes(n))].sort((a, b) => Number(cell(b)) - Number(cell(a)))) {
            const trap = all[i] as Trap;
            const sel = selected.includes(i);
            if (cell(i)) {
              const side = Math.sqrt(trap.tiles);
              parts.push(el("rect", { x: trap.x, y: trap.y, width: side, height: side, class: `cell t-${colorOf(trap)}${sel ? " sel" : ""}`, "data-i": i, "data-layer": layerOf(trap).id }));
              continue;
            }
            const [cx, cy] = mid(trap);
            parts.push(el("circle", { cx, cy, r: sel ? r * 1.6 : r, class: `dot t-${colorOf(trap)}${sel ? " sel" : ""}`, "data-i": i, "data-layer": layerOf(trap).id }));
          }
          dots.replaceChildren(...parts);
          qs<HTMLButtonElement>(body, "#trapin").disabled = view.w <= MIN_WIDTH;
          qs<HTMLButtonElement>(body, "#trapout").disabled = view.w >= full.w;
          qs<HTMLButtonElement>(body, "#trapfit").disabled = view.w >= full.w;
          remember();
        };
        const list = (): void => {
          const ids = shown();
          qs(body, "#trapcount").textContent = t(word((k) => k.count, "maps.count"), { n: ids.length });
          setHtml(
            rows,
            html`${ids.map((i): Raw => {
              const trap = all[i] as Trap;
              const sel = selected.includes(i);
              return html`<tr data-i="${i}" data-layer="${layerOf(trap).id}" class="${sel ? "sel" : ""}">
                <td><button type="button" class="trapname" aria-pressed="${String(sel)}"><span class="sw t-${colorOf(trap)}" aria-hidden="true"></span>${name(trap)}</button></td>
                ${map ? html`<td class="near">${near[i]}</td>` : null}<td class="num">${trap.x}, ${trap.y}</td><td class="num">${isCell(trap) ? "" : trap.z}</td>
              </tr>`;
            })}`,
          );
          body.querySelectorAll<HTMLElement>("#traptypes [data-type]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset["type"] ?? "") === type)));
        };
        /** "N here": the layer's own words when every one is of one layer, else the page's. */
        const hereKey = (ids: number[]): Key => {
          const kinds = new Set(ids.map((i) => (all[i] as Trap).layer));
          return kinds.size === 1 ? (layers[[...kinds][0] as number] as MapLayer).keys.here : "maps.here";
        };
        const describe = (ids: number[]): void => {
          if (!ids.length) {
            caption.textContent = "";
            return;
          }
          setHtml(
            caption,
            html`${ids.length > 1 ? html`<b>${t(hereKey(ids), { n: ids.length })}</b>` : null}
              <ul>
                ${ids.map((i) => {
                  const trap = all[i] as Trap;
                  return html`<li><span class="sw t-${colorOf(trap)}" aria-hidden="true"></span>${linked(trap)}${near[i] ? ` · ${t("traps.nearPlace", { x: near[i] as string })}` : ""} · ${t("traps.square")} ${trap.x}, ${trap.y}${isCell(trap) ? "" : ` · ${t("traps.floor")} ${trap.z}`}</li>`;
                })}
              </ul>`,
          );
        };
        /** The chosen things over the page: one photo at a time, and the things there to switch between. */
        const popup: Popup = createPopup(body, { dialog: t("metal.details"), close: t("popup.close") }, () => opener?.focus({ preventScroll: true }));
        popup.element.classList.add("trappop");
        let opener: HTMLElement | SVGElement | null = null;
        const showPopup = (ids: number[], active: number): void => {
          const trap = all[active] as Trap;
          const src = photo(trap);
          const keys = layerOf(trap).keys;
          popup.open(
            html`<h3><span class="sw t-${colorOf(trap)}" aria-hidden="true"></span>${linked(trap)}</h3>
              <p class="trapwhere">${[near[active] ? t("traps.nearPlace", { x: near[active] as string }) : "", `${t("traps.square")} ${trap.x}, ${trap.y}`, isCell(trap) ? "" : `${t("traps.floor")} ${trap.z}`].filter(Boolean).join(" · ")}</p>
              ${ids.length > 1
                ? html`<div class="trappick" role="group" aria-label="${t(hereKey(ids), { n: ids.length })}"><b>${t(hereKey(ids), { n: ids.length })}</b>${ids.map((i) => {
                    const other = all[i] as Trap;
                    return html`<button type="button" class="chipbtn" data-pick="${i}" aria-pressed="${String(i === active)}"><span class="sw t-${colorOf(other)}" aria-hidden="true"></span>${name(other)} ${other.x}, ${other.y}</button>`;
                  })}</div>`
                : null}
              ${src
                ? html`<figure class="trapphoto"><a href="${src}" target="_blank" rel="noopener"><img src="${src}" width="1280" height="720" alt="${t(keys.photoAlt, { x: name(trap) })}" /></a></figure><p class="note trapphotonote">${t(keys.photoNote)}</p>`
                : null}`,
            null,
          );
          // A photo that does not load (the static repo is offline or not yet pushed) is left out.
          popup.element.querySelector("img")?.addEventListener("error", (event) => (event.target as Element).closest("figure")?.remove(), { once: true });
        };
        popup.element.addEventListener("click", (event) => {
          const target = event.target as Element;
          const pick = target.closest<HTMLElement>("[data-pick]");
          if (pick) showPopup(selected, Number(pick.dataset["pick"]));
          else if (target.closest("a[href^='#']")) popup.close();
        });
        /** Chooses things. From the list the zoomed map moves to the first one; from the map the list scrolls to it. */
        const select = (ids: number[], from: "map" | "list"): void => {
          selected = ids;
          const first = ids.length ? (all[ids[0] as number] as Trap) : null;
          if (first && from === "list" && view.w < full.w) view = clamp({ w: view.w, x: first.x - view.w / 2, y: first.y - (view.w * ratio) / 2 });
          describe(ids);
          if (ids.length) {
            opener = from === "map" ? svg : (rows.querySelector<HTMLElement>(`tr[data-i="${ids[0]}"] button`) ?? svg);
            showPopup(ids, ids[0] as number);
          } else popup.close();
          let scrolled = false;
          rows.querySelectorAll<HTMLElement>("tr").forEach((row) => {
            const sel = ids.includes(Number(row.dataset["i"]));
            row.classList.toggle("sel", sel);
            row.querySelector("button")?.setAttribute("aria-pressed", String(sel));
            if (sel && from === "map" && !scrolled) {
              row.scrollIntoView({ block: "nearest" });
              scrolled = true;
            }
          });
          draw();
        };
        /** Turns layers on: the filters start over, and only the chosen things still shown stay chosen. */
        const setLayers = (next: string[]): void => {
          const want = ready.filter((id) => next.includes(id));
          if (!want.length || want.join("+") === on.join("+")) return;
          on = want;
          lastOn = on;
          type = "";
          controls();
          list();
          selected = selected.filter(matches);
          describe(selected);
          if (!selected.length) popup.close();
          draw();
        };
        /** The world square under a point of the screen. */
        const world = (clientX: number, clientY: number): [number, number] => {
          const m = svg.getScreenCTM();
          if (!m) return [view.x, view.y];
          const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
          return [p.x, p.y];
        };
        /** Zooms by `factor`, keeping the world square at (cx, cy) where it is on screen. */
        const zoomAt = (factor: number, cx: number, cy: number): void => {
          const w = Math.min(full.w, Math.max(MIN_WIDTH, view.w * factor));
          const k = w / view.w;
          view = clamp({ w, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k });
          draw();
        };
        /** Zooms on the chosen thing, or on the middle of the view. */
        const zoom = (factor: number): void => {
          const trap = selected.length ? (all[selected[0] as number] as Trap) : null;
          if (trap) {
            const w = Math.min(full.w, Math.max(MIN_WIDTH, view.w * factor));
            view = clamp({ w, x: trap.x - w / 2, y: trap.y - (w * ratio) / 2 });
            draw();
          } else zoomAt(factor, view.x + view.w / 2, view.y + (view.w * ratio) / 2);
        };
        const pan = (dx: number, dy: number): void => {
          view = clamp({ ...view, x: view.x + dx, y: view.y + dy });
          draw();
        };
        const whole = (): void => {
          view = full;
          draw();
        };

        // Dragging moves the map; a press that does not move picks the things under it.
        let drag: { px: number; py: number; view: View; moved: boolean } | null = null;
        const onDown = (event: PointerEvent): void => {
          if (event.button === 0) drag = { px: event.clientX, py: event.clientY, view, moved: false };
        };
        const onMove = (event: PointerEvent): void => {
          if (event.target instanceof Element && svg.contains(event.target)) {
            const [wx, wy] = world(event.clientX, event.clientY);
            readout.textContent = `x ${Math.floor(wx)}  y ${Math.floor(wy)}`;
          }
          if (!drag) return;
          const [dx, dy] = [event.clientX - drag.px, event.clientY - drag.py];
          if (!drag.moved && Math.hypot(dx, dy) < 4) return;
          drag.moved = true;
          svg.classList.add("dragging");
          const scale = perPixel();
          view = clamp({ w: drag.view.w, x: drag.view.x - dx * scale, y: drag.view.y - dy * scale });
          draw();
        };
        const onUp = (event: PointerEvent): void => {
          const was = drag;
          drag = null;
          svg.classList.remove("dragging");
          // A press began on the map (pointerdown is listened to there), so it counts even if a redraw
          // replaced the dot under the pointer before it was released.
          if (!was || was.moved) return;
          const px = perPixel();
          const [wx, wy] = world(event.clientX, event.clientY);
          const ids = shown();
          const dotsHere = ids.filter((i) => {
            const trap = all[i] as Trap;
            if (layerOf(trap).cells) return false;
            const [cx, cy] = mid(trap);
            return Math.hypot(cx - wx, cy - wy) <= NEAR_PX * px;
          });
          // With no dot near, the cells the press is in.
          const cellsHere = ids.filter((i) => {
            const trap = all[i] as Trap;
            const side = Math.sqrt(trap.tiles);
            return Boolean(layerOf(trap).cells) && wx >= trap.x && wx < trap.x + side && wy >= trap.y && wy < trap.y + side;
          });
          select(dotsHere.length ? dotsHere : cellsHere, "map");
        };
        const onLeave = (): void => {
          readout.textContent = "";
        };
        const onWheel = (event: WheelEvent): void => {
          event.preventDefault();
          const [wx, wy] = world(event.clientX, event.clientY);
          const dy = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
          zoomAt(Math.pow(1.0018, dy), wx, wy);
        };
        const onDouble = (event: MouseEvent): void => {
          const [wx, wy] = world(event.clientX, event.clientY);
          zoomAt(event.shiftKey ? 2 : 0.5, wx, wy);
        };
        const onKey = (event: KeyboardEvent): void => {
          const move = view.w / 8;
          const keys: Record<string, () => void> = {
            "+": () => zoom(0.5),
            "=": () => zoom(0.5),
            "-": () => zoom(2),
            "0": whole,
            ArrowLeft: () => pan(-move, 0),
            ArrowRight: () => pan(move, 0),
            ArrowUp: () => pan(0, -move),
            ArrowDown: () => pan(0, move),
            Escape: () => select([], "map"),
          };
          const act = keys[event.key];
          if (act) {
            event.preventDefault();
            act();
          }
        };
        const onClick = (event: Event): void => {
          const target = event.target as Element;
          const toggle = target.closest<HTMLElement>("#maplayers [data-layer]");
          if (toggle) {
            const id = toggle.dataset["layer"] ?? "";
            setLayers(on.includes(id) ? on.filter((other) => other !== id) : [...on, id]);
            return;
          }
          const chip = target.closest<HTMLElement>("#traptypes [data-type]");
          if (chip) {
            type = chip.dataset["type"] ?? "";
            const keep = selected.filter(matches);
            list();
            select(keep, "list");
            return;
          }
          const row = target.closest<HTMLElement>("#traprows tr");
          if (row) {
            const i = Number(row.dataset["i"]);
            select(selected.length === 1 && selected[0] === i ? [] : [i], "list");
            return;
          }
          if (target.closest("#trapin")) zoom(0.5);
          else if (target.closest("#trapout")) zoom(2);
          else if (target.closest("#trapfit")) whole();
          else if (target.closest("#traplistbtn")) {
            noList = !noList;
            qs(body, ".trapcols").classList.toggle("nolist", noList);
            const btn = qs(body, "#traplistbtn");
            btn.setAttribute("aria-expanded", String(!noList));
            btn.textContent = t(noList ? "maps.showList" : "maps.hideList");
            draw();
          }
        };
        const onSearch = (): void => {
          query = search.value;
          const keep = selected.filter(matches);
          list();
          select(keep, "list");
        };
        svg.addEventListener("pointerdown", onDown);
        svg.addEventListener("pointerleave", onLeave);
        svg.addEventListener("wheel", onWheel, { passive: false });
        svg.addEventListener("dblclick", onDouble);
        svg.addEventListener("keydown", onKey);
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        body.addEventListener("click", onClick);
        search.addEventListener("input", onSearch);
        // The detail level and label sizes depend on the map's width on screen, known only after layout.
        const resized = new ResizeObserver(() => draw());
        resized.observe(svg);
        cleanup = (): void => {
          popup.destroy();
          resized.disconnect();
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        goTo = (next: Route): void => {
          const asked = parseMapId(next.id, ready);
          const want = wanted(next);
          if (want.join("+") !== on.join("+")) {
            on = want;
            lastOn = on;
            type = "";
            selected = [];
            describe([]);
            popup.close();
          }
          view = asked.view ? clamp(asked.view) : full;
          controls();
          list();
          draw();
        };
        goTo(pending);
      };

      // The map data is optional: without it the things are drawn on the grid alone. A layer whose data fails
      // to load is left out and said so; if every one fails, the page says only that.
      Promise.all([...layers.map((l) => l.load().catch(() => null)), loadMap().catch(() => null)]).then((results) => {
        if (host !== root) return;
        const loaded = results.slice(0, layers.length) as Loaded[];
        if (loaded.every((data) => !data)) setHtml(body, html`<p class="note" id="traperror">${t("shell.error.load")}</p>`);
        else show(loaded, results[layers.length] as MapData | null);
      });
    },
    update(route: Route) {
      goTo?.(route);
    },
    unmount() {
      stop?.();
      if (host) host.textContent = "";
      host = null;
      stop = null;
      goTo = null;
    },
    reset() {
      type = "";
      query = "";
      lastOn = null;
    },
  };
}
