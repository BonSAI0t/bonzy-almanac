// Privacy: what the site and the services it uses do with information about visitors (content/privacy.json).
// Linked from every footer, and the privacy link of the lab's YouTube upload app (D19). Not in the page tabs.
import content from "../../../../content/privacy.json";
import type { Page } from "../../app/context";
import { localized, type Localized } from "../../core/content";
import { html, setHtml } from "../../core/dom";
import { formatDate } from "../../core/format";

type Section = { title: Localized; body: Localized[]; links: string[] };
const DOC: { updated: string; intro: Localized; sections: Section[] } = content;

/** A link's label is its address without the scheme: the same in every language. */
const label = (href: string): string => href.replace(/^https:\/\//, "").replace(/\/$/, "");

export function privacyPage(): Page {
  let host: HTMLElement | null = null;
  return {
    mount(root, ctx) {
      host = root;
      const code = ctx.lang.code;
      setHtml(
        root,
        html`<article class="privacy">
          <h1>${ctx.t("nav.privacy")}</h1>
          <p class="note">${ctx.t("privacy.updated", { date: formatDate(DOC.updated, ctx.lang.html) })}</p>
          <p class="lede">${localized(DOC.intro, code)}</p>
          ${DOC.sections.map(
            (s) => html`<section>
              <h2>${localized(s.title, code)}</h2>
              ${s.body.map((b) => html`<p>${localized(b, code)}</p>`)}
              ${s.links.length ? html`<ul class="privlinks">${s.links.map((href) => html`<li><a href="${href}" target="_blank" rel="noopener">${label(href)}</a></li>`)}</ul>` : null}
            </section>`,
          )}
        </article>`,
      );
    },
    unmount() {
      if (host) host.textContent = "";
      host = null;
    },
  };
}
