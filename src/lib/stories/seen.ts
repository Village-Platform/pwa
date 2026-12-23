import { useSyncExternalStore } from "react";

// Which stories this device has displayed: story id → when it expires (ms). Per device, not per account.
const KEY = "aghour.stories.seen";

type Entries = Record<string, number>;

/** The entries of stories that have not expired yet. */
export const prunedSeen = (entries: Entries, now: number): Entries =>
  Object.fromEntries(Object.entries(entries).filter(([, expires]) => typeof expires === "number" && expires > now));

function raw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function parse(text: string | null): Entries {
  try {
    const value = JSON.parse(text || "null");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

export function markSeen(id: number, expiresAt: string, now = Date.now()) {
  const entries = prunedSeen({ ...parse(raw()), [id]: Date.parse(expiresAt) }, now);
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {}
  listeners.forEach((l) => l());
}

// useSyncExternalStore needs the same Set back until what is stored changes.
let cachedText: string | null = null;
let cached = new Set<number>();
function seen() {
  const text = raw();
  if (text !== cachedText) {
    cachedText = text;
    cached = new Set(Object.keys(prunedSeen(parse(text), 0)).map(Number));
  }
  return cached;
}

export const useSeenStories = (): Set<number> => useSyncExternalStore(subscribe, seen);
