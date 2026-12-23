// The short user guide (Android ui/guide, #126): which pages it has, and whether this browser has seen it.
const KEY = "aghour.guideSeen";

export type GuidePageId = "firms" | "news" | "market" | "food" | "add" | "install";

/** Finished or skipped once in this browser. Kept on sign-out. */
export function guideSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function markGuideSeen() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {}
}

/** The pages in order. Food only while it is on; installing only for an iPhone browser. */
export function guidePages({ food, install }: { food: boolean; install: boolean }): GuidePageId[] {
  return [
    "firms",
    "news",
    "market",
    ...(food ? (["food"] as const) : []),
    "add",
    ...(install ? (["install"] as const) : []),
  ];
}

/** The food page can come or go while the guide is open (app_config answers late): stay on the same page. */
export function guideIndex(pages: GuidePageId[], current: GuidePageId): number {
  const i = pages.indexOf(current);
  return i >= 0 ? i : pages.indexOf("add");
}

/** An iPhone browser tab: the only place with no install prompt of its own (not iPad, not the installed app). */
export const needsInstallPage = (ua: string, standalone: boolean) => /iPhone/.test(ua) && !standalone;
