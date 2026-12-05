// Credits: who suggested what, with links and a live indicator for each Twitch channel.
import content from "../../../../content/credits.json";
import type { Ctx, Page } from "../../app/context";
import { config } from "../../config";
import { localized, type Localized } from "../../core/content";
import { html, setHtml, type Raw } from "../../core/dom";

type Idea = { text: Localized; link?: { href: string; label: string }; after?: Localized };
type Credit = { name: string; twitch?: string; youtube?: string; reddit?: string; ideas: Idea[] };

const CREDITS: Credit[] = content.credits;

const external = (href: string, text: string): Raw => html`<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

function ideaHtml(idea: Idea, code: string): Raw {
  const text = localized(idea.text, code);
  if (!idea.link) return html`<li>${text}</li>`;
  // The link reads as part of the sentence: text, a space, the link, then whatever follows it.
  return html`<li>${text.trimEnd()} ${external(idea.link.href, idea.link.label)}${idea.after ? localized(idea.after, code) : null}</li>`;
}

function creditHtml(credit: Credit, ctx: Ctx): Raw {
  const login = credit.twitch?.toLowerCase();
  return html`<article class="credit">
    <div class="who">
      <h2>${credit.name}</h2>
      ${credit.twitch && login
        ? html`${external(`https://www.twitch.tv/${encodeURIComponent(credit.twitch)}`, `twitch.tv/${credit.twitch}`)}
            <span class="live-state" data-live="${login}"><i aria-hidden="true"></i><span></span></span>`
        : null}
      ${credit.youtube ? external(`https://www.youtube.com/${credit.youtube}`, `youtube.com/${credit.youtube}`) : null}
      ${credit.reddit ? external(`https://www.reddit.com/user/${encodeURIComponent(credit.reddit)}/`, `reddit.com/u/${credit.reddit}`) : null}
    </div>
    <ul>
      ${credit.ideas.map((idea) => ideaHtml(idea, ctx.lang.code))}
    </ul>
  </article>`;
}

export function creditsPage(): Page {
  let host: HTMLElement | null = null;
  let unsubscribe: (() => void) | null = null;
  return {
    mount(root, ctx) {
      host = root;
      setHtml(
        root,
        html`<h1>${ctx.t("nav.credits")}</h1>
          <p class="note">${ctx.tHtml("credits.note", { link: external(config.twitchUrl, config.twitchLabel) })}</p>
          <div class="credits">${CREDITS.map((credit) => creditHtml(credit, ctx))}</div>`,
      );
      const showLive = (): void => {
        root.querySelectorAll<HTMLElement>("[data-live]").forEach((el) => {
          const on = ctx.live.isLive(el.dataset.live ?? "");
          el.classList.toggle("on", on);
          const label = el.querySelector("span");
          if (label) label.textContent = ctx.t(on ? "credits.liveNow" : "twitch.offline");
        });
      };
      showLive();
      unsubscribe = ctx.live.subscribe(showLive);
      ctx.live.watch(CREDITS.flatMap((credit) => (credit.twitch ? [credit.twitch] : [])));
    },
    unmount() {
      unsubscribe?.();
      unsubscribe = null;
      if (host) host.textContent = "";
      host = null;
    },
  };
}
