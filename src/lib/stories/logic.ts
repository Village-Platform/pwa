// The story rules, shared with Android. Pure functions: the clock and the seen set come from the caller.
import { ApiError } from "../../api/client";
import type { StoriesFeed, Story, StoryGroup } from "../../api/types";
import { arabicNumber } from "../format";

/** Authors asked for at a time. */
export const STORIES_PAGE = 20;
const MAX_LENGTH = 280;
/** The counter shows from this length. */
const COUNTER_FROM = 240;
const TEXT_MS = 5000;
const IMAGE_MS = 7000;
/** Text is never drawn smaller than this fraction of the frame's width. */
const MIN_FRACTION = 0.034;
/** The share of the width, at each edge, that moves to another story on a tap. */
const TAP_ZONE = 0.35;

/** `own`: the signed-in user's group. `unseen`: at least one of its stories has not been displayed. */
export type RowItem =
  | { kind: "add"; label: "yours" | "new"; guest: boolean }
  | { kind: "group"; group: StoryGroup; own: boolean; unseen: boolean };

/** Indexes into the groups and into that group's stories. */
export type Position = { group: number; story: number };

/** The groups without expired stories, and without authors that have none left. */
export const activeGroups = (groups: StoryGroup[], now: number): StoryGroup[] =>
  groups
    .map((group) => ({ ...group, stories: group.stories.filter((s) => Date.parse(s.expires_at) > now) }))
    .filter((group) => group.stories.length > 0);

/**
 * The Home row: the add circle, the user's own stories, unseen authors, then seen ones. Unseen first holds
 * inside each page: a page that arrives later goes after what is on screen, never before it.
 */
export function storyRow(
  feed: StoriesFeed | null,
  userId: number | null | undefined,
  seen: Set<number>,
  now: number,
): RowItem[] {
  if (!feed) return [];
  const items = activeGroups(feed.data, now).map((group) => ({
    kind: "group" as const,
    group,
    own: group.author.id === userId,
    unseen: group.stories.some((s) => !seen.has(s.id)),
  }));
  const own = items.filter((i) => i.own);
  const others = items.filter((i) => !i.own);
  const row: RowItem[] = [...own];
  for (let at = 0; at < others.length; at += STORIES_PAGE) {
    const page = others.slice(at, at + STORIES_PAGE);
    row.push(...page.filter((i) => i.unseen), ...page.filter((i) => !i.unseen));
  }
  const guest = userId == null;
  // A guest's circle leads to signing in; with nothing to watch there is no row (stories may be off).
  const add = guest ? items.length > 0 : feed.meta.can_post || (!!feed.meta.next_post_at && own.length === 0);
  if (add) row.unshift({ kind: "add", label: own.length > 0 ? "new" : "yours", guest });
  return row;
}

/** Where the viewer opens a group: the first unseen story, or the first. */
export const startIndex = (group: StoryGroup, seen: Set<number>) =>
  Math.max(
    0,
    group.stories.findIndex((s) => !seen.has(s.id)),
  );

/** The story a preview card shows: the one that a tap opens. */
export const previewStory = (group: StoryGroup, seen: Set<number>) => group.stories[startIndex(group, seen)];

/** The story after `pos`, or null past the last one. */
export function nextPosition(groups: StoryGroup[], { group, story }: Position): Position | null {
  if (story + 1 < (groups[group]?.stories.length ?? 0)) return { group, story: story + 1 };
  return group + 1 < groups.length ? { group: group + 1, story: 0 } : null;
}

/** The story before `pos`; the very first one stays. */
export function previousPosition(groups: StoryGroup[], pos: Position): Position {
  if (pos.story > 0) return { group: pos.group, story: pos.story - 1 };
  if (pos.group === 0) return pos;
  return { group: pos.group - 1, story: groups[pos.group - 1].stories.length - 1 };
}

function positionOf(groups: StoryGroup[], id: number): Position | null {
  for (let group = 0; group < groups.length; group++) {
    const story = groups[group].stories.findIndex((s) => s.id === id);
    if (story >= 0) return { group, story };
  }
  return null;
}

/** The first story at or after `pos` in `oldGroups` that `newGroups` still has, as a position there. */
function firstStillThere(oldGroups: StoryGroup[], newGroups: StoryGroup[], pos: Position): Position | null {
  let at: Position | null = oldGroups[pos.group]?.stories[pos.story] ? pos : null;
  while (at) {
    const found = positionOf(newGroups, oldGroups[at.group].stories[at.story].id);
    if (found) return found;
    at = nextPosition(oldGroups, at);
  }
  return null;
}

/** Where to go when `removedId` leaves `groups`, as a position in what is left; null when nothing follows. */
export function afterRemoval(groups: StoryGroup[], pos: Position, removedId: number): Position | null {
  const left = groups
    .map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== removedId) }))
    .filter((g) => g.stories.length > 0);
  return firstStillThere(groups, left, pos);
}

/** The same story in a reloaded feed; when it vanished, the next one that is still there. */
export const positionAfterReload = (oldGroups: StoryGroup[], newGroups: StoryGroup[], pos: Position) =>
  firstStillThere(oldGroups, newGroups, pos);

/** How long a story stays up. An image story's time starts when the image has loaded. */
export const storyDurationMs = (story: Pick<Story, "image_url">) => (story.image_url ? IMAGE_MS : TEXT_MS);

/** Font size as a fraction of the frame's width. */
export function storyTextFraction(length: number, hasImage: boolean) {
  const fraction = length <= 60 ? 0.075 : length <= 140 ? 0.06 : length <= 220 ? 0.05 : 0.044;
  return hasImage ? Math.min(fraction, 0.06) : fraction;
}

/** The next size to try when the text does not fit, never under the floor; null when already there. */
export const shrunkFraction = (fraction: number): number | null =>
  fraction > MIN_FRACTION ? Math.max(fraction * 0.9, MIN_FRACTION) : null;

/** Code points after trimming, as Android counts them. */
export const storyLength = (text: string) => [...text.trim()].length;

/** `next_post_at` from a `story_daily_limit` answer. */
export function nextPostAtOf(error: unknown): string | null {
  const at = error instanceof ApiError ? error.details?.next_post_at : null;
  return typeof at === "string" ? at : null;
}

/** A tap at `x` from the left edge. The app reads right to left, so the left side goes forward. */
export function tapAction(x: number, width: number): "next" | "previous" | "none" {
  if (x < width * TAP_ZONE) return "next";
  return x > width * (1 - TAP_ZONE) ? "previous" : "none";
}

/** 0..1 of the progress bar. */
export const progressOf = (elapsedMs: number, durationMs: number) => Math.min(1, Math.max(0, elapsedMs / durationMs));

/** The add sheet's story entry: for someone who can post now or later. */
export const showAddStoryEntry = (feed: StoriesFeed | null, signedIn: boolean) =>
  signedIn && !!feed && (feed.meta.can_post || !!feed.meta.next_post_at);

/** At most 280 code points, so an emoji is never cut in half. */
export const clampStoryText = (input: string) => [...input].slice(0, MAX_LENGTH).join("");

/** The characters left, shown from 240 on. */
export const counterText = (length: number): string | null =>
  length < COUNTER_FROM ? null : arabicNumber(MAX_LENGTH - length);
