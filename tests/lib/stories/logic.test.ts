import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import type { StoriesFeed, Story, StoryGroup } from "@/api/types";
import { STORY_BACKGROUNDS, storyGradient } from "@/lib/stories/backgrounds";
import {
  activeGroups,
  afterRemoval,
  clampStoryText,
  counterText,
  nextPosition,
  nextPostAtOf,
  positionAfterReload,
  previousPosition,
  progressOf,
  showAddStoryEntry,
  shrunkFraction,
  startIndex,
  storyDurationMs,
  storyLength,
  storyRow,
  storyTextFraction,
  tapAction,
} from "@/lib/stories/logic";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const story = (id: number, over: Partial<Story> = {}): Story => ({
  id,
  text: "x",
  background: "green",
  image_url: null,
  created_at: "2026-12-23T10:00:00Z",
  expires_at: "2026-12-24T10:00:00Z",
  ...over,
});
const expired = (id: number) => story(id, { expires_at: "2026-12-23T11:00:00Z" });
const group = (authorId: number, ...stories: Story[]): StoryGroup => ({
  author: { id: authorId, name: `u${authorId}` },
  stories,
});
const feed = (data: StoryGroup[], meta: Partial<StoriesFeed["meta"]> = {}): StoriesFeed => ({
  data,
  meta: { can_post: false, next_post_at: null, ...meta },
});
const later = { next_post_at: "2026-12-24T09:00:00Z" };
const row = (f: StoriesFeed | null, userId: number | null, seen: number[] = []) =>
  storyRow(f, userId, new Set(seen), NOW).map((i) =>
    i.kind === "add" ? `add:${i.label}${i.guest ? ":guest" : ""}` : `${i.group.author.id}${i.own ? ":own" : ""}`,
  );

describe("storyRow", () => {
  const two = [group(2, story(20)), group(3, story(30))];

  it("gives a guest the add circle only when there are stories", () => {
    expect(row(feed(two), null)).toEqual(["add:yours:guest", "2", "3"]);
    expect(row(feed([]), null)).toEqual([]);
  });

  it("puts the add circle first for someone who can post", () => {
    expect(row(feed([], { can_post: true }), 1)).toEqual(["add:yours"]);
    expect(row(feed(two, { can_post: true }), 1)).toEqual(["add:yours", "2", "3"]);
  });

  it("says «new» when the user's own group is also in the row, which comes second", () => {
    const f = feed([group(2, story(20)), group(1, story(10))], { can_post: true });
    expect(row(f, 1)).toEqual(["add:new", "1:own", "2"]);
  });

  it("follows next_post_at for someone who cannot post", () => {
    expect(row(feed(two, later), 1)).toEqual(["add:yours", "2", "3"]);
    expect(row(feed([...two, group(1, story(10))], later), 1)).toEqual(["1:own", "2", "3"]);
    expect(row(feed([]), 1)).toEqual([]);
  });

  it("orders unseen authors before all-seen ones, each in server order", () => {
    const f = feed([group(2, story(20)), group(3, story(30)), group(4, story(40)), group(5, story(50))]);
    expect(row(f, 1, [20, 40])).toEqual(["3", "5", "2", "4"]);
  });

  it("marks a group unseen while one story is unseen", () => {
    const items = storyRow(feed([group(2, story(1), story(2))]), 5, new Set([1]), NOW);
    expect(items[0]).toMatchObject({ kind: "group", unseen: true, own: false });
    expect(storyRow(feed([group(2, story(1))]), 5, new Set([1]), NOW)[0]).toMatchObject({ unseen: false });
  });

  it("drops expired stories and emptied authors", () => {
    const f = feed([group(2, expired(1)), group(3, expired(2), story(3))]);
    expect(row(f, 1)).toEqual(["3"]);
    expect(activeGroups(f.data, NOW).map((g) => g.stories.map((s) => s.id))).toEqual([[3]]);
  });

  it("is empty without a feed", () => {
    expect(row(null, 1)).toEqual([]);
  });
});

