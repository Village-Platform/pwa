import { useId } from "react";
import { S } from "../../lib/strings";
import { copyToAll, DEFAULT_RANGE, hhmm, isOpenDay, MAX_RANGES, minuteOf, updateDay } from "../../lib/firmHours";
import Icon from "../../components/Icon.jsx";
import { FormField, SurfaceCard, SwitchRow } from "../../components/ui.jsx";

/**
 * The owner's weekly opening hours in the firm form (Android FirmHoursEditor). Off by default for a
 * firm without hours; on, it shows every day (Saturday first) with up to two periods or «مقفول», a
 * 24-hour switch and an optional note. Times are picked with the browser's time input. The server
 * turns these into the «مفتوح / مقفول» line beside the firm's name, so the app never computes it.
 */
export default function HoursEditor({ draft, onChange }) {
  return (
    <SurfaceCard className="p-3 space-y-2.5">
      <SwitchRow label={S.hoursSet} checked={draft.enabled} onChange={(v) => onChange({ ...draft, enabled: v })} />
      <p className="text-xs text-muted">{S.hoursSetHint}</p>
      {draft.enabled && (
        <>
          <hr className="border-line" />
          <SwitchRow label={S.hours24h} checked={draft.is24h} onChange={(v) => onChange({ ...draft, is24h: v })} />
          {!draft.is24h && (
            <>
              {draft.days.map((day) => (
                <div key={day.day} className="space-y-2.5">
                  <hr className="border-line" />
                  <DayEditor
                    name={S.weekDays[day.day]}
                    day={day}
                    onChange={(updated) => onChange(updateDay(draft, day.day, () => updated))}
                  />
                </div>
              ))}
              <hr className="border-line" />
              <button
                type="button"
                onClick={() => onChange(copyToAll(draft, 0))}
                className="flex items-center gap-1.5 py-1 text-sm font-semibold text-brand"
              >
                <Icon name="contentCopy" size={16} />
                {S.hoursCopySaturday}
              </button>
            </>
          )}
          <FormField
            label={S.hoursNote}
            value={draft.note}
            placeholder={S.hoursNoteHint}
            onChange={(e) => onChange({ ...draft, note: e.target.value })}
          />
        </>
      )}
    </SurfaceCard>
  );
}

/** One day: its name, its periods (each time a native time input) and an open / closed switch. */
function DayEditor({ name, day, onChange }) {
  const open = isOpenDay(day);
  const setRange = (index, range) => onChange({ ...day, ranges: day.ranges.map((r, i) => (i === index ? range : r)) });
  const addPeriod = () => {
    // A second period starts an hour after the first one closes, for four hours.
    const start = (day.ranges[day.ranges.length - 1].closes + 60) % 1440;
    onChange({ ...day, ranges: [...day.ranges, { opens: start, closes: (start + 240) % 1440 }] });
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-semibold">{name}</span>
        {!open && <span className="text-xs font-semibold text-bad">{S.hoursClosedDay}</span>}
        <Toggle
          label={name}
          checked={open}
          onChange={(on) =>
            onChange(
              on
                ? { ...day, closed: false, ranges: day.ranges.length ? day.ranges : [DEFAULT_RANGE] }
                : { ...day, closed: true },
            )
          }
        />
      </div>
      {open && (
        <>
          {day.ranges.map((range, index) => (
            <div key={index} className="flex items-center gap-1.5">
              <TimeField
                label={S.hoursOpens}
                minute={range.opens}
                onPicked={(m) => setRange(index, { ...range, opens: m })}
              />
              <TimeField
                label={S.hoursCloses}
                minute={range.closes}
                onPicked={(m) => setRange(index, { ...range, closes: m })}
              />
              {index > 0 && (
                <button
                  type="button"
                  aria-label={S.hoursRemovePeriod}
                  onClick={() => onChange({ ...day, ranges: day.ranges.filter((_, i) => i !== index) })}
                  className="size-10 grid place-items-center rounded-full text-muted active:bg-surface2"
                >
                  <Icon name="close" size={20} />
                </button>
              )}
            </div>
          ))}
          {day.ranges.length < MAX_RANGES && (
            <button
              type="button"
              onClick={addPeriod}
              className="flex items-center gap-1 text-[13px] font-semibold text-brand"
            >
              <Icon name="plus" size={16} />
              {S.hoursAddPeriod}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** «بيفتح» over a native time input (24-hour value "HH:MM"); `onPicked` gets minutes after midnight. */
function TimeField({ label, minute, onPicked }) {
  const id = useId();
  return (
    <div className="min-w-[112px] rounded-[10px] bg-surface2 border border-line px-2.5 py-1.5">
      <label htmlFor={id} className="block text-[11px] text-muted">
        {label}
      </label>
      <input
        id={id}
        type="time"
        dir="ltr"
        value={hhmm(minute)}
        onChange={(e) => {
          const m = minuteOf(e.target.value);
          if (m != null) onPicked(m);
        }}
        className="w-full bg-transparent text-ink text-base font-semibold outline-hidden"
      />
    </div>
  );
}

/** The switch of `SwitchRow` without its label (the day's name sits beside it). */
function Toggle({ label, checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-12 h-7 shrink-0 rounded-full transition-colors ${checked ? "bg-primary" : "bg-line"}`}
    >
      <span
        className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow-sm transition-all ${checked ? "inset-s-[22px]" : "inset-s-0.5"}`}
      />
    </button>
  );
}
