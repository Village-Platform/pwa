import { useEffect, useRef, useState } from "react";
import { progressOf } from "../../lib/stories/logic";

/** The most one frame counts for: a gap without frames (a blocking dialog, a covered window) is not watching. */
const MAX_FRAME_MS = 100;

interface Options {
  durationMs: number;
  /** False keeps the elapsed time until it is true again. */
  playing: boolean;
  /** The story: a new one starts from 0. */
  key: number;
  /** Called once per key, when the time is up. */
  onDone: () => void;
}

/** How much of a story's time has passed, 0..1, driven by animation frames. */
export function useStoryTimer({ durationMs, playing, key, onDone }: Options): number {
  const [shown, setShown] = useState({ key, progress: 0 });
  const run = useRef({ key, elapsed: 0, done: false });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (run.current.key !== key) run.current = { key, elapsed: 0, done: false };
    const current = run.current;
    const show = () => setShown({ key, progress: progressOf(current.elapsed, durationMs) });
    show();
    if (!playing || current.done) return;
    let last = performance.now();
    const count = () => {
      const now = performance.now();
      current.elapsed += Math.min(now - last, MAX_FRAME_MS);
      last = now;
    };
    let frame = requestAnimationFrame(function tick() {
      count();
      show();
      if (current.elapsed < durationMs) frame = requestAnimationFrame(tick);
      else {
        current.done = true;
        done.current();
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      if (!current.done) count();
    };
  }, [key, playing, durationMs]);

  return shown.key === key ? shown.progress : 0;
}
