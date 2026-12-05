// localStorage with v1's "bz_" keys, so saved builds and settings carry over (ARCHITECTURE.md, Persistence).

export type Store = {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
  remove(key: string): void;
};

const PREFIX = "bz_";

/** Storage can be missing or blocked (private mode, embedded previews); every call then quietly does nothing. */
export function createStore(storage: Storage | null): Store {
  return {
    get<T>(key: string, fallback: T): T {
      try {
        const value = storage?.getItem(PREFIX + key);
        return value == null ? fallback : (JSON.parse(value) as T);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        storage?.setItem(PREFIX + key, JSON.stringify(value));
      } catch {
        /* storage full or blocked */
      }
    },
    remove(key) {
      try {
        storage?.removeItem(PREFIX + key);
      } catch {
        /* blocked */
      }
    },
  };
}

export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
