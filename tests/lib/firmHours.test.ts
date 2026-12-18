import { describe, expect, it } from "vitest";
import {
  cairoDayIndex,
  clockLabel,
  copyToAll,
  dayLabel,
  draftFromFirm,
  emptyHoursDraft,
  hhmm,
  hoursBody,
  minuteOf,
  updateDay,
  weekFrom,
} from "@/lib/firmHours";

// Port of Android FirmHoursDraftTest.kt, plus the labels of FirmHours.kt.
describe("firm hours draft", () => {
  it("sends nothing for a firm that never had hours", () => {
    expect(hoursBody(emptyHoursDraft())).toEqual({});
  });

  it("clears the hours on the server when they are switched off", () => {
    expect(hoursBody(emptyHoursDraft({ enabled: false, hadHours: true }))).toEqual({
      is_24h: false,
      hours_note: null,
      hours: [],
    });
  });

  it("sends a row per open period and marks closed days", () => {
    let draft = emptyHoursDraft({ enabled: true });
    draft = updateDay(draft, 6, (d) => ({ ...d, closed: true }));
    draft = updateDay(draft, 0, (d) => ({
      ...d,
      ranges: [
        { opens: 9 * 60, closes: 13 * 60 },
        { opens: 17 * 60, closes: 0 },
      ],
    }));
    const rows = hoursBody(draft).hours ?? [];
    expect(rows).toHaveLength(8); // Saturday twice, Friday closed, the rest once
    const saturday = rows.filter((r) => r.day_of_week === 0);
    expect(saturday.map((r) => r.opens_at)).toEqual(["09:00", "17:00"]);
    expect(saturday[1].closes_at).toBe("00:00");
    expect(rows.filter((r) => r.day_of_week === 6)).toEqual([{ day_of_week: 6, is_closed: true }]);
  });

  it("sends no rows around the clock and a blank note as null", () => {
    const out = hoursBody(emptyHoursDraft({ enabled: true, is24h: true, note: "  " }));
    expect(out).toEqual({ is_24h: true, hours_note: null });
    expect("hours" in out).toBe(false);
  });

  it("turns server rows into a week, missing days closed", () => {
    const week = weekFrom([
      { day_of_week: 1, opens_at: "17:00", closes_at: "22:00" },
      { day_of_week: 1, opens_at: "09:00", closes_at: "13:00" },
      { day_of_week: 2, is_closed: true },
    ]);
    expect(week).toHaveLength(7);
    expect(week[1].ranges).toEqual([
      { opens: 540, closes: 780 },
      { opens: 1020, closes: 1320 },
    ]);
    expect(week[2].closed).toBe(true);
    expect(week[0].closed).toBe(true); // no row at all
  });

  it("copies Saturday's periods to every day", () => {
    const draft = copyToAll(
      updateDay(emptyHoursDraft({ enabled: true }), 0, (d) => ({ ...d, ranges: [{ opens: 600, closes: 1380 }] })),
      0,
    );
    expect(draft.days.every((d) => !d.closed && d.ranges.length === 1 && d.ranges[0].opens === 600)).toBe(true);
  });

  it("starts from the loaded firm", () => {
    expect(draftFromFirm({ hours: [], is_24h: false, hours_note: "x" })).toMatchObject({
      enabled: false,
      hadHours: false,
      note: "x",
    });
    const d = draftFromFirm({ is_24h: false, hours: [{ day_of_week: 3, opens_at: "10:00", closes_at: "18:00" }] });
    expect(d).toMatchObject({ enabled: true, hadHours: true, is24h: false });
    expect(d.days[3].ranges).toEqual([{ opens: 600, closes: 1080 }]);
    expect(d.days[0].closed).toBe(true);
    expect(draftFromFirm({ is_24h: true, hours: [] })).toMatchObject({ enabled: true, is24h: true, hadHours: true });
  });

  it("round-trips times", () => {
    expect(minuteOf("24:00")).toBe(0);
    expect(minuteOf("15:30")).toBe(930);
    expect(minuteOf("nope")).toBeNull();
    expect(minuteOf(null)).toBeNull();
    expect(hhmm(930)).toBe("15:30");
  });
});

describe("firm hours labels", () => {
  it("reads times on the 12-hour clock in Arabic digits", () => {
    expect(clockLabel(930)).toBe("٣:٣٠ م");
    expect(clockLabel(0)).toBe("١٢:٠٠ ص");
    expect(clockLabel(12 * 60)).toBe("١٢:٠٠ م");
  });

  it("labels a day", () => {
    expect(dayLabel({ day: 0, closed: true, ranges: [] })).toBe("مقفول");
    expect(dayLabel({ day: 0, closed: false, ranges: [{ opens: 60, closes: 60 }] })).toBe("طول اليوم");
    expect(dayLabel({ day: 0, closed: false, ranges: [{ opens: 540, closes: 1260 }] })).toBe("٩:٠٠ ص – ٩:٠٠ م");
  });

  it("counts today from Saturday in Cairo time", () => {
    expect(cairoDayIndex(new Date("2026-12-19T10:00:00Z"))).toBe(0); // a Saturday
    expect(cairoDayIndex(new Date("2026-12-18T23:30:00Z"))).toBe(0); // Friday in UTC, Saturday in Cairo
    expect(cairoDayIndex(new Date("2026-12-18T10:00:00Z"))).toBe(6); // Friday
  });
});
