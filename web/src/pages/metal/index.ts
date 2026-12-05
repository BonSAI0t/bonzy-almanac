// Metalworking path: Retanaru's tech tree as gates (columns) of steps, with lines for what each step needs.
import metal from "../../../../content/metal.json";
import type { Ctx, Page } from "../../app/context";
import { localized, type Localized } from "../../core/content";
import { html, qs, setHtml, type Raw } from "../../core/dom";
import { formatDate } from "../../core/format";
import { recipeHref } from "../../core/links";
import { recipeName, skillName } from "../../core/names";
import { recipeIndex } from "../../core/recipe-index";
import { highlight } from "../../core/text";
import { createPopup, type Popup } from "../../widgets/popup";
import { recipeBlockHtml } from "../../widgets/recipe-block";
import { drawEdges, type Edge } from "../../widgets/tree/edges";
import { closure, markBoxes, type Focus } from "../../widgets/tree/highlight";

type Node = {
  id: string;
  gate: number;
  needs: string[];
  recipes: string[];
  /** Shown in place of the recipes' own craft levels; [] shows none. A level may be a range ("0–4"). */
  skills?: [string, string | number][];
  noLearn?: boolean;
  title: Localized;
  note?: Localized;
  loot?: Localized;
  changed?: Localized;
};
type Gate = { title: Localized; goal: Localized; blocker: Localized };
type Blocker = { problem: Localized; workaround?: Localized };
type Link = { href: string; label: string };
const CONTENT = metal as unknown as { source: { name: string; video: Link; links: Link[] }; gates: Gate[]; nodes: Node[]; blockers: Blocker[] };

/** Below this width the gates stack and no lines are drawn (tokens.css, breakpoints). */
const STACKED = "(max-width: 820px)";

