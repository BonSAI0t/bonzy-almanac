// "Live now" on Twitch. Asks Twitch's public GraphQL endpoint for every login at once; if that fails, a
// second service answers for the first login only. Any failure leaves the last known state alone.

export type LiveState = Record<string, boolean>;

// Twitch's own web client id, as used by twitch.tv for signed-out visitors.
const TWITCH_CLIENT_ID = "kimne78kx3ncx6brgo4mv6wki5h1ko";

async function fromTwitch(logins: readonly string[]): Promise<LiveState> {
  const query = `query{${logins.map((l, i) => `u${i}:user(login:${JSON.stringify(l)}){stream{type}}`).join(" ")}}`;
  const response = await fetch("https://gql.twitch.tv/gql", {
    method: "POST",
    cache: "no-store",
    headers: { "Client-ID": TWITCH_CLIENT_ID, "Content-Type": "text/plain;charset=UTF-8" },
    body: JSON.stringify({ query }),
  });
  if (!response.ok) throw new Error(`twitch ${response.status}`);
  const body = (await response.json()) as { data?: Record<string, { stream?: { type?: string } | null } | null> };
  if (!body.data || !body.data.u0) throw new Error("twitch: no data");
  const state: LiveState = {};
  logins.forEach((login, i) => {
    state[login] = body.data?.[`u${i}`]?.stream?.type === "live";
  });
  return state;
}

async function fromDecApi(login: string): Promise<boolean> {
  const response = await fetch(`https://decapi.me/twitch/uptime/${encodeURIComponent(login)}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`decapi ${response.status}`);
  const text = (await response.text()).trim();
  return /^\d+\s+(second|minute|hour|day)s?\b/i.test(text) && !/offline/i.test(text);
}

export async function checkLive(logins: readonly string[]): Promise<LiveState> {
  const unique = [...new Set(logins.map((l) => l.toLowerCase()))];
  const first = unique[0];
  if (!first) return {};
  try {
    return await fromTwitch(unique);
  } catch {
    try {
      return { [first]: await fromDecApi(first) };
    } catch {
      return {};
    }
  }
}

export type Live = {
  /** Last known state for one login; false until the first answer. */
  isLive(login: string): boolean;
  /** Adds logins to watch and checks again straight away if any is new. */
  watch(logins: readonly string[]): void;
  /** Calls fn after every check. Returns a function that stops the calls. */
  subscribe(fn: () => void): () => void;
};

/** One watcher for the whole site: the first login is the site's own channel; pages add the ones they show. */
export function startLive(firstLogin: string, intervalMs: number): Live {
  const logins = [firstLogin.toLowerCase()];
  const state: LiveState = {};
  const listeners = new Set<() => void>();
  const run = (): void => {
    void checkLive(logins).then((answer) => {
      Object.assign(state, answer);
      listeners.forEach((fn) => fn());
    });
  };
  run();
  window.setInterval(run, intervalMs);
  return {
    isLive: (login) => state[login.toLowerCase()] === true,
    watch(more) {
      const added = more.map((l) => l.toLowerCase()).filter((l) => !logins.includes(l));
      if (!added.length) return;
      logins.push(...added);
      run();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
