// Site-wide settings. Names and addresses, no behavior.
export const config = {
  siteName: "The Bonzy Almanac",
  /** The site's version, shown on the header stamp. */
  siteVersion: "v2",
  /** The live address (D8). Used only where an absolute URL is required: SEO files, canonical link, share tags. */
  siteUrl: "https://bonsai0t.github.io/bonzy-almanac/",
  /** Host of the live site; the view counter counts visits only there, never in tests or local builds. */
  liveHost: "bonsai0t.github.io",
  googleSiteVerification: "dY91H2VxLwU6TJjpbKEWOLFXAqJRJdTSWkLd7M6u7LM",
  /** GoatCounter site (BACKLOG.md, v1 fixes): counting script and the public total for the footer. */
  goatcounter: { count: "https://bonalmanac.goatcounter.com/count", total: "https://bonalmanac.goatcounter.com/counter/TOTAL.json", script: "https://gc.zgo.at/count.js" },
  /** Game images live in the static repo (D16); every image URL is built from this. */
  staticBase: "https://bonsai0t.github.io/bonzy-almanac-static/",
  /** The Indie Stone's credit for game images (D7), shown prominently with them. Copied from section 2.2 of their
   *  terms (last updated Oct 6, 2022), in English as they wrote it; only the "(" their page lacks before the
   *  address is added. Its parts are split here so the two links can be links. */
  indieStoneCredit: {
    before: "Thanks to The Indie Stone for creating Project Zomboid (",
    siteUrl: "https://projectzomboid.com/",
    middle: "), which made this possible. This is an unofficial fan production for non-commercial purposes made under the ",
    termsLabel: "Indie Stone Terms",
    termsUrl: "https://projectzomboid.com/blog/support/terms-conditions/",
  },
  /** The site's code repo; the Suggestions page opens new issues there. */
  repoUrl: "https://github.com/BonSAI0t/bonzy-almanac",
  twitchLogin: "sogoodbonzy",
  twitchUrl: "https://www.twitch.tv/sogoodbonzy",
  twitchLabel: "twitch.tv/sogoodbonzy",
  /** Shown instead of the address where the header is narrow. */
  twitchShortLabel: "Twitch",
  mitUrl: "https://opensource.org/license/mit",
  liveCheckMs: 120_000,
} as const;
