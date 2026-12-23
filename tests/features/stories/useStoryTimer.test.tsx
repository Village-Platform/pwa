import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useStoryTimer } from "@/features/stories/useStoryTimer";

const run = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

const start = (playing = true) => {
  const onDone = vi.fn();
  const view = renderHook((props) => useStoryTimer({ durationMs: 5000, onDone, ...props }), {
    initialProps: { playing, key: 1 },
  });
  return { onDone, ...view };
};

describe("useStoryTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  });
  afterEach(() => vi.useRealTimers());

  it("reaches 1 and calls onDone once", () => {
    const { result, onDone } = start();
    run(2500);
    expect(result.current).toBeCloseTo(0.5, 1);
    expect(onDone).not.toHaveBeenCalled();
    run(2600);
    expect(result.current).toBe(1);
    run(10_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("keeps the elapsed time while paused", () => {
    const { result, onDone, rerender } = start();
    run(2500);
    rerender({ playing: false, key: 1 });
    run(60_000);
    expect(result.current).toBeCloseTo(0.5, 1);
    expect(onDone).not.toHaveBeenCalled();
    rerender({ playing: true, key: 1 });
    run(2300);
    expect(onDone).not.toHaveBeenCalled();
    run(300);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("starts from 0 for a new key", () => {
    const { result, onDone, rerender } = start();
    run(4000);
    rerender({ playing: true, key: 2 });
    expect(result.current).toBe(0);
    run(4000);
    expect(onDone).not.toHaveBeenCalled();
    run(1100);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("counts a gap without frames as at most 100ms", () => {
    vi.useRealTimers();
    let now = 0;
    let frame: FrameRequestCallback = () => {};
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => ((frame = callback), 1));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const { result, onDone } = start();
    now = 60_000;
    act(() => frame(now));
    expect(result.current).toBeCloseTo(0.02);
    expect(onDone).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("never finishes while not playing", () => {
    const { result, onDone } = start(false);
    run(60_000);
    expect(result.current).toBe(0);
    expect(onDone).not.toHaveBeenCalled();
  });
});
