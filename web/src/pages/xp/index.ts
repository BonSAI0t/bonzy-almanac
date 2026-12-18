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
import { fluidCategoryName, fluidName, itemName, recipeName, skillName, tagName } from "../../core/names";
import type { SkillId } from "../../types/data";
import { itemIcon } from "../../widgets/item-icon";
import { climb, groupOf, levelXp, multiplier, picks, renewablePicks, repairPicks, skillBooks, xpRecipes, GROUPS, type Pick, type Use } from "./model";

type Way = { text: Localized; amount: Localized; source: string };
const WAYS = content.ways as Record<string, Way[]>;
/** Recipes shown before "show more". */
const RECIPES_SHOWN = 15;
/** Picks shown in each training list. */
const PICKS_SHOWN = 5;
const MULTIPLIERS = ["xp.mult.occupation", "xp.mult.learner", "xp.mult.pacifist", "xp.mult.crafty", "xp.mult.strength", "xp.mult.fitness", "xp.mult.book", "xp.mult.sandbox", "xp.mult.asleep"] as const;

export function xpPage(): Page {
  let host: HTMLElement | null = null;
  let show: ((route: Route) => void) | null = null;
  // The training plan's multiplier choices, kept while the page is open.
  let bonus = 0;
  let learner: "" | "fast" | "slow" = "";
  let crafty = false;

  return {
    mount(root: HTMLElement, ctx: Ctx, route: Route) {
      host = root;
      const { t, names, data, lang } = ctx;
      const core = data.core;
      const num = (n: number): string => formatNumber(n, lang.html);
      const skills = GROUPS.flatMap(([, list]) => list).filter((s) => core.skills.includes(s));

      setHtml(
        root,
        html`<div class="xptitle"><h1>${t("nav.xp")}</h1><span class="beta"><b>${t("xp.beta")}</b><small>${t("xp.betaNote")}</small><small class="slop">${t("xp.slop")}</small></span></div>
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

      const useText = (u: Use): string => {
        const name =
          u.kind === "item" ? itemName(names, u.id) : u.kind === "tag" ? tagName(names, u.id) : names.fd[u.id] ? fluidName(names, u.id) : fluidCategoryName(names, u.id);
        if (u.kind === "fluid") return `${num(u.qty)} L ${name}`;
        return u.drain ? t("xp.drainUse", { item: name, n: num(u.qty) }) : `${num(u.qty)} × ${name}`;
      };
      const usesHtml = (p: Pick): Raw => html`${p.uses.length ? p.uses.map(useText).join(", ") : t("xp.nothing")}`;
      const pickLink = (p: Pick): Raw => html`<a href="${recipeHref(core, p.id)}">${recipeName(names, p.id)}</a>`;

      const pickList = (cls: string, title: string, list: Pick[], shown = PICKS_SHOWN): Raw | null =>
        list.length
          ? html`<h4 class="ptitle">${title}</h4>
              <table class="xprec ${cls}">
                <thead><tr><th>${t("xp.recipe")}</th><th class="amt">${t("xp.perCraft")}</th><th class="amt">${t("xp.needs")}</th></tr></thead>
                <tbody>${list.slice(0, shown).map((p) => html`<tr><td>${pickLink(p)}<div class="uses">${t("xp.uses")}: ${usesHtml(p)}</div></td><td class="amt">${num(p.amount)}</td><td class="amt">${p.need}</td></tr>`)}</tbody>
              </table>`
          : null;

      const planBody = (skill: SkillId): Raw => {
        const list = picks(core, skill);
        const mult = multiplier(skill, bonus, learner, crafty);
        const steps = climb(skill, list, mult);
        const fastName = names.tr["fastlearner"]?.[0] ?? "Fast Learner";
        const slowName = names.tr["slowlearner"]?.[0] ?? "Slow Learner";
        const craftyName = names.tr["crafty"]?.[0] ?? "Crafty";
        const option = (value: string, label: string, chosen: boolean): Raw => html`<option value="${value}" ${chosen ? "selected" : null}>${label}</option>`;
        return html`<p class="alt">${t("xp.planIntro")}</p>
          <div class="planctl">
            <label>${t("xp.bonus")} <select data-plan="bonus">
              ${[0, 1, 2, 3].map((b) => option(String(b), t(`xp.bonus${b}` as "xp.bonus0"), bonus === b))}
            </select></label>
            <label>${t("xp.learner")} <select data-plan="learner">
              ${option("", t("xp.noTrait"), learner === "")}
              ${option("fast", fastName, learner === "fast")}
              ${option("slow", slowName, learner === "slow")}
            </select></label>
            ${groupOf(skill) === "Crafting"
              ? // Crafty rules out Fast and Slow Learner (character_traits.txt), so only one can be chosen
                html`<label class="chk" title="${learner ? t("build.traits.conflicts", { x: learner === "fast" ? fastName : slowName }) : ""}"><input type="checkbox" data-plan="crafty" ${crafty ? "checked" : null} ${learner ? "disabled" : null}> ${craftyName}</label>`
              : null}
            <b class="mult" data-mult="${mult}">×${num(mult)}</b>
          </div>
          <h4 class="ptitle">${t("xp.climb")}</h4>
          <div class="tscroll"><table class="xprec xpclimb">
            <thead><tr><th>${t("xp.from")}</th><th>${t("xp.pick")}</th><th class="amt">${t("xp.perCraft")}</th><th class="amt">${t("xp.crafts")}</th></tr></thead>
            <tbody>${steps.map((st) =>
              st.pick
                ? html`<tr><td class="amt">${st.from} → ${st.from + 1}</td><td>${pickLink(st.pick)}${core.recipes[st.pick.id]?.learn ? html` <small class="learnfirst">${t("xp.learnFirst")}</small>` : null}<div class="uses">${t("xp.uses")}: ${usesHtml(st.pick)}</div></td><td class="amt">${num(st.pick.amount)}</td><td class="amt">${num(st.crafts)}</td></tr>`
                : html`<tr><td class="amt">${st.from} → ${st.from + 1}</td><td colspan="3" class="alt">${t("xp.noPick")}</td></tr>`,
            )}</tbody>
          </table></div>
          <p class="alt">${t("xp.planNote")}</p>
          ${pickList("xprenew", t("xp.renew"), renewablePicks(list))}
          ${pickList("xprepair", t("xp.repairs"), repairPicks(list), Infinity)}`;
      };
      const planHtml = (skill: SkillId): Raw | null =>
        xpRecipes(core, skill).length ? html`<section class="sect xpplan" id="plan">${html`<h3 class="sub">${t("xp.plan")}</h3>`}<div id="planbody">${planBody(skill)}</div></section>` : null;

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
          ${planHtml(skill)}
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
      detail.addEventListener("change", (e) => {
        const el = e.target as HTMLInputElement | HTMLSelectElement;
        const which = el.dataset["plan"];
        if (!which) return;
        if (which === "bonus") bonus = Number(el.value);
        if (which === "learner") learner = el.value as "" | "fast" | "slow";
        if (which === "crafty") crafty = (el as HTMLInputElement).checked;
        if (learner) crafty = false;
        const skill = detail.querySelector<HTMLElement>(".xphead .id")?.textContent as SkillId | undefined;
        const body = detail.querySelector<HTMLElement>("#planbody");
        if (skill && body) setHtml(body, planBody(skill));
      });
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
