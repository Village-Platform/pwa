import { useMemo } from "react";
import { cairoDayIndex, dayLabel, isOpenDay } from "../lib/firmHours";
import { S } from "../lib/strings";

/**
 * «مفتوح · بيقفل ١٠ م»: the server's `status_text` in green when open, red when closed, muted when
 * unknown (Android FirmStatusLine). Nothing when the server sent no status.
 */
export function FirmStatusLine({ firm, className = "" }) {
  const text = firm.status_text?.trim();
  if (!text) return null;
  const tone = firm.is_open_now === true ? "text-ok" : firm.is_open_now === false ? "text-bad" : "text-muted";
  return <p className={`text-[13px] font-bold truncate ${tone} ${className}`}>{text}</p>;
}

/**
 * The firm page's week (Android FirmWeekHours): Saturday first, today in bold on the soft highlight.
 * Built from the server's rows (weekFrom), so it reads what the open / closed line reads.
 */
export function FirmWeekHours({ days, className = "" }) {
  const today = useMemo(() => cairoDayIndex(), []);
  return (
    <ul className={`space-y-0.5 ${className}`} aria-label={S.hoursWeek}>
      {days.map((day) => {
        const isToday = day.day === today;
        const closed = !isOpenDay(day);
        return (
          <li
            key={day.day}
            aria-current={isToday ? "date" : undefined}
            className={`flex items-center gap-2 rounded-lg px-2 py-[5px] text-xs ${isToday ? "bg-highlight font-bold" : "bg-surface"}`}
          >
            <span className={`flex-1 ${isToday ? "text-goldInk" : "text-ink font-medium"}`}>
              {S.weekDays[day.day]}
              {isToday && ` (${S.hoursToday})`}
            </span>
            <span className={closed ? "text-bad" : isToday ? "text-goldInk" : "text-muted"}>{dayLabel(day)}</span>
          </li>
        );
      })}
    </ul>
  );
}
