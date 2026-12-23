import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoriesFeed, Story } from "@/api/types";
import { session } from "@/lib/session";
import { __setStoriesForTest, removeStoryLocally, resetStories, useStories } from "@/lib/stories/store";
import { json, testUser } from "../../helpers";

const story = (id: number): Story => ({
  id,
  text: "x",
  background: "green",
  image_url: null,
  created_at: "2026-12-23T10:00:00Z",
  expires_at: "2026-12-24T10:00:00Z",
});
const feed: StoriesFeed = {
  data: [
    { author: { id: 2, name: "a" }, stories: [story(1), story(2)] },
    { author: { id: 3, name: "b" }, stories: [story(3)] },
  ],
  meta: { can_post: true, next_post_at: null },
};

beforeEach(() => {
  session.signIn({ token: "token", user: testUser() });
  resetStories();
  vi.restoreAllMocks();
});

describe("stories store", () => {
  it("loads the feed", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, feed));
    const { result } = renderHook(() => useStories());
    expect(result.current.feed).toBeNull();
    await act(() => result.current.reload());
    expect(result.current.feed).toEqual(feed);
    expect(result.current.loading).toBe(false);
  });

  it("keeps the feed when a reload fails", async () => {
    __setStoriesForTest(feed);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    const { result } = renderHook(() => useStories());
    await act(() => result.current.reload());
    expect(result.current.feed).toEqual(feed);
    expect(result.current.loading).toBe(false);
  });

  it("shares one request between concurrent reloads", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, feed));
    const { result } = renderHook(() => useStories());
    await act(() => Promise.all([result.current.reload(), result.current.reload()]));
    expect(spy).toHaveBeenCalledTimes(1);
    await act(() => result.current.reload());
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("removes a story, and the author with the last one", () => {
    __setStoriesForTest(feed);
    const { result } = renderHook(() => useStories());
    act(() => removeStoryLocally(1));
    act(() => removeStoryLocally(3));
    expect(result.current.feed?.data.map((g) => g.stories.map((s) => s.id))).toEqual([[2]]);
  });

  it("forgets everything on reset, including an answer still on its way", async () => {
    let answer!: (r: Response) => void;
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    __setStoriesForTest(feed);
    const { result } = renderHook(() => useStories());
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.reload();
    });
    act(() => resetStories());
    expect(result.current.feed).toBeNull();
    expect(result.current.loading).toBe(false);
    await act(async () => {
      answer(json(200, feed));
      await pending;
    });
    expect(result.current.feed).toBeNull();
  });

  it("resets when another account signs in", () => {
    __setStoriesForTest(feed);
    const { result } = renderHook(() => useStories());
    act(() => session.signIn({ token: "other", user: testUser({ id: 9 }) }));
    expect(result.current.feed).toBeNull();
  });
});
