import { useSyncExternalStore } from "react";
import { Api } from "../../api/endpoints";
import type { StoriesFeed } from "../../api/types";
import { onUserChange } from "../session";

// The latest stories feed, shared by the Home row, the viewer and the create page.

interface State {
  feed: StoriesFeed | null;
  loading: boolean;
  /** A load has ended, well or not. Kept across accounts: it is about this visit to the app. */
  loadedOnce: boolean;
}

const EMPTY: State = { feed: null, loading: false, loadedOnce: false };

let state = EMPTY;
let inFlight: Promise<void> | null = null;
/** Bumped on reset, so an answer asked for by the previous account is dropped. */
let generation = 0;
/** Bumped on a local removal, so an answer asked for before it is not shown. */
let removals = 0;
let followUp: { after: Promise<void>; done: Promise<void> } | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

async function fetchFeed(asked: number) {
  for (;;) {
    const before = removals;
    const feed = await Api.stories();
    if (asked !== generation) return;
    // A story was removed while this was on its way: the answer may still have it, so ask again.
    if (before !== removals) continue;
    set({ feed });
    return;
  }
}

/** Asks for the feed again. Calls made while one is on its way share it. A failure keeps the old feed. */
function reload(): Promise<void> {
  if (inFlight) return inFlight;
  const asked = generation;
  set({ loading: true });
  inFlight = fetchFeed(asked)
    .catch(() => {})
    .finally(() => {
      if (asked !== generation) return;
      inFlight = null;
      set({ loading: false, loadedOnce: true });
    });
  return inFlight;
}

/**
 * A reload that asks the server after this call, for use after a change (a posted story). A request
 * already on its way is waited for first; callers waiting for the same one share the follow-up.
 */
export function reloadFresh(): Promise<void> {
  const current = inFlight;
  if (!current) return reload();
  if (followUp?.after !== current) followUp = { after: current, done: current.then(reload) };
  return followUp.done;
}

export function useStories() {
  const { feed, loading, loadedOnce } = useSyncExternalStore(subscribe, () => state);
  return { feed, loading, loadedOnce, reload };
}

/** Drops a deleted or vanished story at once, and its author with the last one. */
export function removeStoryLocally(id: number) {
  removals += 1;
  if (!state.feed) return;
  const data = state.feed.data
    .map((group) => ({ ...group, stories: group.stories.filter((s) => s.id !== id) }))
    .filter((group) => group.stories.length > 0);
  set({ feed: { ...state.feed, data } });
}

/** Forgets the feed: `can` and `meta` belong to one account. */
export function resetStories() {
  generation += 1;
  inFlight = null;
  set({ ...EMPTY, loadedOnce: state.loadedOnce });
}

onUserChange(() => resetStories());

/** Test helper: show `feed` without asking the server. */
export function __setStoriesForTest(feed: StoriesFeed | null) {
  resetStories();
  set({ feed, loadedOnce: false });
}
