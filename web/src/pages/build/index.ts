// Build a character: occupation and traits on top, what the build starts knowing below (v1's page).
import type { Ctx, Page } from "../../app/context";
import { html, qs, setHtml, type Raw } from "../../core/dom";
import { recipeHref } from "../../core/links";
import { personName, skillName } from "../../core/names";
import { recipeIndex, type IndexedRecipe } from "../../core/recipe-index";
import { highlight } from "../../core/text";
import { traitIcon } from "../../widgets/item-icon";
import { seasonSectionHtml, seasonSources } from "../../widgets/season-table";
import { activeTraits, buildLine, evaluate, excludedBy, givenTraits, grantedTraits, NO_BUILD, parseLine, type Build } from "./model";

type Sort = "name" | "lvl" | "cat";
type Filters = { q: string; sort: Sort; now: boolean; all: boolean; crops: boolean };
const NO_FILTERS: Filters = { q: "", sort: "name", now: false, all: false, crops: false };
/** "Known by everyone" shows this many. */
const EVERYONE_SHOWN = 300;
const COPIED_MS = 1600;

export function buildPage(): Page {
  let host: HTMLElement | null = null;
  let stop: (() => void) | null = null;

  return {
    mount(root: HTMLElement, ctx: Ctx) {
      host = root;
      const { t, tHtml, names, data } = ctx;
      const core = data.core;
      const collate = (a: string, b: string): number => a.localeCompare(b, ctx.lang.html);
      const traitName = (id: string): string => names.tr[id]?.[0] ?? id;
      const signed = (cost: number): string => `${cost > 0 ? "−" : "+"}${Math.abs(cost)}`;
      const index = new Map(recipeIndex(ctx).map((r) => [r.id, r]));
      const seasons = seasonSources(ctx);

      const saved = ctx.store.get<Partial<Build>>("build", {});
      const build: Build = {
        prof: saved.prof && core.profs[saved.prof] ? saved.prof : NO_BUILD.prof,
        traits: (saved.traits ?? []).filter((id) => core.traits[id] && !core.traits[id].profOnly),
        name: saved.name ?? "",
      };
      let filters: Filters = { ...NO_FILTERS, ...ctx.store.get<Partial<Filters>>("bf", {}) };
      let copiedTimer = 0;

      const profs = Object.keys(core.profs).sort((a, b) => collate(names.pf[a] ?? a, names.pf[b] ?? b));
      setHtml(
        root,
        html`<h1>${t("nav.build")}</h1>
          <div class="builder">
            <div class="side">
              <div class="sidetop">
                <label class="lbl" for="bname"><span>${t("build.name")}</span><input id="bname" type="text" maxlength="60" placeholder="${t("build.namePlaceholder")}" autocomplete="off" value="${build.name}" /></label>
                <label class="lbl" for="prof"
                  ><span>${t("build.occupation")}</span>
                  <select id="prof">
                    ${profs.map((id) => {
                      const cost = core.profs[id]?.cost ?? 0;
                      return html`<option value="${id}" ${id === build.prof ? html`selected` : null}>${names.pf[id] ?? id} (${cost > 0 ? "+" : ""}${cost})</option>`;
                    })}
                  </select></label
                >
                <div class="points"><span>${t("build.points")}</span><b id="pts">0</b></div>
                <div class="sharebtns">
                  <button class="btn" id="bcopy" type="button">${t("build.line.copy")}</button>
                  <span class="info" tabindex="0" aria-describedby="infotip">i<span class="tip" id="infotip" role="tooltip">${tHtml("build.line.saveHelpHtml")}</span></span>
                  <button class="btn" id="reset" type="button">${t("build.clearTraits")}</button>
                </div>
              </div>
              <div class="cgrid">
                <div class="share">
                  <input id="bline" type="text" readonly aria-label="${t("build.line.label")}" />
                  <details class="imp">
                    <summary>
                      <span>${t("build.import.title")}</span>
                      <span class="info" tabindex="0" aria-describedby="infotip2">i<span class="tip" id="infotip2" role="tooltip">${tHtml("build.import.helpHtml")}</span></span>
                    </summary>
                    <input id="bimport" type="text" placeholder="${t("build.import.placeholder")}" aria-label="${t("build.import.placeholder")}" autocomplete="off" />
                    <button class="btn" id="bload" type="button">${t("build.import.load")}</button>
                    <p class="alt" id="bmsg" role="status"></p>
                  </details>
                </div>
                <div class="lbl"><span>${t("build.traits.chosen")}</span><div class="chosen" id="chosen"></div></div>
                <div class="lbl"><span>${t("build.startSkills")}</span><div class="skillgrid" id="startsk"></div></div>
              </div>
              <input id="tq" type="search" placeholder="${t("build.traits.filterPlaceholder")}" aria-label="${t("build.traits.filterPlaceholder")}" autocomplete="off" />
              <div class="tcols">
                <div class="tsec"><div class="tsh pos"><span>${t("build.traits.positive")}</span> <small>${t("build.traits.positiveSub")}</small></div><div class="traits" id="traits-pos"></div></div>
                <div class="tsec"><div class="tsh neg"><span>${t("build.traits.negative")}</span> <small>${t("build.traits.negativeSub")}</small></div><div class="traits" id="traits-neg"></div></div>
              </div>
            </div>
            <div class="out">
              <div class="controls build-controls">
                <label for="bq"><span>${t("build.results.filter")}</span><input id="bq" type="search" placeholder="${t("build.results.filterPlaceholder")}" autocomplete="off" value="${filters.q}" /></label>
                <label for="bsort"
                  ><span>${t("build.results.sort")}</span>
                  <select id="bsort">
                    ${(["name", "lvl", "cat"] as const).map(
                      (sort) => html`<option value="${sort}" ${filters.sort === sort ? html`selected` : null}>${t(sort === "name" ? "build.sort.name" : sort === "lvl" ? "build.sort.level" : "build.sort.category")}</option>`,
                    )}
                  </select></label
                >
                <label class="check" for="bnow"><input id="bnow" type="checkbox" ${filters.now ? html`checked` : null} /> <span>${t("build.results.onlyCraftable")}</span></label>
                <label class="check" for="ball"><input id="ball" type="checkbox" ${filters.all ? html`checked` : null} /> <span>${t("build.results.includeKnown")}</span></label>
                <label class="check" for="bcrops"><input id="bcrops" type="checkbox" ${filters.crops ? html`checked` : null} /> <span>${t("build.results.allCrops")}</span></label>
              </div>
              <div id="bout" class="out"></div>
            </div>
          </div>`,
      );
      const el = {
        name: qs<HTMLInputElement>(root, "#bname"), prof: qs<HTMLSelectElement>(root, "#prof"), pts: qs(root, "#pts"), line: qs<HTMLInputElement>(root, "#bline"),
        copy: qs<HTMLButtonElement>(root, "#bcopy"), imp: qs<HTMLInputElement>(root, "#bimport"), msg: qs(root, "#bmsg"), chosen: qs(root, "#chosen"),
        skills: qs(root, "#startsk"), tq: qs<HTMLInputElement>(root, "#tq"), pos: qs(root, "#traits-pos"), neg: qs(root, "#traits-neg"),
        q: qs<HTMLInputElement>(root, "#bq"), sort: qs<HTMLSelectElement>(root, "#bsort"), now: qs<HTMLInputElement>(root, "#bnow"),
        all: qs<HTMLInputElement>(root, "#ball"), crops: qs<HTMLInputElement>(root, "#bcrops"), out: qs(root, "#bout"),
      };

      const renderTraits = (): void => {
        const granted = grantedTraits(core, build.prof);
        const active = activeTraits(core, build);
        const find = el.tq.value.trim().toLowerCase();
        // Picked traits first, then those a pick or the occupation rules out (so players see why they are greyed
        // out without scrolling), then the rest (Regnum_Caelorum's suggestion, credits).
        const clashes = (id: string): boolean => !build.traits.includes(id) && !!excludedBy(core, id, active);
        const list = Object.keys(core.traits)
          .filter((id) => !core.traits[id]?.profOnly)
          .filter((id) => !find || traitName(id).toLowerCase().includes(find) || (names.tr[id]?.[1] ?? "").toLowerCase().includes(find))
          .sort(
            (a, b) =>
              Number(build.traits.includes(b)) - Number(build.traits.includes(a)) ||
              Number(clashes(b)) - Number(clashes(a)) ||
              Math.abs(core.traits[a]?.cost ?? 0) - Math.abs(core.traits[b]?.cost ?? 0) ||
              collate(traitName(a), traitName(b)),
          );
        const row = (id: string): Raw => {
          const trait = core.traits[id];
          const cost = trait?.cost ?? 0;
          const on = build.traits.includes(id);
          const clash = on ? null : excludedBy(core, id, active);
          const description = (names.tr[id]?.[1] ?? "").replace(/<br\s*\/?>/gi, " · ");
          const xp = (trait?.xp ?? []).map(([skill, n]) => `${skillName(names, skill)} +${n}`).join(", ");
const blocked = clash ? t("build.traits.conflicts", { x: traitName(clash) }) : "";
          const tip = description + (blocked ? ` (${blocked})` : "") + (xp ? ` · ${xp}` : "");
          return html`<label class="trait ${cost > 0 ? "pos" : "neg"} ${clash ? "dis" : ""}" title="${tip}"
            ><input type="checkbox" data-t="${id}" ${on ? html`checked` : null} ${clash ? html`disabled` : null} /><span
              >${traitIcon(ctx, id)}<span class="tnm">${traitName(id)}</span>${blocked ? html`<small class="tclash">${blocked}</small>` : null}<small class="tdesc">${description}</small></span
            ><span class="cost">${signed(cost)}</span></label
          >`;
        };
        const none = html`<p class="alt">${t("build.results.noneMatch")}</p>`;
        const positive = list.filter((id) => (core.traits[id]?.cost ?? 0) > 0);
        const negative = list.filter((id) => (core.traits[id]?.cost ?? 0) <= 0);
        setHtml(el.pos, positive.length ? html`${positive.map(row)}` : none);
        setHtml(el.neg, negative.length ? html`${negative.map(row)}` : none);
        const mine = [...build.traits].sort((a, b) => (core.traits[a]?.cost ?? 0) - (core.traits[b]?.cost ?? 0) || collate(traitName(a), traitName(b)));
        const chips = [
          ...granted.filter((id) => core.traits[id]).map((id) => html`<span class="chip job" title="${t("build.traits.fromOccupation")}">${traitIcon(ctx, id)}${traitName(id)}</span>`),
          ...givenTraits(core, build.traits).map(([id, from]) => html`<span class="chip job" data-given="${id}" title="${t("build.traits.comesWith", { x: traitName(from) })}">${traitIcon(ctx, id)}${traitName(id)}</span>`),
          ...mine.map(
            (id) => html`<button type="button" class="chip ${(core.traits[id]?.cost ?? 0) > 0 ? "pos" : "neg"}" data-rm="${id}" title="${t("build.traits.remove")}">${traitIcon(ctx, id)}${traitName(id)} ${signed(core.traits[id]?.cost ?? 0)}</button>`,
          ),
        ];
        setHtml(el.chosen, chips.length ? html`${chips}` : html`<span class="alt">${t("build.traits.noneYet")}</span>`);
        el.line.value = buildLine(core, build, t("build.defaultName"));
      };

      const render = (): void => {
        const granted = grantedTraits(core, build.prof);
        build.traits = build.traits.filter((id) => !granted.includes(id));
        ctx.store.set("build", build);
        ctx.store.set("bf", filters);
        renderTraits();
        const result = evaluate(ctx, build);
        const { levels, inventive } = result;
        el.pts.textContent = String(result.points);
        el.pts.className = result.points < 0 ? "bad" : "";
        setHtml(
          el.skills,
          html`${Object.keys(levels)
            .sort((a, b) => collate(skillName(names, a), skillName(names, b)))
            .map((skill) => html`<span class="sk" data-skill="${skill}">${skillName(names, skill)} ${levels[skill]}</span> `)}`,
        );

        const q = filters.q.trim().toLowerCase();
        const canCraft = (r: IndexedRecipe): boolean => r.recipe.skills.every(([skill, level]) => (levels[skill] ?? 0) >= level);
        const keep = (r: IndexedRecipe): boolean => (!q || r.hay.includes(q)) && (!filters.now || canCraft(r));
        const top = (r: IndexedRecipe): number => r.recipe.skills.reduce((max, [, level]) => Math.max(max, level), 0);
        const order = (a: IndexedRecipe, b: IndexedRecipe): number =>
          (filters.sort === "lvl" ? top(a) - top(b) : filters.sort === "cat" ? a.recipe.cat.localeCompare(b.recipe.cat) : 0) || collate(a.name, b.name);
        const pick = (ids: Iterable<string>): IndexedRecipe[] => [...ids].map((id) => index.get(id)).filter((r): r is IndexedRecipe => !!r && keep(r)).sort(order);
        const row = (r: IndexedRecipe, why: string): Raw =>
          html`<div class="row" data-recipe="${r.id}">
            <div class="rowtop">
              <a class="name" href="${recipeHref(core, r.id)}">${highlight(r.name, q)}</a>
              <span class="id">${highlight(r.id, q)}</span>
              ${r.recipe.skills.length
                ? r.recipe.skills.map(([skill, level]) => html`<span class="sk ${(levels[skill] ?? 0) >= level ? "met" : "unmet"}">${skillName(names, skill)} ${level}</span>`)
                : html`<span class="sk met">${t("build.noSkill")}</span>`}
            </div>
            ${why ? html`<div class="why">${why}</div>` : null}
          </div>`;
        const section = (cls: string, title: string, sub: string, count: number, rows: Raw[]): Raw =>
          html`<section class="sect ${cls}"><h2>${title} <small data-count="${count}">${sub}</small></h2>${rows.length ? rows : html`<p class="note">${t("build.results.nothing")}</p>`}</section>`;

        const known = pick(result.known.keys());
        const auto = pick(result.auto.keys());
        const inventiveName = traitName("inventive");
        const autoWhy = (id: string): string =>
          t("build.group.autoAt", {
            x: (result.auto.get(id) ?? []).map(([skill, level]) => `${skillName(names, skill)} ${level}${inventive ? ` (${Math.max(1, level - 1)} ${inventiveName})` : ""}`).join(" + "),
          });
        const knownSeasons = new Map<string, string[]>();
        seasons.forEach((list, recipe) => {
          const who = list.filter(([key]) => result.sources.includes(key)).map(([, name]) => name);
          if (who.length) knownSeasons.set(recipe, [...new Set(who)]);
        });
        const everyone = filters.all ? pick(Object.entries(core.recipes).filter(([, r]) => !r.learn && r.kind === "craft").map(([id]) => id)) : [];
        setHtml(
          el.out,
          html`${section(
            "known", t("build.group.known"), t("build.group.knownSub", { n: known.length }), known.length,
            known.map((r) => row(r, t("build.group.from", { x: (result.known.get(r.id) ?? []).map((key) => personName(names, key)).join(", ") }))),
          )}
          ${section(
            "auto", t("build.group.auto"), t("build.group.autoSub", { n: auto.length }) + (inventive ? ` ${t("build.group.autoInventive")}` : ""), auto.length,
            auto.map((r) => row(r, autoWhy(r.id))),
          )}
          ${seasonSectionHtml(ctx, { known: knownSeasons, all: filters.crops, query: q, month: 0, includeBad: false, thisMonth: new Date().getMonth() + 1 })}
          ${result.other.length
            ? html`<section class="sect other"><h2>${t("build.group.other")} <small data-count="${result.other.length}">${t("build.group.otherSub", { n: result.other.length })}</small></h2><p class="note">${result.other.join(", ")}</p></section>`
            : null}
          ${filters.all
            ? html`${section("everyone", t("build.group.everyone"), t("build.group.everyoneSub", { n: everyone.length }), everyone.length, everyone.slice(0, EVERYONE_SHOWN).map((r) => row(r, "")))}
                ${everyone.length > EVERYONE_SHOWN ? html`<p class="note">${t("build.results.truncated", { n: everyone.length })}</p>` : null}`
            : null}`,
        );
      };

      const onInput = (event: Event): void => {
        const target = event.target as HTMLElement;
        if (target === el.tq) return renderTraits();
        if (target === el.imp) return;
        if (target === el.name) {
          build.name = el.name.value;
          ctx.store.set("build", build);
          el.line.value = buildLine(core, build, t("build.defaultName"));
          return;
        }
        const trait = (target as HTMLInputElement).dataset["t"];
        if (trait) {
          if ((target as HTMLInputElement).checked) build.traits.push(trait);
          else build.traits = build.traits.filter((id) => id !== trait);
        }
        build.prof = el.prof.value;
        filters = { q: el.q.value, sort: el.sort.value as Sort, now: el.now.checked, all: el.all.checked, crops: el.crops.checked };
        render();
      };
      const copied = (ok: boolean): void => {
        el.copy.textContent = t(ok ? "build.line.copied" : "build.line.selectCopy");
        window.clearTimeout(copiedTimer);
        copiedTimer = window.setTimeout(() => (el.copy.textContent = t("build.line.copy")), COPIED_MS);
      };
      const onClick = (event: Event): void => {
        const target = event.target as HTMLElement;
        const remove = target.closest<HTMLElement>("[data-rm]")?.dataset["rm"];
        if (remove) {
          build.traits = build.traits.filter((id) => id !== remove);
          render();
        } else if (target.closest(".imp .info")) {
          event.preventDefault(); // the help mark sits in the summary; it must not open or close the box
        } else if (target.closest("#reset")) {
          build.traits = [];
          render();
        } else if (target.closest("#bcopy")) {
          const fail = (): void => {
            el.line.select();
            copied(false);
          };
          if (navigator.clipboard) navigator.clipboard.writeText(el.line.value).then(() => copied(true), fail);
          else fail();
        } else if (target.closest("#bload")) {
          const parsed = parseLine(core, el.imp.value);
          if (!parsed) {
            el.msg.textContent = t("build.import.badLine");
            return;
          }
          if (parsed.prof) build.prof = parsed.prof;
          build.traits = [...new Set(parsed.traits)];
          build.name = parsed.name;
          el.prof.value = build.prof;
          el.name.value = build.name;
          el.msg.textContent =
            t(parsed.prof ? "build.import.loaded" : "build.import.loadedNoOccupation", { n: build.traits.length }) +
            (parsed.skipped.length ? ` ${t("build.import.skipped", { n: parsed.skipped.length, list: parsed.skipped.join(", ") })}` : "");
          render();
        }
      };
      const onFocus = (event: Event): void => {
        if (event.target === el.line) el.line.select();
      };
      root.addEventListener("input", onInput);
      root.addEventListener("click", onClick);
      root.addEventListener("focusin", onFocus);
      stop = (): void => {
        window.clearTimeout(copiedTimer);
        root.removeEventListener("input", onInput);
        root.removeEventListener("click", onClick);
        root.removeEventListener("focusin", onFocus);
      };
      render();
    },
    unmount() {
      stop?.();
      if (host) host.textContent = "";
      host = null;
      stop = null;
    },
  };
}
