import { useSyncExternalStore } from "react";

function subscribe(changed: () => void) {
  const viewport = window.visualViewport;
  window.addEventListener("resize", changed);
  viewport?.addEventListener("resize", changed);
  viewport?.addEventListener("scroll", changed);
  return () => {
    window.removeEventListener("resize", changed);
    viewport?.removeEventListener("resize", changed);
    viewport?.removeEventListener("scroll", changed);
  };
}

const height = () => {
  const viewport = window.visualViewport;
  return viewport ? viewport.height * viewport.scale : window.innerHeight;
};

/**
 * The height left to see, which on an iPhone shrinks above the keyboard (100vh does not). Zooming in,
 * by pinching or by focusing a field, does not shrink it.
 */
export function useVisualViewportHeight(): number {
  return useSyncExternalStore(subscribe, height);
}

/** More than a browser's own toolbars take when they slide in, less than any on-screen keyboard. */
const KEYBOARD_MIN_PX = 150;

const keyboardOpen = () => (document.documentElement.clientHeight || window.innerHeight) - height() > KEYBOARD_MIN_PX;

/** The on-screen keyboard covers part of the page: what is left to see is clearly less than its height. */
export function useKeyboardOpen(): boolean {
  return useSyncExternalStore(subscribe, keyboardOpen);
}
