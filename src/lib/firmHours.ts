// A firm's weekly opening hours: the owner's draft in the firm form and the labels of the firm page
// (Android FirmHoursDraft.kt and ui/components/FirmHours.kt). The server works out open / closed from
// the hours (Firms::OpeningHours) and sends `is_open_now` and `status_text`; the app never computes it.
import type { Firm, FirmHour, FirmInput } from "../api/types";
import { arabicDigits } from "./format";
import { S } from "./strings";

/**
 * One opening period, minutes after midnight (0..1439). A closing time not after the opening one runs
 * past midnight (18:00–02:00); equal times mean the whole day. Same rules as the server's FirmHour.
 */
export interface TimeRange {
  opens: number;
  closes: number;
}

/** A day of the week, Saturday first (0 Saturday … 6 Friday, as the server counts). */
export interface DayHours {
  day: number;
  closed: boolean;
  ranges: TimeRange[];
}

/**
 * The owner's weekly hours as edited in the firm form. `enabled` false = the firm publishes no hours.
 * `hadHours` remembers whether the loaded firm had any, so switching them off clears them on the
 * server, and a form that never had hours sends nothing.
 */
export interface HoursDraft {
  enabled: boolean;
  is24h: boolean;
  note: string;
  days: DayHours[];
  hadHours: boolean;
}

/** 9 AM – 9 PM every day: a sensible start that the owner adjusts. */
export const DEFAULT_RANGE: TimeRange = { opens: 9 * 60, closes: 21 * 60 };

/** A day holds at most this many periods (a clinic open 9–1 and 5–10). */
export const MAX_RANGES = 2;

export const defaultWeek = (): DayHours[] =>
  Array.from({ length: 7 }, (_, day) => ({ day, closed: false, ranges: [DEFAULT_RANGE] }));

export const emptyHoursDraft = (overrides: Partial<HoursDraft> = {}): HoursDraft => ({
  enabled: false,
  is24h: false,
  note: "",
  days: defaultWeek(),
  hadHours: false,
  ...overrides,
});

/** The draft with `day` changed by `transform`. */
export const updateDay = (draft: HoursDraft, day: number, transform: (d: DayHours) => DayHours): HoursDraft => ({
  ...draft,
  days: draft.days.map((d) => (d.day === day ? transform(d) : d)),
});

/** Copies `day`'s periods (and closed flag) to every day: «نفس مواعيد السبت لكل الأيام». */
export function copyToAll(draft: HoursDraft, day: number): HoursDraft {
  const source = draft.days.find((d) => d.day === day);
  if (!source) return draft;
  return { ...draft, days: draft.days.map((d) => ({ ...d, closed: source.closed, ranges: source.ranges })) };
}

/** A day is open when it is not marked closed and has at least one period. */
export const isOpenDay = (d: DayHours) => !d.closed && d.ranges.length > 0;

/**
 * The hour keys of the firm request (Firms::HoursInput), or an empty object when there is nothing to
 * change. Every open day goes as one row per period; a closed day as `is_closed`.
 */
export function hoursBody(draft: HoursDraft): Pick<FirmInput, "is_24h" | "hours_note" | "hours"> {
  if (!draft.enabled) {
    if (!draft.hadHours) return {};
    return { is_24h: false, hours_note: null, hours: [] };
  }
  const head = { is_24h: draft.is24h, hours_note: draft.note.trim() || null };
  if (draft.is24h) return head;
  const hours = draft.days.flatMap<FirmHour>((d) =>
    isOpenDay(d)
      ? d.ranges.map((r) => ({ day_of_week: d.day, opens_at: hhmm(r.opens), closes_at: hhmm(r.closes) }))
      : [{ day_of_week: d.day, is_closed: true }],
  );
  return { ...head, hours };
}

/** The form's starting point from a loaded firm. */
export function draftFromFirm(firm: Pick<Firm, "is_24h" | "hours" | "hours_note">): HoursDraft {
  const rows = firm.hours ?? [];
  const note = firm.hours_note ?? "";
  if (!firm.is_24h && rows.length === 0) return emptyHoursDraft({ note });
  return emptyHoursDraft({
    enabled: true,
    is24h: !!firm.is_24h,
    note,
    days: rows.length === 0 ? defaultWeek() : weekFrom(rows),
    hadHours: true,
  });
}

/** Server rows to seven days. A day the server has no row for is closed. */
export function weekFrom(rows: FirmHour[]): DayHours[] {
  return Array.from({ length: 7 }, (_, day) => {
    const ranges = rows
      .filter((r) => r.day_of_week === day && !r.is_closed)
      .flatMap((r) => {
        const opens = minuteOf(r.opens_at);
        const closes = minuteOf(r.closes_at);
        return opens == null || closes == null ? [] : [{ opens, closes }];
      })
      .sort((a, b) => a.opens - b.opens);
    return { day, closed: ranges.length === 0, ranges };
  });
}

/** "15:30" -> 930; null when it isn't a time. "24:00" is midnight. */
export function minuteOf(text: string | null | undefined): number | null {
  const parts = text?.trim().split(":");
  if (!parts || parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (h > 24 || m > 59) return null;
  return (h % 24) * 60 + m;
}

/** 930 -> "15:30", the request's (and `<input type="time">`'s) 24-hour format. */
export const hhmm = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** 930 -> "٣:٣٠ م": a time on the 12-hour clock, Arabic digits. */
export function clockLabel(minute: number): string {
  const hour = Math.floor(minute / 60) % 24;
  const twelve = hour % 12 || 12;
  const text = `${twelve}:${String(minute % 60).padStart(2, "0")}`;
  return `${arabicDigits(text)} ${hour < 12 ? S.timeAm : S.timePm}`;
}

/** "٩:٠٠ ص – ٩:٠٠ م", or «طول اليوم» when it opens and closes at the same minute. */
export const rangeLabel = (r: TimeRange) =>
  r.opens === r.closes ? S.hoursAllDay : S.hoursRange(clockLabel(r.opens), clockLabel(r.closes));

/** One day's periods on one line, or «مقفول». */
export const dayLabel = (d: DayHours) => (isOpenDay(d) ? d.ranges.map(rangeLabel).join("  ·  ") : S.hoursClosedDay);

const WEEKDAY_INDEX: Record<string, number> = { Sat: 0, Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6 };

/** Today as the server counts days: 0 Saturday … 6 Friday, in Cairo time. */
export function cairoDayIndex(now: Date = new Date()): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", weekday: "short" }).format(now);
  return WEEKDAY_INDEX[name] ?? (now.getDay() + 1) % 7;
}

/** The firm publishes structured hours (the server's status line and the week then apply). */
export const hasStructuredHours = (firm: Pick<Firm, "is_24h" | "hours">) =>
  !!firm.is_24h || (firm.hours?.length ?? 0) > 0;