export function metalPage(): Page {
  let query = "";
  let stop: (() => void) | null = null;
  let host: HTMLElement | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx) {
      host = root;
      const { t, tHtml, names, data } = ctx;
      const code = ctx.lang.code;
      const text = (value: Localized | undefined): string => (value ? localized(value, code) : "");
      const nodes = CONTENT.nodes;
      const byId = new Map(nodes.map((node) => [node.id, node]));
      const unlocks = new Map<string, string[]>(nodes.map((node) => [node.id, []]));
      nodes.forEach((node) => node.needs.forEach((need) => unlocks.get(need)?.push(node.id)));
      const edges: Edge[] = nodes.flatMap((node) => node.needs.map((need) => ({ from: need, to: node.id, sameColumn: byId.get(need)?.gate === node.gate })));
      const focusOn = (id: string): Focus => ({ id, before: closure(id, (x) => byId.get(x)?.needs ?? []), after: closure(id, (x) => unlocks.get(x) ?? []) });
      const hay = new Map(recipeIndex(ctx).map((r) => [r.id, r.hay]));
      const recipes = (node: Node) => node.recipes.map((id) => data.core.recipes[id]).filter((r) => !!r);
      /** The tile's recipes that are builds, each opened on the Building page. */
      const builds = (node: Node): string[] => node.recipes.filter((id) => data.core.recipes[id]?.kind === "build");
      const link = (l: Link): Raw => html`<a href="${l.href}" target="_blank" rel="noopener">${l.label}</a>`;
      let selected: string | null = null;
      let hovered: string | null = null;

      setHtml(
        root,
        html`<h1>${t("nav.metal")}</h1>
          <div class="mhead">
            <p class="note" id="mtintro">
              ${tHtml("metal.introHtml", {
                date: formatDate(data.meta.parsed_at, ctx.lang.html),
                video: link(CONTENT.source.video),
                links: html`${CONTENT.source.links.map((l, i) => html`${i ? " · " : null}${link(l)}`)}`,
              })}
            </p>
            <div class="mtools">
              <label class="lbl" for="mq"><span>${t("metal.filter")}</span><input id="mq" type="search" placeholder="${t("metal.filterPlaceholder")}" autocomplete="off" value="${query}" /></label>
              <details class="blk">
                <summary><b>${t("metal.blockers")}</b></summary>
                <ol id="blockers">
                  ${CONTENT.blockers.map((b) => html`<li>${text(b.problem)}${b.workaround ? html` <span class="st">${t("metal.workaround", { x: text(b.workaround) })}</span>` : null}</li>`)}
                </ol>
              </details>
            </div>
          </div>
          <p class="scrollhint" id="scrollhint" hidden>${t("metal.scrollHint")}</p>
          <div class="treewrap" id="treewrap"><svg id="treesvg" class="treesvg" aria-hidden="true"></svg><div class="tree" id="tree"></div></div>`,
      );
      const tree = qs(root, "#tree");
      const wrap = qs(root, "#treewrap");
      const svg = qs<SVGSVGElement>(root, "#treesvg");
      const hint = qs(root, "#scrollhint");
      const search = qs<HTMLInputElement>(root, "#mq");
      const box = (id: string): HTMLElement | null => tree.querySelector<HTMLElement>(`[data-node="${id}"]`);
      const boxes = (): HTMLElement[] => [...tree.querySelectorAll<HTMLElement>("[data-node]")];
      const stacked = (): boolean => window.matchMedia(STACKED).matches;

      const lines = (): void => {
        const id = selected ?? hovered;
        if (stacked()) svg.replaceChildren();
        else drawEdges(svg, tree, edges, box, id ? focusOn(id) : null);
        hint.hidden = stacked() || wrap.scrollWidth <= wrap.clientWidth + 4 || wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 4;
      };
      const mark = (): void => {
        const id = selected ?? hovered;
        markBoxes(boxes(), (el) => el.dataset["node"] ?? "", id ? focusOn(id) : null);
        lines();
      };

      const nodeSkills = (node: Node): Raw | null => {
        if (node.skills?.length) return html`<span class="sk">${node.skills.map(([skill, level]) => `${skillName(names, skill)} ${level}`).join(` ${t("common.or")} `)}</span>`;
        if (node.skills) return null;
        const lowest = new Map<string, number>();
        for (const recipe of recipes(node)) for (const [skill, level] of recipe.skills) if (level > 0) lowest.set(skill, Math.min(lowest.get(skill) ?? 99, level));
        return lowest.size ? html`${[...lowest].map(([skill, level]) => html`<span class="sk">${skillName(names, skill)} ${level}</span> `)}` : null;
      };
      const render = (): void => {
        const q = query.trim().toLowerCase();
        const matches = (node: Node): boolean =>
          !q ||
          [text(node.title), node.title.en, text(node.note), text(node.changed), text(node.loot), ...node.recipes.map((id) => hay.get(id) ?? "")].join(" ").toLowerCase().includes(q);
        setHtml(
          tree,
          html`${CONTENT.gates.map(
            (gate, i) =>
              html`<div class="gcol" data-gate="${i}">
                <div class="ghead">
                  <span class="mnum">${i + 1}</span>
                  <div>
                    <b>${text(gate.title)}</b>
                    <p>${text(gate.goal)}</p>
                    <p class="gblk"><b>${t("metal.blockerLabel")}</b> ${text(gate.blocker)}</p>
                  </div>
                </div>
                ${nodes
                  .filter((node) => node.gate === i)
                  .map((node) => {
                    const skills = nodeSkills(node);
                    const learn = !node.noLearn && recipes(node).some((r) => r.learn);
                    return html`<button type="button" class="tn ${matches(node) ? "" : "dim"}" data-node="${node.id}" data-needs="${node.needs.join(" ")}">
                      <span class="tt">${highlight(text(node.title), q)}</span>
                      ${skills || node.recipes.length
                        ? html`<span class="tm"
                            >${skills ?? html`<span class="sk met">${t("metal.noSkill")}</span>`}${learn ? html` <span class="pill">${t("metal.badge.mustLearn")}</span>` : null}${node.loot
                              ? html` <span class="pill ok">${t("metal.badge.lootable")}</span>`
                              : null}${node.changed ? html` <span class="pill no">${t("metal.badge.changed")}</span>` : null}</span
                          >`
                        : null}
                      ${node.needs.length ? html`<span class="tdeps">${t("metal.needs", { x: node.needs.map((need) => text(byId.get(need)?.title)).join(", ") })}</span>` : null}
                    </button>`;
                  })}
              </div>`,
          )}`,
        );
        mark();
      };

      const jump = (ids: readonly string[]): Raw => html`${ids.map((id, i) => html`${i ? ", " : null}<a href="#metal" data-go="${id}">${text(byId.get(id)?.title)}</a>`)}`;
      const detail = (node: Node): Raw =>
        html`<div class="mstep" data-detail="${node.id}">
          <h3>${text(node.title)}</h3>
          ${node.note ? html`<p class="mnote">${text(node.note)}</p>` : null}
          ${node.loot ? html`<p class="mnote"><b>${t("metal.lootShortcut")}</b> ${text(node.loot)}</p>` : null}
          ${node.changed ? html`<p class="mchg"><b>${t("metal.changedSince")}</b> ${text(node.changed)}</p>` : null}
          ${node.needs.length ? html`<p class="mnote needs"><b>${t("metal.needsHeading")}</b> ${jump(node.needs)}</p>` : null}
          ${unlocks.get(node.id)?.length ? html`<p class="mnote unlocks"><b>${t("metal.unlocks")}</b> ${jump(unlocks.get(node.id) ?? [])}</p>` : null}
          ${builds(node).length
            ? html`<p class="mnote tobuild"><b>${t("nav.buildings")}:</b> ${builds(node).map((id, i) => html`${i ? ", " : null}<a href="${recipeHref(data.core, id)}">${recipeName(ctx.names, id)}</a>`)}</p>`
            : null}
          <div class="list">${node.recipes.map((id) => recipeBlockHtml(ctx, id, { query: "", mine: null }))}</div>
        </div>`;

      const popup: Popup = createPopup(root, { dialog: t("metal.details"), close: t("popup.close") }, () => {
        selected = null;
        mark();
      });
      const select = (id: string | null): void => {
        const node = id ? byId.get(id) : null;
        hovered = null;
        if (!node || selected === node.id) {
          selected = null;
          popup.close();
        } else {
          selected = node.id;
          popup.open(detail(node), box(node.id));
        }
        mark();
      };

      const onClick = (event: Event): void => {
        const target = event.target as Element;
        const node = target.closest<HTMLElement>("#tree [data-node]");
        if (node) return select(node.dataset["node"] ?? null);
        const go = target.closest<HTMLElement>("[data-go]");
        if (go) {
          event.preventDefault();
          selected = null;
          select(go.dataset["go"] ?? null);
          box(go.dataset["go"] ?? "")?.scrollIntoView({ block: "nearest", inline: "center" });
          return;
        }
        // Links inside the box leave the page; the box must not stay behind.
        if (target.closest(".popup a[href^='#']")) popup.close();
      };
      const hover = (id: string | null): void => {
        if (selected || id === hovered) return;
        hovered = id;
        mark();
      };
      const onOver = (event: Event): void => {
        const node = (event.target as Element).closest<HTMLElement>("[data-node]");
        if (node) hover(node.dataset["node"] ?? null);
      };
      const onOut = (event: MouseEvent): void => {
        if (!(event.relatedTarget as Element | null)?.closest?.("[data-node]")) hover(null);
      };
      const onFocusIn = (event: Event): void => {
        const node = (event.target as Element).closest<HTMLElement>("[data-node]");
        if (node?.matches(":focus-visible")) hover(node.dataset["node"] ?? null);
      };
      const onFocusOut = (): void => hover(null);
      const onInput = (): void => {
        query = search.value;
        render();
      };
      root.addEventListener("click", onClick);
      tree.addEventListener("mouseover", onOver);
      tree.addEventListener("mouseout", onOut);
      tree.addEventListener("focusin", onFocusIn);
      tree.addEventListener("focusout", onFocusOut);
      search.addEventListener("input", onInput);
      wrap.addEventListener("scroll", lines);
      window.addEventListener("resize", lines);
      // Fonts and images settle after the first paint and move the boxes.
      void document.fonts?.ready.then(() => host === root && lines());
      stop = (): void => {
        popup.destroy();
        root.removeEventListener("click", onClick);
        window.removeEventListener("resize", lines);
      };
      render();
    },
    unmount() {
      stop?.();
      if (host) host.textContent = "";
      host = null;
      stop = null;
    },
    reset() {
      query = "";
    },
  };
}
