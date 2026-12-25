import { useSyncExternalStore } from "react";
import { Api } from "../../api/endpoints";
import type { StoriesFeed } from "../../api/types";
import { onUserChange } from "../session";
import { STORIES_PAGE } from "./logic";

// The latest stories feed, shared by the Home row, the viewer and the create page. It holds the pages
// read so far.

/** The most authors the server sends at once. */
const STORIES_MAX = 100;

interface State {
  feed: StoriesFeed | null;
  loading: boolean;
  /** A load has ended, well or not. Kept across accounts: it is about this visit to the app. */
  loadedOnce: boolean;
}

const EMPTY: State = { feed: null, loading: false, loadedOnce: false };

let state = EMPTY;
let inFlight: Promise<void> | null = null;
let moreInFlight: Promise<boolean> | null = null;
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

/** Whole pages, enough for what is loaded: a row scrolled far or an open viewer keeps its place. */
function wanted() {
  // The user's own group comes on top of a page: 21 authors can still be one page.
  const pages = Math.ceil(((state.feed?.data.length ?? 0) - 1) / STORIES_PAGE);
  return Math.min(STORIES_MAX, Math.max(1, pages) * STORIES_PAGE);
}

async function fetchFeed(asked: number) {
  for (;;) {
    const before = removals;
    const limit = wanted();
    const feed = await Api.stories(limit);
    if (asked !== generation) return;
    // A story was removed while this was on its way: the answer may still have it, so ask again.
    if (before !== removals) continue;
    // A page was added meanwhile: the answer is short of it.
    if (feed.meta.next_cursor && wanted() > limit) continue;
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

async function fetchMore(cursor: number, asked: number) {
  const more = await Api.stories(STORIES_PAGE, cursor);
  const feed = state.feed;
  // Reloaded or signed out meanwhile: this page no longer follows what is shown.
  if (asked !== generation || feed?.meta.next_cursor !== cursor) return false;
  // An author on both (they posted meanwhile) stays where they were.
  const known = new Set(feed.data.map((g) => g.author.id));
  set({ feed: { data: [...feed.data, ...more.data.filter((g) => !known.has(g.author.id))], meta: more.meta } });
  return true;
}

/** Adds the next page, if there is one. Calls made while it is on its way share it. True when the feed grew. */
export function loadMoreStories(): Promise<boolean> {
  if (moreInFlight) return moreInFlight;
  const cursor = state.feed?.meta.next_cursor;
  if (!cursor) return Promise.resolve(false);
  const mine: Promise<boolean> = fetchMore(cursor, generation)
    .catch(() => false)
    .finally(() => {
      if (moreInFlight === mine) moreInFlight = null;
    });
  moreInFlight = mine;
  return mine;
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
  moreInFlight = null;
  set({ ...EMPTY, loadedOnce: state.loadedOnce });
}

onUserChange(() => resetStories());

/** Test helper: show `feed` without asking the server. */
export function __setStoriesForTest(feed: StoriesFeed | null) {
  resetStories();
  set({ feed, loadedOnce: false });
}
