import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoriesFeed, Story } from "@/api/types";
import { session } from "@/lib/session";
import {
  __setStoriesForTest,
  loadMoreStories,
  reloadFresh,
  removeStoryLocally,
  resetStories,
  useStories,
} from "@/lib/stories/store";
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

  /** Each request stays open until the test answers it. */
  function heldRequests() {
    const answers: ((r: Response) => void)[] = [];
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const answer = async (index: number, body: StoriesFeed) => {
      await vi.waitFor(() => expect(answers.length).toBeGreaterThan(index));
      answers[index](json(200, body));
    };
    return { spy, answer };
  }
  const ids = (f: StoriesFeed | null) => f?.data.flatMap((g) => g.stories.map((s) => s.id));
  const without1: StoriesFeed = { ...feed, data: [{ ...feed.data[0], stories: [story(2)] }, feed.data[1]] };

  it("does not let an older answer bring a removed story back", async () => {
    __setStoriesForTest(feed);
    const { spy, answer } = heldRequests();
    const { result } = renderHook(() => useStories());
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.reload();
    });
    act(() => removeStoryLocally(1));
    await act(() => answer(0, feed));
    expect(ids(result.current.feed)).toEqual([2, 3]);
    expect(result.current.loading).toBe(true);
    await act(async () => {
      await answer(1, without1);
      await pending;
    });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(ids(result.current.feed)).toEqual([2, 3]);
    expect(result.current.loading).toBe(false);
  });

  it("asks again for a fresh reload while a request is on its way, once for all callers", async () => {
    const { spy, answer } = heldRequests();
    const { result } = renderHook(() => useStories());
    let done = 0;
    let fresh!: Promise<unknown>;
    act(() => {
      result.current.reload();
      fresh = Promise.all([reloadFresh().then(() => done++), reloadFresh().then(() => done++)]);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    await act(() => answer(0, feed));
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(done).toBe(0);
    await act(async () => {
      await answer(1, without1);
      await fresh;
    });
    expect(done).toBe(2);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(ids(result.current.feed)).toEqual([2, 3]);
  });

  it("asks at once for a fresh reload when nothing is on its way", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, feed));
    const { result } = renderHook(() => useStories());
    await act(() => reloadFresh());
    expect(spy).toHaveBeenCalledTimes(1);
    expect(result.current.feed).toEqual(feed);
  });

  it("adds the next page once, without repeating an author", async () => {
    const paged = (f: StoriesFeed, next_cursor: number | null) => ({ ...f, meta: { ...f.meta, next_cursor } });
    __setStoriesForTest(paged(feed, 1));
    const { spy, answer } = heldRequests();
    const { result } = renderHook(() => useStories());
    const both = Promise.all([loadMoreStories(), loadMoreStories()]);
    const extra = { author: { ...feed.data[0].author, id: 99 }, stories: [story(4)] };
    await act(async () => {
      await answer(0, paged({ ...feed, data: [feed.data[0], extra] }, null));
      expect(await both).toEqual([true, true]);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ids(result.current.feed)).toEqual([1, 2, 3, 4]);
    expect(await loadMoreStories()).toBe(false);
  });

  it("drops a page asked for by the previous account", async () => {
    const paged = { ...feed, meta: { ...feed.meta, next_cursor: 1 } };
    __setStoriesForTest(paged);
    const { answer } = heldRequests();
    const { result } = renderHook(() => useStories());
    const more = loadMoreStories();
    act(() => __setStoriesForTest(paged));
    await answer(0, { ...feed, data: [{ ...feed.data[0], author: { ...feed.data[0].author, id: 99 } }] });
    expect(await more).toBe(false);
    expect(ids(result.current.feed)).toEqual([1, 2, 3]);
  });
});
