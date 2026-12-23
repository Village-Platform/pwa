import type { NavigateFunction } from "react-router-dom";

/**
 * Leaves a screen: back when the app has a page to go back to. Opened directly there is none, so
 * `fallback` takes its place in the history.
 */
export function backOr(nav: NavigateFunction, fallback = "/") {
  if (window.history.state?.idx > 0) nav(-1);
  else nav(fallback, { replace: true });
}
