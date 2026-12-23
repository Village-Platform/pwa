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

const height = () => window.visualViewport?.height ?? window.innerHeight;

/** The height left to see, which on an iPhone shrinks above the keyboard (100vh does not). */
export function useVisualViewportHeight(): number {
  return useSyncExternalStore(subscribe, height);
}
