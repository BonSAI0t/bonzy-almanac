// Bug tracker: Project Zomboid bugs Rob has approved, clearly not confirmed by The Indie Stone, each rechecked by the
// lab on every patch with a video, and voted on by visitors (ARCHITECTURE.md, Bug tracker).
// The list is content/bugs.json, read at run time; votes come from the vote Worker named in its "votes_api".
import type { Ctx, Page } from "../../app/context";
import type { Route } from "../../app/router";
import { config } from "../../config";
import { localized, type Localized } from "../../core/content";
import { html, qs, setHtml, type Raw } from "../../core/dom";
import { formatDate, formatNumber } from "../../core/format";
import type { Key } from "../../core/i18n";

export type BugResult = "present" | "fixed" | "unclear";
export type BugCheck = { game_build: string; checked_at: string; result: BugResult; video: string | null };
export type Bug = {
  id: string;
  approved_at: string;
  first_seen: string;
  report: string | null;
  /** A community mod or workaround that fixes it, credited with a link. */
  fix: string | null;
  /** A still of the bug in the static repo, <staticBase>bugs/<id>.jpg (a "?" shows without one). */
  image: boolean;
  issue: number | null;
  title: Localized;
  what: Localized;
  steps: Localized[];
  checks: BugCheck[];
};
export type BugList = { votes_api: string | null; bugs: Bug[] };
type Votes = { counts: Record<string, number>; mine: Set<string> };

const RESULT: Record<BugResult, Key> = { present: "bugs.present", fixed: "bugs.fixed", unclear: "bugs.unclear" };
const STATUS: Record<BugResult, Key> = { present: "bugs.statusPresent", fixed: "bugs.statusFixed", unclear: "bugs.statusUnclear" };

