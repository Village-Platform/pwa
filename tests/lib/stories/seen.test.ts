import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { markSeen, prunedSeen, useSeenStories } from "@/lib/stories/seen";

const KEY = "aghour.stories.seen";
const NOW = Date.parse("2026-12-23T12:00:00Z");
const later = "2026-12-24T12:00:00Z";
const stored = () => JSON.parse(localStorage.getItem(KEY) || "null");

describe("seen stories", () => {
  it("marks a story and updates the hook", () => {
    const { result } = renderHook(() => useSeenStories());
    expect(result.current.size).toBe(0);
    act(() => markSeen(7, later, NOW));
    expect([...result.current]).toEqual([7]);
    expect(stored()).toEqual({ "7": Date.parse(later) });
  });

  it("is read back from localStorage by a fresh module", async () => {
    markSeen(7, later, NOW);
    vi.resetModules();
    const fresh = await import("@/lib/stories/seen");
    const { result } = renderHook(() => fresh.useSeenStories());
    expect([...result.current]).toEqual([7]);
  });

  it("prunes expired entries on every write", () => {
    localStorage.setItem(KEY, JSON.stringify({ "1": NOW - 1, "2": NOW + 1 }));
    markSeen(3, later, NOW);
    expect(Object.keys(stored())).toEqual(["2", "3"]);
    expect(prunedSeen({ a: NOW, b: NOW + 1 }, NOW)).toEqual({ b: NOW + 1 });
  });

  it("ignores broken JSON and odd values", () => {
    localStorage.setItem(KEY, "{nope");
    expect(renderHook(() => useSeenStories()).result.current.size).toBe(0);
    markSeen(3, later, NOW);
    expect(Object.keys(stored())).toEqual(["3"]);
    localStorage.setItem(KEY, JSON.stringify({ "4": "soon" }));
    expect(renderHook(() => useSeenStories()).result.current.size).toBe(0);
  });
});
