// Suggestions: a short form that opens a new GitHub issue on the site's repo with the text filled in. The site is
// static, so it stores nothing itself (Rob's choice, Dec 6, 2026: GitHub Issues). Nothing is sent until the visitor
// submits the issue on GitHub.
import type { Ctx, Page } from "../../app/context";
import { config } from "../../config";
import { html, qs, setHtml } from "../../core/dom";
import type { Key } from "../../core/i18n";
import { PAGE_LABELS } from "..";

/** The issue's title and body, in English for whoever reads the repo; the visitor's own words are kept as written. */
export function issueUrl(kind: "idea" | "wrong", page: string, title: string, details: string, build: string, lang: string): string {
  const head = kind === "idea" ? "[Idea]" : "[Wrong]";
  const body = [`**Page:** ${page}`, `**Kind:** ${kind === "idea" ? "Idea" : "Something is wrong"}`, "", details.trim(), "", `---`, `Game build ${build}, site language ${lang}`].join("\n");
  const params = new URLSearchParams({ title: `${head} ${title.trim()}`, body });
  return `${config.repoUrl}/issues/new?${params.toString()}`;
}

export function suggestPage(): Page {
  let host: HTMLElement | null = null;
  return {
    mount(root: HTMLElement, ctx: Ctx) {
      host = root;
      const { t, data, lang } = ctx;
      const pages = (Object.entries(PAGE_LABELS) as [string, Key][]).filter(([id]) => id !== "path" && id !== "suggest" && id !== "privacy");
      setHtml(
        root,
        html`<h1>${t("nav.suggest")}</h1>
          <p class="lede">${t("suggest.intro")}</p>
          <form class="suggest" id="sform">
            <label><span>${t("suggest.page")}</span>
              <select id="spage">
                <option value="General">${t("suggest.general")}</option>
                ${pages.map(([id, key]) => html`<option value="${id}">${t(key)}</option>`)}
              </select>
            </label>
            <fieldset><legend>${t("suggest.kind")}</legend>
              <label class="chk"><input type="radio" name="skind" value="idea" checked> ${t("suggest.idea")}</label>
              <label class="chk"><input type="radio" name="skind" value="wrong"> ${t("suggest.wrong")}</label>
            </fieldset>
            <label><span>${t("suggest.title")}</span><input id="stitle" type="text" maxlength="120" required></label>
            <label><span>${t("suggest.details")}</span><textarea id="sdetails" rows="7" maxlength="4000" placeholder="${t("suggest.detailsHint")}"></textarea></label>
            <div class="sactions">
              <button type="submit" class="btn" id="ssend">${t("suggest.send")}</button>
              <a href="${config.repoUrl}/issues" target="_blank" rel="noopener">${t("suggest.existing")}</a>
            </div>
            <p class="alt">${t("suggest.note")}</p>
          </form>`,
      );
      const form = qs<HTMLFormElement>(root, "#sform");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = qs<HTMLInputElement>(root, "#stitle");
        if (!title.value.trim()) {
          title.focus();
          return;
        }
        const kind = (form.querySelector<HTMLInputElement>("input[name=skind]:checked")?.value ?? "idea") as "idea" | "wrong";
        const url = issueUrl(kind, qs<HTMLSelectElement>(root, "#spage").value, title.value, qs<HTMLTextAreaElement>(root, "#sdetails").value, data.meta.game_build, lang.code);
        window.open(url, "_blank", "noopener");
      });
    },
    unmount() {
      if (host) host.textContent = "";
      host = null;
    },
  };
}
