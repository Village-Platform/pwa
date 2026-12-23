import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVisualViewportHeight } from "@/lib/useVisualViewportHeight";

describe("useVisualViewportHeight", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("falls back to the window's height and follows it", () => {
    vi.stubGlobal("visualViewport", null);
    vi.stubGlobal("innerHeight", 700);
    const { result } = renderHook(() => useVisualViewportHeight());
    expect(result.current).toBe(700);
    vi.stubGlobal("innerHeight", 500);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(result.current).toBe(500);
  });

  it.each(["resize", "scroll"])("follows %s of the visual viewport", (type) => {
    const viewport = Object.assign(new EventTarget(), { height: 640, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    const { result } = renderHook(() => useVisualViewportHeight());
    expect(result.current).toBe(640);
    viewport.height = 320;
    act(() => void viewport.dispatchEvent(new Event(type)));
    expect(result.current).toBe(320);
  });

  it("is not shrunk by zooming in", () => {
    vi.stubGlobal("visualViewport", Object.assign(new EventTarget(), { height: 320, scale: 2 }));
    const { result } = renderHook(() => useVisualViewportHeight());
    expect(result.current).toBe(640);
  });
});
