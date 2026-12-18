import { useSyncExternalStore } from "react";

// When to invite people to support the app outside the support screen (Android
// data/support/SupportPrompter.kt, #80): the Home card until it is closed, and a sheet after a good
// moment. Device-level state in localStorage; whether support is offered at all is the server's call
// (useSupport()), checked by the callers.
const KEY = "aghour.supportPrompt";
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_SESSIONS = 3;
const SHEET_COOLDOWN_DAYS = 60;
const HOME_CARD_HIDDEN_DAYS = 30;
/** A tab hides and shows far more often than an Android app starts: only a long absence is a new session. */
const SESSION_GAP_MS = 30 * 60 * 1000;

interface State {
  sessions: number;
  lastShownMs: number | null;
  homeHiddenAtMs: number | null;
}

/**
 * The sheet after something went well: from the 3rd session, at most every 60 days, and never in a run
 * where the rating prompt was shown (always false on the web; kept for parity with Android).
 */
export function supportSheetDue(
  sessions: number,
  lastShownMs: number | null,
  nowMs: number,
  ratingShownThisRun: boolean,
): boolean {
  return (
    sessions >= MIN_SESSIONS &&
    !ratingShownThisRun &&
    (lastShownMs == null || nowMs - lastShownMs >= SHEET_COOLDOWN_DAYS * DAY_MS)
  );
}

/** The Home support card, unless it was closed less than 30 days ago. */
export function homeCardVisible(hiddenAtMs: number | null, nowMs: number): boolean {
  return hiddenAtMs == null || nowMs - hiddenAtMs >= HOME_CARD_HIDDEN_DAYS * DAY_MS;
}

function read(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return {
      sessions: typeof s?.sessions === "number" ? s.sessions : 0,
      lastShownMs: typeof s?.lastShownMs === "number" ? s.lastShownMs : null,
      homeHiddenAtMs: typeof s?.homeHiddenAtMs === "number" ? s.homeHiddenAtMs : null,
    };
  } catch {
    return { sessions: 0, lastShownMs: null, homeHiddenAtMs: null };
  }
}

function write(patch: Partial<State>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch }));
  } catch {}
  notify();
}

let sheetDue = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

/** One more app session (Android counts each time the app comes to the front). */
export function recordSession() {
  write({ sessions: read().sessions + 1 });
}

let started = false;
/** Called once from main.jsx: this start, then each return after a long absence. */
export function startSupportPrompt() {
  if (started) return;
  started = true;
  recordSession();
  let hiddenAt: number | null = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hiddenAt = Date.now();
    else if (hiddenAt != null) {
      if (Date.now() - hiddenAt >= SESSION_GAP_MS) recordSession();
      hiddenAt = null;
    }
  });
}

/** Something the person set out to do worked (a firm, article or listing saved, deleted or sold). */
export function recordPositive() {
  const s = read();
  if (!supportSheetDue(s.sessions, s.lastShownMs, Date.now(), false)) return;
  sheetDue = true;
  notify();
}

/** Counted as soon as it shows, so a quick dismissal or a reload cannot make it show again soon. */
export function markSheetShown() {
  sheetDue = false;
  write({ lastShownMs: Date.now() });
}

export function hideHomeCard() {
  write({ homeHiddenAtMs: Date.now() });
}

/** True after a good moment when the sheet may show; the caller shows it and calls markSheetShown(). */
export const useSupportSheetDue = (): boolean => useSyncExternalStore(subscribe, () => sheetDue);

/** localStorage is read synchronously, so a closed card never flashes on start. */
export const useHomeSupportCardVisible = (): boolean =>
  useSyncExternalStore(subscribe, () => homeCardVisible(read().homeHiddenAtMs, Date.now()));

/** Test helper: forget the in-memory flag (localStorage is cleared by the test setup). */
export function __resetSupportPromptForTest() {
  sheetDue = false;
  notify();
}
