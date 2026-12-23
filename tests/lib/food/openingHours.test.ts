import { describe, expect, it } from "vitest";
import { nextOpening, nextOpeningText } from "@/lib/food/openingHours";
import { S } from "@/lib/strings";

// 2026-12-26 is a Saturday. Cairo is UTC+2 in December.
const cairo = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 11, day, hour - 2, minute));
const range = (open: string, close: string) => ({ open, close });

describe("nextOpening", () => {
  it("is later today when a period has not started yet", () => {
    const hours = { sat: [range("12:00", "16:00"), range("18:00", "23:00")] };
    expect(nextOpening(hours, cairo(26, 17))).toEqual({ daysAhead: 0, day: 6, minuteOfDay: 18 * 60 });
  });

  it("is tomorrow once today's periods have all started", () => {
    const hours = { sat: [range("12:00", "22:00")], sun: [range("13:30", "22:00")] };
    expect(nextOpening(hours, cairo(26, 23))).toEqual({ daysAhead: 1, day: 0, minuteOfDay: 13 * 60 + 30 });
  });

  it("skips closed days and picks the earliest period of the day", () => {
    const hours = { sun: [], mon: null, tue: [range("18:00", "23:00"), range("09:00", "12:00")] };
    expect(nextOpening(hours, cairo(26, 10))).toEqual({ daysAhead: 3, day: 2, minuteOfDay: 9 * 60 });
  });

  it("is the same weekday next week when it is the only one open", () => {
    expect(nextOpening({ sat: [range("12:00", "22:00")] }, cairo(26, 23))).toEqual({
      daysAhead: 7,
      day: 6,
      minuteOfDay: 12 * 60,
    });
  });

  it("reads the clock in Cairo, whatever zone the browser is in", () => {
    // 21:30 UTC on Saturday is 23:30 in Cairo: Saturday's 23:00 has passed, Sunday's is next.
    const hours = { sat: [range("23:00", "02:00")], sun: [range("23:00", "02:00")] };
    expect(nextOpening(hours, new Date(Date.UTC(2026, 11, 26, 21, 30)))).toEqual({
      daysAhead: 1,
      day: 0,
      minuteOfDay: 23 * 60,
    });
  });

  it("gives nothing for unknown hours, no periods or unreadable times", () => {
    expect(nextOpening(null, cairo(26, 10))).toBeNull();
    expect(nextOpening({}, cairo(26, 10))).toBeNull();
    expect(nextOpening({ sun: [range("soon", "late"), range("25:00", "26:00")] }, cairo(26, 10))).toBeNull();
  });
});

describe("nextOpeningText", () => {
  it("says today, tomorrow or the day by name", () => {
    expect(nextOpeningText({ daysAhead: 0, day: 6, minuteOfDay: 17 * 60 })).toBe(S.foodOpensToday("5:00 م"));
    expect(nextOpeningText({ daysAhead: 1, day: 0, minuteOfDay: 9 * 60 + 5 })).toBe(S.foodOpensTomorrow("9:05 ص"));
    expect(nextOpeningText({ daysAhead: 3, day: 2, minuteOfDay: 0 })).toBe(S.foodOpensDay("التلات", "12:00 ص"));
  });
});
