import { StrictMode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBackToClose } from "@/lib/useBackToClose";

// Lets the delayed push (or a queued popstate) happen.
const tick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

describe("useBackToClose", () => {
  beforeEach(() => {
    history.replaceState({ page: 1 }, "");
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    // Unmounting queues a history.back(): let it land here, not in the next test.
    cleanup();
    await tick();
  });

  it("pushes one entry on mount, keeping the page's state, also under StrictMode", async () => {
    const push = vi.spyOn(history, "pushState");
    renderHook(() => useBackToClose("viewer", vi.fn()), { wrapper: StrictMode });
    await tick();
    expect(push).toHaveBeenCalledTimes(1);
    expect(history.state).toEqual({ page: 1, viewer: expect.any(String) });
  });

  it("calls onDismiss once when the browser goes back", async () => {
    const onDismiss = vi.fn();
    renderHook(() => useBackToClose("viewer", onDismiss));
    await tick();
    act(() => history.back());
    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    await tick();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(history.state).toEqual({ page: 1 });
  });

  it("close() goes back one entry and calls the latest onDismiss once", async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { result, rerender, unmount } = renderHook(({ fn }) => useBackToClose("viewer", fn), {
      initialProps: { fn: first },
    });
    await tick();
    rerender({ fn: latest });
    const back = vi.spyOn(history, "back");
    act(() => result.current());
    await waitFor(() => expect(latest).toHaveBeenCalled());
    unmount();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(history.state).toEqual({ page: 1 });
  });

  it("goes back only once when close() is called twice before popstate", async () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useBackToClose("viewer", onDismiss));
    await tick();
    const back = vi.spyOn(history, "back");
    act(() => {
      result.current();
      result.current();
    });
    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(history.state).toEqual({ page: 1 });
  });

  it("goes back only once when unmounted between close() and popstate", async () => {
    const { result, unmount } = renderHook(() => useBackToClose("viewer", vi.fn()));
    await tick();
    const back = vi.spyOn(history, "back");
    act(() => result.current());
    unmount();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    expect(history.state).toEqual({ page: 1 });
  });

  it("drops its entry when unmounted without closing", async () => {
    const onDismiss = vi.fn();
    const { unmount } = renderHook(() => useBackToClose("viewer", onDismiss));
    await tick();
    unmount();
    await waitFor(() => expect(history.state).toEqual({ page: 1 }));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("close() before the entry is pushed dismisses directly and adds none", async () => {
    const onDismiss = vi.fn();
    const push = vi.spyOn(history, "pushState");
    const back = vi.spyOn(history, "back");
    const { result, unmount } = renderHook(() => useBackToClose("viewer", onDismiss));
    act(() => result.current());
    unmount();
    await tick();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  // history.state outlives a reload, and Forward can land on an entry an earlier overlay left.
  describe.each([
    ["the old plain mark", true],
    ["an earlier opening's token", "1-1"],
  ])("on an entry that already carries %s", (_name, stale) => {
    beforeEach(() => {
      history.replaceState({ page: 1, viewer: stale }, "");
    });

    it.each(["close()", "Back"])("dismisses exactly once with %s", async (way) => {
      const onDismiss = vi.fn();
      const { result, unmount } = renderHook(() => useBackToClose("viewer", onDismiss));
      await tick();
      expect(history.state.viewer).not.toBe(stale);
      act(() => (way === "Back" ? history.back() : result.current()));
      await waitFor(() => expect(onDismiss).toHaveBeenCalled());
      const back = vi.spyOn(history, "back");
      unmount();
      await tick();
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(back).not.toHaveBeenCalled();
      expect(history.state).toEqual({ page: 1, viewer: stale });
    });

    it("leaves the entry alone when unmounted before its own is pushed", async () => {
      const back = vi.spyOn(history, "back");
      const { unmount } = renderHook(() => useBackToClose("viewer", vi.fn()));
      unmount();
      await tick();
      expect(back).not.toHaveBeenCalled();
    });
  });

  it("stays open when Back only removes an entry above its own", async () => {
    const outer = vi.fn();
    const inner = vi.fn();
    renderHook(() => useBackToClose("viewer", outer));
    await tick();
    renderHook(() => useBackToClose("editor", inner));
    await tick();
    act(() => history.back());
    await waitFor(() => expect(inner).toHaveBeenCalled());
    expect(outer).not.toHaveBeenCalled();
  });
});
