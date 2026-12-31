import { useId } from "react";
import { S } from "../../lib/strings";

const PATH = "M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z";
const SCORES = [1, 2, 3, 4, 5];

export function Star({ filled, size }: { filled: boolean; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      strokeWidth="1.6"
      strokeLinejoin="round"
      className={`shrink-0 stroke-current ${filled ? "fill-current text-gold" : "fill-none text-muted"}`}
    >
      <path d={PATH} />
    </svg>
  );
}

/** A score already given, read as «٤ من ٥». */
export function StarsShown({ value, label }: { value: number; label: string }) {
  return (
    <div role="img" aria-label={`${label} ${S.foodRateStar(value)}`} className="flex justify-center gap-1.5">
      {SCORES.map((n) => (
        <Star key={n} filled={n <= value} size={26} />
      ))}
    </div>
  );
}

/**
 * One to five stars under its question: a native radio group, so Tab reaches it once, the arrows move
 * through it and a screen reader says «٣ من ٥».
 */
export function StarsInput({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: number | null;
  onChange: (score: number) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="w-full text-center text-base font-bold">{legend}</legend>
      <div className="flex justify-center pt-1">
        {SCORES.map((n) => (
          <label key={n} className="grid h-12 w-12 cursor-pointer place-items-center">
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={S.foodRateStar(n)}
              className="peer sr-only"
            />
            <span className="rounded-lg p-1 peer-focus-visible:outline-2 peer-focus-visible:outline-brand">
              <Star filled={value != null && n <= value} size={34} />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
