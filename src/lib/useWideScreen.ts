import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 640px)";

const subscribe = (onChange: () => void) => {
  const list = window.matchMedia(QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
};

/** True from 640px up (Tailwind `sm`), and follows the window as it is resized or turned. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches);
}
