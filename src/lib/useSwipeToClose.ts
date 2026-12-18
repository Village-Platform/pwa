import { useEffect, useRef, type RefObject } from "react";

/** How far (px) the sheet has to be pulled down before letting go closes it. */
export const SWIPE_CLOSE_DISTANCE = 96;
/** A quick flick closes it from a shorter pull: px per ms. */
const FLICK_SPEED = 0.6;
/** Movement (px) before a touch counts as a drag rather than a tap. */
const SLOP = 8;

/** True when something between the touched element and the panel is scrolled down (its scroll wins). */
function scrolledInside(target: EventTarget | null, panel: HTMLElement) {
  for (let el = target instanceof Element ? target : null; el && el !== panel; el = el.parentElement) {
    if (el instanceof HTMLElement && el.scrollTop > 0) return true;
  }
  return panel.scrollTop > 0;
}

/**
 * Pull a bottom sheet down to close it (Android ModalBottomSheet), on touch only. The drag starts
 * anywhere on the panel unless a list inside it is scrolled down (it scrolls back up first) or the
 * touch is in a text field or slider. The panel follows the finger; letting go past
 * SWIPE_CLOSE_DISTANCE, or after a quick flick down, calls `onClose`, otherwise it springs back.
 */
export function useSwipeToClose(ref: RefObject<HTMLElement | null>, onClose: (() => void) | undefined, on = true) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const panel = ref.current;
    if (!panel || !on) return;
    let startY = 0;
    let startTime = 0;
    let dy = 0;
    let state: "idle" | "maybe" | "drag" | "off" = "idle";

    const reset = () => {
      panel.style.transition = "transform 200ms ease-out";
      panel.style.transform = "";
      state = "idle";
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return void (state = "off");
      const target = e.target as Element | null;
      if (target?.closest("input, textarea, select, [contenteditable]") || scrolledInside(target, panel)) {
        state = "off";
        return;
      }
      startY = e.touches[0].clientY;
      startTime = e.timeStamp;
      dy = 0;
      state = "maybe";
    };
    const onMove = (e: TouchEvent) => {
      if (state === "off" || state === "idle") return;
      dy = e.touches[0].clientY - startY;
      if (state === "maybe") {
        if (Math.abs(dy) < SLOP) return;
        // An upward start is a scroll: leave this touch alone.
        if (dy < 0) return void (state = "off");
        state = "drag";
        panel.style.transition = "none";
      }
      if (e.cancelable) e.preventDefault();
      panel.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      if (state !== "drag") return void (state = "idle");
      const speed = dy / Math.max(1, e.timeStamp - startTime);
      if (dy > SWIPE_CLOSE_DISTANCE || (dy > SLOP * 3 && speed > FLICK_SPEED)) {
        state = "idle";
        close.current?.();
      } else reset();
    };

    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", reset);
    return () => {
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", reset);
    };
  }, [ref, on]);
}