/** Game builds in order: "42.9.0" before "42.10.0". */
export function compareBuilds(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** The checks, newest build first. */
const checksNewest = (bug: Bug): BugCheck[] => [...bug.checks].sort((a, b) => compareBuilds(b.game_build, a.game_build) || b.checked_at.localeCompare(a.checked_at));
const latest = (bug: Bug): BugCheck | null => checksNewest(bug)[0] ?? null;
export const isFixed = (bug: Bug): boolean => latest(bug)?.result === "fixed";

export function bugsPage(): Page {
  let host: HTMLElement | null = null;
  let ctx: Ctx | null = null;
  let list: BugList | null = null;
  let votes: Votes | null = null;
  let votesDown = false;
  let focusId: string | null = null;
  /** Bugs opened by the visitor; the rest show as one row each. */
  const expanded = new Set<string>();
  let alive = 0;

  const statusHtml = (bug: Bug): Raw => {
    const c = ctx!;
    const last = latest(bug);
    if (!last) return html`<span class="bugstate unchecked">${c.t("bugs.unchecked")}</span>`;
    return html`<span class="bugstate ${last.result}">${c.t(STATUS[last.result], { build: last.game_build })}</span>`;
  };

  const voteHtml = (bug: Bug): Raw | null => {
    const c = ctx!;
    if (!list?.votes_api || isFixed(bug) || votesDown) return null;
    const n = votes?.counts[bug.id] ?? 0;
    const mine = votes?.mine.has(bug.id) ?? false;
    const count = formatNumber(n, c.lang.html);
    return html`<button type="button" class="btn vote${mine ? " on" : ""}" data-vote="${bug.id}" aria-pressed="${mine ? "true" : "false"}"
      ${mine || !votes ? "disabled" : ""} title="${c.t("bugs.votes", { n: count })}">
      <span aria-hidden="true">▲</span> ${c.t(mine ? "bugs.voted" : "bugs.vote")} <b class="votecount">${votes ? count : "…"}</b></button>`;
  };

  const bugHtml = (bug: Bug): Raw => {
    const c = ctx!;
    const code = c.lang.code;
    const title = localized(bug.title, code);
    const checks = checksNewest(bug);
    const open = expanded.has(bug.id) || bug.id === focusId;
    return html`<article class="bug${isFixed(bug) ? " isfixed" : ""}${open ? " open" : ""}" id="bug-${bug.id}" data-bug="${bug.id}" tabindex="-1">
      <div class="bugrow">
        ${bug.image
          ? html`<span class="bugthumb" data-toggle><img src="${`${config.staticBase}bugs/${bug.id}.jpg`}" alt="" loading="lazy" width="48" height="48"></span>`
          : html`<span class="bugthumb none" data-toggle aria-hidden="true">?</span>`}
        <h2><button type="button" class="bugtoggle" data-toggle aria-expanded="${open ? "true" : "false"}" aria-controls="bugbody-${bug.id}">${title}</button></h2>
        ${statusHtml(bug)}
        ${voteHtml(bug)}
      </div>
      <div class="bugbody" id="bugbody-${bug.id}" ${open ? "" : "hidden"}>
      <p class="what">${localized(bug.what, code)}</p>
      ${bug.steps.length
        ? html`<h3>${c.t("bugs.steps")}</h3>
            <ol class="steps">${bug.steps.map((s) => html`<li>${localized(s, code)}</li>`)}</ol>`
        : null}
      <p class="bugmeta">
        <span>${c.t("bugs.firstSeen", { build: bug.first_seen })}</span>
        <span>${c.t("bugs.approved", { date: formatDate(bug.approved_at, c.lang.html) })}</span>
        ${bug.report ? html`<a href="${bug.report}" target="_blank" rel="noopener">${c.t("bugs.report")}</a>` : null}
        ${bug.fix ? html`<a href="${bug.fix}" target="_blank" rel="noopener">${c.t("bugs.fix")}</a>` : null}
        ${bug.issue ? html`<a href="${`${config.repoUrl}/issues/${bug.issue}`}" target="_blank" rel="noopener">${c.t("bugs.issue", { n: bug.issue })}</a>` : null}
        <a class="buglink" href="#bug:${encodeURIComponent(bug.id)}">${c.t("bugs.link")}</a>
      </p>
      ${checks.length
        ? html`<h3>${c.t("bugs.checks")}</h3>
            <div class="tablewrap"><table class="bugchecks">
              <thead><tr><th scope="col">${c.t("bugs.build")}</th><th scope="col">${c.t("bugs.checked")}</th><th scope="col">${c.t("bugs.result")}</th><th scope="col">${c.t("bugs.video")}</th></tr></thead>
              <tbody>${checks.map(
                (ch) => html`<tr>
                  <td>${ch.game_build}</td>
                  <td>${formatDate(ch.checked_at, c.lang.html)}</td>
                  <td><span class="bugstate ${ch.result}">${c.t(RESULT[ch.result])}</span></td>
                  <td>${ch.video
                    ? html`<button type="button" class="btn watch" data-video="${ch.video}" data-title="${c.t("bugs.videoTitle", { title, build: ch.game_build })}">${c.t("bugs.watch")}</button>`
                    : html`<span class="muted">${c.t("bugs.noVideo")}</span>`}</td>
                </tr>`,
              )}</tbody>
            </table></div>`
        : null}
      <div class="bugplayer"></div>
      </div>
    </article>`;
  };

  /** The bugs to show, in the chosen order. Fixed bugs only when asked for (or when one is linked). */
  const shown = (): Bug[] => {
    const c = ctx!;
    const showFixed = c.store.get<boolean>("bugfixed", false);
    const sort = c.store.get<string>("bugsort", "votes");
    const bugs = (list?.bugs ?? []).filter((b) => showFixed || !isFixed(b) || b.id === focusId);
    const newest = (a: Bug, b: Bug): number => b.approved_at.localeCompare(a.approved_at) || a.id.localeCompare(b.id);
    if (sort === "votes" && votes) return bugs.sort((a, b) => (votes!.counts[b.id] ?? 0) - (votes!.counts[a.id] ?? 0) || newest(a, b));
    return bugs.sort(newest);
  };

  const renderList = (): void => {
    if (!host || !ctx || !list) return;
    const box = qs(host, "#buglist");
    const bugs = shown();
    const none = list.bugs.length ? "bugs.allFixed" : "bugs.empty";
    setHtml(box, bugs.length ? html`${bugs.map(bugHtml)}` : html`<p class="note">${ctx.t(none)}</p>`);
    const fixedCount = list.bugs.filter(isFixed).length;
    qs(host, "#bugfixedlabel").textContent = ctx.t("bugs.showFixed", { n: formatNumber(fixedCount, ctx.lang.html) });
    qs(host, "#bugvotesdown").hidden = !votesDown;
  };

  const scrollToFocus = (): void => {
    if (!host || !ctx || !list || !focusId) return;
    host.querySelectorAll(".bug.hl").forEach((el) => el.classList.remove("hl"));
    const card = host.querySelector<HTMLElement>(`#bug-${CSS.escape(focusId)}`);
    const missing = qs(host, "#bugnotfound");
    missing.hidden = !!card;
    if (!card) return;
    card.classList.add("hl");
    card.scrollIntoView({ block: "start" });
    card.focus({ preventScroll: true });
  };

  const loadVotes = async (run: number): Promise<void> => {
    const api = list?.votes_api;
    if (!api) return;
    try {
      const res = await fetch(`${api.replace(/\/$/, "")}/votes`, { credentials: "omit" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { counts: Record<string, number>; mine: string[] };
      if (run !== alive) return;
      votes = { counts: body.counts ?? {}, mine: new Set(body.mine ?? []) };
    } catch {
      if (run !== alive) return;
      votesDown = true;
    }
    renderList();
    scrollToFocus();
  };

  const vote = async (button: HTMLButtonElement, id: string): Promise<void> => {
    const api = list?.votes_api;
    if (!api || !votes) return;
    const run = alive;
    button.disabled = true;
    try {
      const res = await fetch(`${api.replace(/\/$/, "")}/votes/${encodeURIComponent(id)}`, { method: "POST", credentials: "omit" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { count: number };
      if (run !== alive) return;
      votes.counts[id] = body.count;
      votes.mine.add(id);
    } catch {
      if (run !== alive) return;
      votesDown = true;
    }
    // The order isn't changed under the visitor's pointer; only this card's button is redrawn.
    const card = button.closest<HTMLElement>(".bug");
    const bug = list?.bugs.find((b) => b.id === id);
    const fresh = bug ? voteHtml(bug) : null;
    if (fresh) button.outerHTML = fresh.html;
    else button.remove();
    if (votesDown && host) {
      host.querySelectorAll("[data-vote]").forEach((b) => b.remove());
      qs(host, "#bugvotesdown").hidden = false;
    }
    card?.querySelector<HTMLButtonElement>("[data-vote]")?.focus();
  };

  const playVideo = (button: HTMLButtonElement): void => {
    const card = button.closest<HTMLElement>(".bug");
    const player = card?.querySelector<HTMLElement>(".bugplayer");
    const id = button.dataset.video ?? "";
    if (!player || !/^[A-Za-z0-9_-]{11}$/.test(id)) return;
    setHtml(
      player,
      html`<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="${button.dataset.title ?? ""}"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`,
    );
  };

  const open = (route: Route): void => {
    focusId = route.view === "bug" ? route.id : null;
    if (host) qs(host, "#bugnotfound").hidden = true;
    renderList();
    scrollToFocus();
  };

  return {
    mount(root, c, route) {
      host = root;
      ctx = c;
      const run = ++alive;
      const sort = c.store.get<string>("bugsort", "votes");
      setHtml(
        root,
        html`<h1>${c.t("bugs.title")}</h1>
          <div class="bugwarn" role="note"><strong>${c.t("bugs.warnTitle")}</strong> ${c.t("bugs.warn")}</div>
          <p class="lede">${c.t("bugs.scope")} ${c.t("bugs.intro")}</p>
          <p class="note">${c.t("bugs.privacy")} ${c.t("bugs.videoNote")}</p>
          <div class="bugbar">
            <label>${c.t("bugs.sort")}
              <select id="bugsort">
                <option value="votes" ${sort === "votes" ? "selected" : ""}>${c.t("bugs.sortVotes")}</option>
                <option value="new" ${sort === "new" ? "selected" : ""}>${c.t("bugs.sortNew")}</option>
              </select>
            </label>
            <label class="chk"><input type="checkbox" id="bugfixed" ${c.store.get<boolean>("bugfixed", false) ? "checked" : ""}> <span id="bugfixedlabel"></span></label>
          </div>
          <p class="note warn" id="bugvotesdown" hidden>${c.t("bugs.votesDown")}</p>
          <p class="note warn" id="bugnotfound" hidden>${c.t("bugs.notFound")}</p>
          <div id="buglist" class="buglist" aria-busy="true"></div>`,
      );
      qs<HTMLSelectElement>(root, "#bugsort").addEventListener("change", (e) => {
        c.store.set("bugsort", (e.target as HTMLSelectElement).value);
        renderList();
      });
      qs<HTMLInputElement>(root, "#bugfixed").addEventListener("change", (e) => {
        c.store.set("bugfixed", (e.target as HTMLInputElement).checked);
        renderList();
      });
      // A still that doesn't load becomes the "?" mark.
      qs(root, "#buglist").addEventListener(
        "error",
        (e) => {
          const img = e.target as HTMLElement;
          const thumb = img.tagName === "IMG" ? img.closest(".bugthumb") : null;
          if (!thumb) return;
          thumb.classList.add("none");
          thumb.setAttribute("aria-hidden", "true");
          thumb.textContent = "?";
        },
        true,
      );
      qs(root, "#buglist").addEventListener("click", (e) => {
        const target = e.target as HTMLElement;
        const voteBtn = target.closest<HTMLButtonElement>("[data-vote]");
        if (voteBtn) return void vote(voteBtn, voteBtn.dataset.vote ?? "");
        const watch = target.closest<HTMLButtonElement>("[data-video]");
        if (watch) return playVideo(watch);
        if (target.closest("[data-toggle]")) {
          const card = target.closest<HTMLElement>(".bug");
          const id = card?.dataset.bug;
          if (!card || !id) return;
          const open = !card.classList.contains("open");
          if (open) expanded.add(id);
          else expanded.delete(id);
          card.classList.toggle("open", open);
          card.querySelector(".bugtoggle")?.setAttribute("aria-expanded", open ? "true" : "false");
          const body = card.querySelector<HTMLElement>(".bugbody");
          if (body) body.hidden = !open;
          if (!open) body?.querySelector(".bugplayer")?.replaceChildren();
        }
      });
      focusId = route.view === "bug" ? route.id : null;
      void (async () => {
        try {
          const res = await fetch("content/bugs.json", { cache: "no-cache" });
          if (!res.ok) throw new Error(String(res.status));
          const doc = (await res.json()) as BugList;
          if (run !== alive) return;
          list = doc;
        } catch {
          if (run !== alive || !host) return;
          setHtml(qs(host, "#buglist"), html`<p class="note warn">${c.t("bugs.loadError")}</p>`);
          qs(host, "#buglist").removeAttribute("aria-busy");
          return;
        }
        qs(root, "#buglist").removeAttribute("aria-busy");
        renderList();
        scrollToFocus();
        void loadVotes(run);
      })();
    },
    update(route) {
      open(route);
    },
    unmount() {
      alive++;
      if (host) host.textContent = "";
      host = null;
      ctx = null;
      list = null;
      votes = null;
      votesDown = false;
      expanded.clear();
    },
  };
}
