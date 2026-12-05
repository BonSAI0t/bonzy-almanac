// The Indie Stone's credit sentence (D7), in English as their terms give it, with its two links. Every page
// carries it in the footer, since item and trait icons appear across the site; the map page also shows it
// under the map.
import { config } from "../config";
import { html, type Raw } from "../core/dom";

export function indieCreditHtml(cls: string, id?: string): Raw {
  const c = config.indieStoneCredit;
  return html`<p class="${cls}" ${id ? html`id="${id}"` : null} lang="en">${c.before}<a href="${c.siteUrl}" rel="noopener">${c.siteUrl}</a>${c.middle}<a href="${c.termsUrl}" rel="noopener">${c.termsLabel}</a></p>`;
}
