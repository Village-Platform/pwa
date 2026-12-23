import type { FoodOpeningHours } from "../../api/types";
import { S } from "../strings";

// When a closed restaurant opens next (Android data/food/OpeningHours.kt). Every restaurant is in
// Egypt: DorfSys's hours are Cairo time, whatever zone the browser is in.

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** `daysAhead` is 0 for later today, 1 for tomorrow. `day` indexes Sunday as 0, like Date.getDay(). */
export interface NextOpening {
  daysAhead: number;
  day: number;
  minuteOfDay: number;
}

const cairo = new Intl.DateTimeFormat("en-US", {
  timeZone: "Africa/Cairo",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "HH:MM" as minutes after midnight; null when it is not a clock time. */
function clockMinutes(clock: unknown): number | null {
  const m = typeof clock === "string" ? /^(\d{1,2}):(\d{2})$/.exec(clock) : null;
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : null;
}

/**
 * The first opening after `now`, looking a week ahead: later today, else the next day that has a
 * period. Null when the hours are unknown or no day has one. Only meaningful for a restaurant that is
 * closed now.
 */
export function nextOpening(hours: FoodOpeningHours | null | undefined, now: Date = new Date()): NextOpening | null {
  if (!hours) return null;
  const parts = Object.fromEntries(cairo.formatToParts(now).map((p) => [p.type, p.value]));
  const today = DAYS.indexOf(String(parts.weekday).toLowerCase() as (typeof DAYS)[number]);
  if (today < 0) return null;
  const nowMinutes = Number(parts.hour) * 60 + Number(parts.minute);
  for (let daysAhead = 0; daysAhead <= 7; daysAhead++) {
    const day = (today + daysAhead) % 7;
    const opens = (hours[DAYS[day]] ?? [])
      .map((r) => clockMinutes(r?.open))
      .filter((m): m is number => m != null && (daysAhead > 0 || m > nowMinutes));
    if (opens.length > 0) return { daysAhead, day, minuteOfDay: Math.min(...opens) };
  }
  return null;
}

/** «يفتح 5:00 م», «يفتح بكرة 12:00 م», «يفتح السبت 12:00 م»: the clock reads as clockTime() does. */
export function nextOpeningText(next: NextOpening): string {
  const hours = Math.floor(next.minuteOfDay / 60);
  const time = `${hours % 12 || 12}:${String(next.minuteOfDay % 60).padStart(2, "0")} ${hours < 12 ? "ص" : "م"}`;
  if (next.daysAhead === 0) return S.foodOpensToday(time);
  if (next.daysAhead === 1) return S.foodOpensTomorrow(time);
  return S.foodOpensDay(S.foodWeekdays[next.day], time);
}
