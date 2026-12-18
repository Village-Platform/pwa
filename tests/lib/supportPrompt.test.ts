import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  __resetSupportPromptForTest,
  hideHomeCard,
  homeCardVisible,
  markSheetShown,
  recordPositive,
  recordSession,
  supportSheetDue,
  useHomeSupportCardVisible,
  useSupportSheetDue,
} from "@/lib/supportPrompt";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const saved = () => JSON.parse(localStorage.getItem("aghour.supportPrompt") || "null");

// Ported from Android SupportPromptRuleTest.
describe("supportSheetDue", () => {
  it("waits for the third session", () => {
    expect(supportSheetDue(2, null, NOW, false)).toBe(false);
    expect(supportSheetDue(3, null, NOW, false)).toBe(true);
  });

  it("shows at most every 60 days", () => {
    expect(supportSheetDue(5, NOW - 59 * DAY, NOW, false)).toBe(false);
    expect(supportSheetDue(5, NOW - 60 * DAY, NOW, false)).toBe(true);
  });

  it("never follows the rating prompt in the same run", () => {
    expect(supportSheetDue(5, null, NOW, true)).toBe(false);
  });
});

describe("homeCardVisible", () => {
  it("stays hidden for 30 days after closing", () => {
    expect(homeCardVisible(null, NOW)).toBe(true);
    expect(homeCardVisible(NOW - 29 * DAY, NOW)).toBe(false);
    expect(homeCardVisible(NOW - 30 * DAY, NOW)).toBe(true);
  });
});

describe("the prompter", () => {
  beforeEach(() => __resetSupportPromptForTest());

  it("does nothing on a good moment before the third session", () => {
    const due = renderHook(() => useSupportSheetDue());
    recordSession();
    recordSession();
    act(() => recordPositive());
    expect(due.result.current).toBe(false);
  });

  it("is due from the third session, and marking it shown saves the date", () => {
    const due = renderHook(() => useSupportSheetDue());
    for (let i = 0; i < 3; i++) recordSession();
    act(() => recordPositive());
    expect(due.result.current).toBe(true);
    act(() => markSheetShown());
    expect(due.result.current).toBe(false);
    expect(saved()).toMatchObject({ sessions: 3, lastShownMs: expect.any(Number) });
    // Within the cooldown, another good moment asks nothing.
    act(() => recordPositive());
    expect(due.result.current).toBe(false);
  });

  it("hides the Home card and remembers it", () => {
    const visible = renderHook(() => useHomeSupportCardVisible());
    expect(visible.result.current).toBe(true);
    act(() => hideHomeCard());
    expect(visible.result.current).toBe(false);
    expect(saved().homeHiddenAtMs).toEqual(expect.any(Number));
  });

  it("survives a broken saved value", () => {
    localStorage.setItem("aghour.supportPrompt", "{oops");
    recordSession();
    expect(saved().sessions).toBe(1);
  });
});
