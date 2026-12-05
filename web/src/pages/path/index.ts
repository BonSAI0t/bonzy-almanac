// Craft path: a recipe on the right, everything that goes into it to the left, back to raw materials.
import type { Ctx, Page } from "../../app/context";
import type { Route } from "../../app/router";
import { html, qs, setHtml, type Raw } from "../../core/dom";
import { fluidCategoryName, fluidName, itemName, recipeName, skillName, tagName } from "../../core/names";
import { itemObtain, obtainLegend } from "../../widgets/obtain";
import { itemIcon } from "../../widgets/item-icon";
import { createPopup, type Popup } from "../../widgets/popup";
import { recipeBlockHtml } from "../../widgets/recipe-block";
import { drawEdges, type Edge } from "../../widgets/tree/edges";
import { closure, markBoxes, type Focus } from "../../widgets/tree/highlight";
import { pathRules, type Path, type PathNode } from "./model";

const STACKED = "(max-width: 820px)";
/** The details box lists this many of a box's options, and this many ways to make each. */
const OPTIONS_SHOWN = 12;
const WAYS_SHOWN = 10;
/** A box names this many alternatives before "+n". */
const NAMES_SHOWN = 3;

export function pathPage(): Page {
  // Choices made in the details box ("Use this", "Don't craft it"), kept while the site is open.
  const picks = new Map<string, string>();
  let stop: (() => void) | null = null;
  let show: ((route: Route) => void) | null = null;
  let host: HTMLElement | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx, route: Route) {
      host = root;
      const { t, names, data } = ctx;
      const core = data.core;
      const rules = pathRules(core);
      let recipeId = "";
      let path: Path | null = null;
      let selected: string | null = null;
      let hovered: string | null = null;

      setHtml(
        root,
        html`<div class="ptop"><h1 id="ptitle"></h1><a href="#items" class="btn" id="pathback">${t("nav.items")}</a></div>
          <p class="note" id="pathintro"></p>
          ${obtainLegend(ctx)}
          <p class="pathwarn" id="pathwarn" hidden></p>
          <div class="treewrap" id="pwrap"><svg id="psvg" class="treesvg" aria-hidden="true"></svg><div class="tree ptree" id="ptree"></div></div>`,
      );
      const title = qs(root, "#ptitle");
      const intro = qs(root, "#pathintro");
      const warn = qs(root, "#pathwarn");
      const wrap = qs(root, "#pwrap");
      const tree = qs(root, "#ptree");
      const svg = qs<SVGSVGElement>(root, "#psvg");
      const box = (key: string): HTMLElement | null => [...tree.querySelectorAll<HTMLElement>("[data-pn]")].find((el) => el.dataset["pn"] === key) ?? null;
      const node = (key: string | null): PathNode | null => (key && path?.nodes.get(key)) || null;

      const inputNames = (n: PathNode): string[] => {
        const input = n.input;
        if (!input) return [];
        if (input.kind === "tag") return input.tags.map((tag) => tagName(names, tag));
        if (input.kind === "fluid") return input.fluids.length ? input.fluids.map((id) => fluidName(names, id)) : input.categories.map((id) => fluidCategoryName(names, id));
        return input.ids.map((id) => (id === "*" ? "*" : itemName(names, id)));
      };
      const nodeName = (n: PathNode): string => {
        if (n.kind === "root") return recipeName(names, n.recipe ?? "");
        const all = [...new Set(inputNames(n))]; // variants often share a name
        return all.slice(0, NAMES_SHOWN).join(" / ") + (all.length > NAMES_SHOWN ? ` +${all.length - NAMES_SHOWN}` : "");
      };
      const skillChips = (id: string): Raw[] =>
        (core.recipes[id]?.skills ?? []).filter(([, level]) => level > 0).map(([skill, level]) => html`<span class="sk">${skillName(names, skill)} ${level}</span> `);

      const focus = (): Focus | null => {
        const key = selected ?? hovered;
        if (!key || !path?.nodes.has(key)) return null;
        return { id: key, before: closure(key, (k) => [...(path?.nodes.get(k)?.kids.keys() ?? [])]), after: closure(key, (k) => [...(path?.nodes.get(k)?.parents ?? [])]) };
      };
      const lines = (): void => {
        if (!path || window.matchMedia(STACKED).matches) return svg.replaceChildren();
        const edges: Edge[] = [...path.nodes.values()].flatMap((n) => [...n.kids].map(([kid, tool]) => ({ from: kid, to: n.key, dashed: tool })));
        drawEdges(svg, tree, edges, box, focus());
      };
      const mark = (): void => {
        markBoxes(tree.querySelectorAll<HTMLElement>("[data-pn]"), (el) => el.dataset["pn"] ?? "", focus());
        lines();
      };

      const boxHtml = (n: PathNode): Raw => {
        const made = n.kind === "root" ? null : n.recipe;
        const ways = n.kind === "root" ? 0 : n.options.reduce((sum, item) => sum + rules.makers(item).length, 0);
        const chips = n.recipe ? skillChips(n.recipe) : [];
        return html`<button type="button" class="tn ${n.kind === "root" ? "root" : ""}" data-pn="${n.key}" data-recipe="${n.recipe ?? ""}">
          <span class="tt">${nodeName(n)}${n.kind === "item" || n.kind === "tag" ? itemObtain(ctx, n.options) : null}</span>
          ${n.kind === "fluid" ? html`<span class="tdeps">${t("path.fluid")}</span>` : null}
          ${made ? html`<span class="tdeps">${t("path.via", { x: recipeName(names, made) })}${ways > 1 ? ` · ${t("path.otherWays", { n: ways - 1 })}` : null}</span>` : null}
          ${chips.length ? html`<span class="tm">${chips}</span>` : null}
          ${!n.recipe && n.kind !== "fluid" ? html`<span class="tdeps">${t(n.craftable ? "path.expand" : "path.raw")}</span>` : null}
        </button>`;
      };

      const detail = (n: PathNode): Raw => {
        const options = n.kind === "root" ? [] : n.options;
        const rows = options.slice(0, OPTIONS_SHOWN).map((item) => {
          const ways = rules.waysFor(item);
          return html`<div class="prow">
              <b>${itemIcon(ctx, item)}<a class="cfind" href="#item:${encodeURIComponent(item)}">${itemName(names, item)}</a></b>${itemObtain(ctx, [item])}${ways.length ? null : html` <span class="alt">${t("path.raw")}</span>`}
            </div>
            ${ways.slice(0, WAYS_SHOWN).map((id) => {
              const using = n.recipe === id;
              return html`<div class="prow way" data-way="${id}">
                <span>${recipeName(names, id)}</span>${skillChips(id)}${core.recipes[id]?.learn ? html` <span class="pill">${t("learn.must")}</span>` : null}
                <button type="button" class="pathbtn pick" data-pick="${id}" ${using ? html`disabled` : null}>${t(using ? "path.inUse" : "path.use")}</button>
                <a class="pathbtn" href="#path:${encodeURIComponent(id)}">${t("recipe.pathButton")}</a>
              </div>`;
            })}`;
        });
        return html`<div class="mstep" data-detail="${n.key}">
          <h3>${nodeName(n)}${n.kind === "item" || n.kind === "tag" ? itemObtain(ctx, options) : null}</h3>
          ${n.kind !== "root" && n.recipe && rules.otherSource(options) ? html`<p class="mnote"><button type="button" class="pathbtn pick" data-pick="-">${t("path.dontCraft")}</button></p>` : null}
          ${n.recipe ? html`<div class="list">${recipeBlockHtml(ctx, n.recipe, { query: "", mine: null })}</div>` : null}
          ${rows.length ? html`<p class="mnote ways"><b>${t("path.waysToMake")}</b></p><div class="pdl">${rows}</div>` : null}
        </div>`;
      };

      const popup: Popup = createPopup(root, { dialog: t("metal.details"), close: t("popup.close") }, () => {
        selected = null;
        mark();
      });
      const render = (keepScroll: boolean): void => {
        const recipe = core.recipes[recipeId];
        path = rules.build(recipeId, picks);
        if (!recipe || !path) {
          title.textContent = t("recipe.pathButton");
          intro.textContent = "";
          warn.hidden = true;
          setHtml(tree, html`<p class="note">${t("path.notFound")}</p>`);
          svg.replaceChildren();
          return;
        }
        const name = recipeName(names, recipeId);
        title.textContent = `${t("recipe.pathButton")}: ${name}`;
        const made = path.nodes.get("root")?.options[0];
        intro.textContent = t("path.intro", { x: made ? itemName(names, made) : name });
        warn.hidden = !path.cut;
        warn.textContent = path.cut ? t("path.truncated", { n: path.cut }) : "";
        const all = [...path.nodes.values()];
        const deepest = Math.max(...all.map((n) => n.depth));
        const columns = Array.from({ length: deepest + 1 }, (_, i) => all.filter((n) => n.depth === deepest - i));
        setHtml(tree, html`${columns.map((column) => html`<div class="gcol">${column.map(boxHtml)}</div>`)}`);
        if (selected && !path.nodes.has(selected)) selected = null;
        const open = node(selected);
        if (open) popup.open(detail(open), box(open.key));
        else popup.close();
        mark();
        // The recipe itself is the last column; start there.
        if (!keepScroll) wrap.scrollLeft = wrap.scrollWidth;
      };

      const onClick = (event: Event): void => {
        const target = event.target as Element;
        const pick = target.closest<HTMLElement>(".popup [data-pick]");
        if (pick && selected) {
          picks.set(selected, pick.dataset["pick"] ?? "-");
          return render(true);
        }
        const clicked = target.closest<HTMLElement>("#ptree [data-pn]");
        if (clicked) {
          const key = clicked.dataset["pn"] ?? null;
          hovered = null;
          selected = selected === key ? null : key;
          return render(true);
        }
        if (target.closest(".popup a[href^='#']")) {
          selected = null;
          popup.close();
        }
      };
      const hover = (key: string | null): void => {
        if (selected || key === hovered) return;
        hovered = key;
        mark();
      };
      const onOver = (event: Event): void => {
        const over = (event.target as Element).closest<HTMLElement>("[data-pn]");
        if (over) hover(over.dataset["pn"] ?? null);
      };
      const onOut = (event: MouseEvent): void => {
        if (!(event.relatedTarget as Element | null)?.closest?.("[data-pn]")) hover(null);
      };
      root.addEventListener("click", onClick);
      tree.addEventListener("mouseover", onOver);
      tree.addEventListener("mouseout", onOut);
      window.addEventListener("resize", lines);
      void document.fonts?.ready.then(() => host === root && lines());
      stop = (): void => {
        popup.destroy();
        root.removeEventListener("click", onClick);
        window.removeEventListener("resize", lines);
      };
      show = (next: Route): void => {
        recipeId = next.id ?? "";
        selected = null;
        hovered = null;
        render(false);
        window.scrollTo({ top: 0 });
      };
      show(route);
    },
    update(route: Route) {
      show?.(route);
    },
    unmount() {
      stop?.();
      if (host) host.textContent = "";
      host = null;
      stop = null;
      show = null;
    },
    reset() {
      picks.clear();
    },
  };
}
