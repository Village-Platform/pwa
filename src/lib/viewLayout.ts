import { useSyncExternalStore } from "react";

/** How a section shows its items: rows one under the other, or cards side by side (Android ViewLayout). */
export type ViewLayout = "list" | "grid";
export type LayoutSection = "firms" | "market" | "news" | "categories";

/** What each section shows until the user picks. */
const DEFAULTS: Record<LayoutSection, ViewLayout> = { firms: "list", market: "grid", news: "list", categories: "grid" };

const key = (section: LayoutSection) => `aghour.layout.${section}`;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The saved choice, or the default when nothing (or something this version does not know) is saved. */
export function viewLayout(section: LayoutSection): ViewLayout {
  const saved = localStorage.getItem(key(section));
  return saved === "list" || saved === "grid" ? saved : DEFAULTS[section];
}

export function setViewLayout(section: LayoutSection, layout: ViewLayout) {
  localStorage.setItem(key(section), layout);
  listeners.forEach((l) => l());
}

export const useViewLayout = (section: LayoutSection) => useSyncExternalStore(subscribe, () => viewLayout(section));
