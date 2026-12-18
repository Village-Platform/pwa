import { useSyncExternalStore } from "react";
import { Api } from "../api/endpoints";
import type { Envelope, FavoriteToggle } from "../api/types";
import { session } from "./session";

// What the user changed in this run (hearts now; reactions and comment counts with
// feat/article-engagement), kept as overrides on top of the server's flags so a change made on one
// screen shows on every screen at once (Android EngagementRepository). The server stays the source of
// truth: every list and page still carries `is_favorite`; an override only wins until the next sign-in
// or sign-out, which clears them all.
//
// TODO(feat/article-engagement): add `reactions: ReadonlyMap<number, ReactionState>` and
// `commentCounts: ReadonlyMap<number, number>` (by article id) to the state and EMPTY, with their
// actions below; subscribe, reset and the hooks already cover the whole state.

export type FavoriteKind = "firm" | "listing";

export interface EngagementState {
  /** Hearts changed in this run, keyed `${kind}:${id}`. */
  favorites: ReadonlyMap<string, boolean>;
}

const EMPTY: EngagementState = { favorites: new Map() };

let state = EMPTY;
const listeners = new Set<() => void>();
const set = (next: EngagementState) => {
  state = next;
  listeners.forEach((l) => l());
};

type Toggle = (id: number) => Promise<Envelope<FavoriteToggle>>;
/** [save, unsave] per kind. */
const FAVORITE_CALLS: Partial<Record<FavoriteKind, readonly [Toggle, Toggle]>> = {
  firm: [Api.favoriteFirm, Api.unfavoriteFirm],
  // TODO(feat/marketplace-browse): listing: [Api.favoriteListing, Api.unfavoriteListing],
};

const favKey = (kind: FavoriteKind, id: number) => `${kind}:${id}`;
const withFavorite = (key: string, value: boolean | undefined): EngagementState => {
  const favorites = new Map(state.favorites);
  if (value === undefined) favorites.delete(key);
  else favorites.set(key, value);
  return { ...state, favorites };
};

// Bumped by reset(): a reply that lands after a sign-out must not write into the next user's state.
let generation = 0;
// The latest change per heart: an older reply (a slow first tap after a quick second one) is ignored.
const latest = new Map<string, number>();
let seq = 0;

/** Forget every override (sign-in, sign-out, another account). */
function reset() {
  generation++;
  latest.clear();
  set(EMPTY);
}

/**
 * Saves or unsaves at once, then sets the heart to the server's answer. On failure the heart goes back
 * to what it showed before and the ApiError is rethrown (the caller toasts its message).
 * Resolves to the server's state.
 */
async function setFavorite(kind: FavoriteKind, id: number, favorite: boolean): Promise<boolean> {
  const calls = FAVORITE_CALLS[kind];
  if (!calls) throw new Error(`No favorite calls for ${kind}`);
  const key = favKey(kind, id);
  const before = state.favorites.get(key);
  const gen = generation;
  const mine = ++seq;
  latest.set(key, mine);
  set(withFavorite(key, favorite));
  const current = () => gen === generation && latest.get(key) === mine;
  try {
    const res = await calls[favorite ? 0 : 1](id);
    const saved = res.data?.is_favorite ?? favorite;
    if (current()) set(withFavorite(key, saved));
    return saved;
  } catch (e) {
    if (current()) set(withFavorite(key, before));
    throw e;
  }
}

export const engagement = {
  get: (): EngagementState => state,
  subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
  reset,
  setFavorite,
};

// Overrides belong to one account: drop them when the signed-in user changes.
let userId = session.get().user?.id ?? null;
session.subscribe(() => {
  const next = session.get().user?.id ?? null;
  if (next !== userId) {
    userId = next;
    reset();
  }
});

export const useEngagement = () => useSyncExternalStore(engagement.subscribe, engagement.get);

/** The heart to show: this run's change if any, else the server's flag. */
export const isFavoriteNow = (s: EngagementState, kind: FavoriteKind, id: number, server?: boolean | null) =>
  s.favorites.get(favKey(kind, id)) ?? !!server;

/** The live heart of one record. */
export const useIsFavorite = (kind: FavoriteKind, id: number, server?: boolean | null) =>
  isFavoriteNow(useEngagement(), kind, id, server);
