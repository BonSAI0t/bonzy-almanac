// Experience: how each skill earns XP. The skills in the game's groups on the left; the chosen skill on the right:
// the ways to earn it (content/xp.json, read from the game's code), recipes that award it, skill books, XP per
// level, and what multiplies XP (ARCHITECTURE.md, Experience).
import content from "../../../../content/xp.json";
import type { Ctx, Page } from "../../app/context";
import type { Route } from "../../app/router";
import { localized, type Localized } from "../../core/content";
import { html, qs, setHtml, type Raw } from "../../core/dom";
import { formatNumber } from "../../core/format";
import { recipeHref } from "../../core/links";
import { itemName, recipeName, skillName } from "../../core/names";
import type { SkillId } from "../../types/data";
import { itemIcon } from "../../widgets/item-icon";
import { GROUPS, levelXp, skillBooks, xpRecipes } from "./model";

type Way = { text: Localized; amount: Localized; source: string };
const WAYS = content.ways as Record<string, Way[]>;
/** Recipes shown before "show more". */
const RECIPES_SHOWN = 15;
const MULTIPLIERS = ["xp.mult.occupation", "xp.mult.learner", "xp.mult.pacifist", "xp.mult.crafty", "xp.mult.strength", "xp.mult.fitness", "xp.mult.book", "xp.mult.sandbox", "xp.mult.asleep"] as const;