describe("positions", () => {
  const groups = [group(1, story(1), story(2)), group(2, story(3), story(4))];

  it("starts at the first unseen story, or the first", () => {
    expect(startIndex(groups[0], new Set([1]))).toBe(1);
    expect(startIndex(groups[0], new Set([1, 2]))).toBe(0);
    expect(startIndex(groups[0], new Set())).toBe(0);
  });

  it("moves forward inside and across groups and ends with null", () => {
    expect(nextPosition(groups, { group: 0, story: 0 })).toEqual({ group: 0, story: 1 });
    expect(nextPosition(groups, { group: 0, story: 1 })).toEqual({ group: 1, story: 0 });
    expect(nextPosition(groups, { group: 1, story: 1 })).toBeNull();
  });

  it("moves back to the earlier group's last story and stays at the start", () => {
    expect(previousPosition(groups, { group: 1, story: 1 })).toEqual({ group: 1, story: 0 });
    expect(previousPosition(groups, { group: 1, story: 0 })).toEqual({ group: 0, story: 1 });
    expect(previousPosition(groups, { group: 0, story: 0 })).toEqual({ group: 0, story: 0 });
  });

  it("finds what follows a removed story", () => {
    expect(afterRemoval([group(1, story(1), story(2), story(3))], { group: 0, story: 1 }, 2)).toEqual({
      group: 0,
      story: 1,
    });
    expect(afterRemoval(groups, { group: 0, story: 1 }, 2)).toEqual({ group: 1, story: 0 });
    expect(afterRemoval([group(1, story(1)), group(2, story(3))], { group: 0, story: 0 }, 1)).toEqual({
      group: 0,
      story: 0,
    });
    expect(afterRemoval([group(1, story(1))], { group: 0, story: 0 }, 1)).toBeNull();
    expect(afterRemoval(groups, { group: 1, story: 1 }, 4)).toBeNull();
  });

  it("follows the same story through a reload, or moves on when it vanished", () => {
    const reordered = [groups[1], groups[0]];
    expect(positionAfterReload(groups, reordered, { group: 0, story: 1 })).toEqual({ group: 1, story: 1 });
    const without2 = [group(1, story(1)), groups[1]];
    expect(positionAfterReload(groups, without2, { group: 0, story: 1 })).toEqual({ group: 1, story: 0 });
    expect(positionAfterReload(groups, [group(1, story(1))], { group: 0, story: 1 })).toBeNull();
    expect(positionAfterReload(groups, [], { group: 0, story: 0 })).toBeNull();
  });
});

describe("timing and text", () => {
  it("gives images longer", () => {
    expect(storyDurationMs(story(1))).toBe(5000);
    expect(storyDurationMs(story(1, { image_url: "/a.jpg" }))).toBe(7000);
  });

  it("sizes text by length, capped over an image", () => {
    expect([60, 61, 140, 141, 220, 221].map((n) => storyTextFraction(n, false))).toEqual([
      0.075, 0.06, 0.06, 0.05, 0.05, 0.044,
    ]);
    expect(storyTextFraction(10, true)).toBe(0.06);
    expect(storyTextFraction(221, true)).toBe(0.044);
  });

  it("shrinks down to the floor", () => {
    expect(shrunkFraction(0.044)).toBeCloseTo(0.0396);
    expect(shrunkFraction(0.036)).toBe(0.034);
    expect(shrunkFraction(0.034)).toBeNull();
  });

  it("counts trimmed code points", () => {
    expect(storyLength("  مرحبا 👋 ")).toBe(7);
  });

  it("cuts at 280 code points without splitting an emoji", () => {
    expect(clampStoryText("a".repeat(279) + "👋👋")).toBe("a".repeat(279) + "👋");
    expect(clampStoryText("abc")).toBe("abc");
  });

  it("shows the remaining count from 240", () => {
    expect(counterText(239)).toBeNull();
    expect(counterText(240)).toBe("٤٠");
    expect(counterText(280)).toBe("٠");
  });

  it("splits taps with the left edge as next", () => {
    expect([10, 50, 90].map((x) => tapAction(x, 100))).toEqual(["next", "none", "previous"]);
  });

  it("clamps progress", () => {
    expect([-5, 2500, 9000].map((ms) => progressOf(ms, 5000))).toEqual([0, 0.5, 1]);
  });
});

describe("the rest", () => {
  it("reads next_post_at only from an ApiError", () => {
    const at = "2026-12-24T09:00:00Z";
    expect(nextPostAtOf(new ApiError("x", { details: { next_post_at: at } }))).toBe(at);
    expect(nextPostAtOf(new ApiError("x", { details: { next_post_at: [at] } }))).toBeNull();
    expect(nextPostAtOf(new ApiError("x"))).toBeNull();
    expect(nextPostAtOf({ details: { next_post_at: at } })).toBeNull();
    expect(nextPostAtOf(null)).toBeNull();
  });

  it("offers the add-sheet entry to those who can post now or later", () => {
    expect(showAddStoryEntry(feed([], { can_post: true }), true)).toBe(true);
    expect(showAddStoryEntry(feed([], later), true)).toBe(true);
    expect(showAddStoryEntry(feed([]), true)).toBe(false);
    expect(showAddStoryEntry(feed([], { can_post: true }), false)).toBe(false);
    expect(showAddStoryEntry(null, true)).toBe(false);
  });

  it("lists the backgrounds in order and draws unknown ones green", () => {
    expect(STORY_BACKGROUNDS).toEqual(["green", "teal", "blue", "purple", "pink", "red", "orange", "slate"]);
    expect(storyGradient("blue")).toEqual(["#3B82F6", "#1E3A8A"]);
    expect(storyGradient("neon")).toEqual(storyGradient("green"));
    expect(storyGradient("toString")).toEqual(["#2E9E6B", "#14613F"]);
  });
});
