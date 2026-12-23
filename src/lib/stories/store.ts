import { useSyncExternalStore } from "react";
import { Api } from "../../api/endpoints";
import type { StoriesFeed } from "../../api/types";
import { onUserChange } from "../session";

// The latest stories feed, shared by the Home row, the viewer and the create page.

interface State {
  feed: StoriesFeed | null;
  loading: boolean;
}

const EMPTY: State = { feed: null, loading: false };

let state = EMPTY;
let inFlight: Promise<void> | null = null;
/** Bumped on reset, so an answer asked for by the previous account is dropped. */
let generation = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

/** Asks for the feed again. Calls made while one is on its way share it. A failure keeps the old feed. */
function reload(): Promise<void> {
  if (inFlight) return inFlight;
  const asked = generation;
  set({ loading: true });
  inFlight = Api.stories()
    .then(
      (feed) => {
        if (asked === generation) set({ feed });
      },
      () => {},
    )
    .finally(() => {
      if (asked !== generation) return;
      inFlight = null;
      set({ loading: false });
    });
  return inFlight;
}

export function useStories() {
  const { feed, loading } = useSyncExternalStore(subscribe, () => state);
  return { feed, loading, reload };
}

/** Drops a deleted or vanished story at once, and its author with the last one. */
export function removeStoryLocally(id: number) {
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
  set(EMPTY);
}

onUserChange(() => resetStories());

/** Test helper: show `feed` without asking the server. */
export function __setStoriesForTest(feed: StoriesFeed | null) {
  resetStories();
  set({ feed });
}
