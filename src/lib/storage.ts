/** localStorage that never throws (private mode, blocked storage, quota). */
export const storage = {
  get<T>(key: string, parse: (raw: unknown) => T | null): T | null {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? null : parse(JSON.parse(raw));
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable: the app still works, it just forgets on reload */
    }
  },
  remove(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

/** A short random ID, e.g. for chat IDs and message IDs. */
export const randomId = (prefix: string): string => {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 14)}`;
};