export function xpPage(): Page {
  let host: HTMLElement | null = null;
  let show: ((route: Route) => void) | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx, route: Route) {
      host = root;
      const { t, names, data, lang } = ctx;
      const core = data.core;
      const num = (n: number): string => formatNumber(n, lang.html);
      const skills = GROUPS.flatMap(([, list]) => list).filter((s) => core.skills.includes(s));

      setHtml(
        root,
        html`<div class="xptitle"><h1>${t("nav.xp")}</h1><span class="beta">${t("xp.beta")}</span></div>
          <p class="lede">${t("xp.intro")}</p>
          <div class="cols" id="cols">
            <nav class="listcol skills" aria-label="${t("xp.skills")}">
              ${GROUPS.map(
                ([group, list]) => html`<h2 class="sgroup">${skillName(names, group)}</h2>
                  <ul class="entries">
                    ${list.filter((s) => core.skills.includes(s)).map((s) => html`<li><a href="#xp:${s}" data-skill="${s}"><span class="ename">${skillName(names, s)}</span></a></li>`)}
                  </ul>`,
              )}
            </nav>
            <div class="detail" id="detail"></div>
          </div>`,
      );
      const cols = qs(root, "#cols");
      const detail = qs(root, "#detail");

      const section = (cls: string, title: string, body: Raw, count?: number): Raw =>
        html`<section class="sect ${cls}"><h3 class="sub">${title}${count === undefined ? null : html` <small data-count="${count}">${count}</small>`}</h3>${body}</section>`;

      const waysHtml = (skill: SkillId): Raw => {
        const ways = WAYS[skill] ?? [];
        if (!ways.length) return html`<p class="alt">${t("xp.noWays")}</p>`;
        return html`<table class="xpways">
          <thead><tr><th>${t("xp.way")}</th><th>${t("xp.amount")}</th></tr></thead>
          <tbody>${ways.map((w) => html`<tr><td>${localized(w.text, lang.code)}</td><td class="amt">${localized(w.amount, lang.code)}</td></tr>`)}</tbody>
        </table>`;
      };

      const recipesHtml = (skill: SkillId): Raw => {
        const list = xpRecipes(core, skill);
        if (!list.length) return html`<p class="alt">${t("xp.noRecipes")}</p>`;
        const row = (r: { id: string; amount: number }): Raw => {
          const need = core.recipes[r.id]?.skills.find(([s]) => s === skill)?.[1];
          return html`<tr><td><a href="${recipeHref(core, r.id)}">${recipeName(names, r.id)}</a></td><td class="amt">${num(r.amount)}</td><td class="amt">${need ?? "–"}</td></tr>`;
        };
        const head = html`<thead><tr><th>${t("xp.recipe")}</th><th class="amt">${t("xp.perCraft")}</th><th class="amt">${t("xp.needs")}</th></tr></thead>`;
        const rest = list.slice(RECIPES_SHOWN);
        return html`<table class="xprec">${head}<tbody>${list.slice(0, RECIPES_SHOWN).map(row)}</tbody></table>
          ${rest.length ? html`<details class="rest"><summary>${t("recipes.more", { n: rest.length })}</summary><table class="xprec">${head}<tbody>${rest.map(row)}</tbody></table></details>` : null}`;
      };

      const booksHtml = (skill: SkillId): Raw | null => {
        const books = skillBooks(core, skill);
        if (!books.length) return null;
        return section(
          "xpbooks",
          t("xp.books"),
          html`<ul class="links">
              ${books.map(
                (b) => html`<li><a href="#item:${encodeURIComponent(b.id)}">${itemIcon(ctx, b.id)}${itemName(names, b.id)}</a> <span class="alt lv">${t("xp.bookLevels", { a: b.from, b: b.to })}</span> <b class="mult">×${num(b.multiplier)}</b></li>`,
              )}
            </ul>
            <p class="alt">${t("xp.bookNote")}</p>`,
          books.length,
        );
      };

      const levelsHtml = (skill: SkillId): Raw => {
        const per = levelXp(skill);
        let total = 0;
        return html`<table class="xplevels">
          <thead><tr><th>${t("xp.level")}</th>${per.map((_, i) => html`<th>${i + 1}</th>`)}</tr></thead>
          <tbody>
            <tr><th>${t("xp.forLevel")}</th>${per.map((n) => html`<td>${num(n)}</td>`)}</tr>
            <tr><th>${t("xp.total")}</th>${per.map((n) => html`<td>${num((total += n))}</td>`)}</tr>
          </tbody>
        </table>`;
      };

      const skillHtml = (skill: SkillId): Raw =>
        html`<div class="xphead"><h2>${skillName(names, skill)}</h2><span class="id">${skill}</span></div>
          ${section("xpways-s", t("xp.ways"), waysHtml(skill), (WAYS[skill] ?? []).length)}
          ${section("xprecipes", t("xp.recipes"), recipesHtml(skill), xpRecipes(core, skill).length)}
          ${booksHtml(skill)}
          ${section("xplevels-s", t("xp.levels"), html`<div class="tscroll">${levelsHtml(skill)}</div>`)}
          ${section("xpmult", t("xp.multipliers"), html`<ul>${MULTIPLIERS.map((k) => html`<li>${t(k)}</li>`)}</ul><p class="alt">${t("xp.amountsNote")}</p>`)}`;

      const render = (chosen: SkillId | null): void => {
        const skill = chosen && skills.includes(chosen) ? chosen : null;
        const open = skill ?? skills[0] ?? null;
        cols.classList.toggle("has-view", !!skill);
        for (const a of root.querySelectorAll<HTMLAnchorElement>("[data-skill]")) {
          if (a.dataset["skill"] === open) a.setAttribute("aria-current", "true");
          else a.removeAttribute("aria-current");
        }
        const back = skill ? html`<a class="back" href="#xp">← ${t("nav.xp")}</a>` : null;
        if (chosen && !skill) setHtml(detail, html`${back}<div class="empty">${t("path.notFound")}</div>`);
        else setHtml(detail, open ? html`${back}${skillHtml(open)}` : html``);
      };
      show = (next: Route): void => render(next.view === "skill" ? next.id : null);
      show(route);
    },
    update(route: Route) {
      show?.(route);
      host?.querySelector("#detail")?.scrollIntoView({ block: "start" });
    },
    unmount() {
      if (host) host.textContent = "";
      host = null;
      show = null;
    },
  };
}
