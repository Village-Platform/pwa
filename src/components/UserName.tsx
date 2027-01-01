import { useState } from "react";
import type { PublicUser, User } from "../api/types";
import { firstName } from "../lib/format";
import { formatMonthYear } from "../lib/market";
import { S } from "../lib/strings";
import { shownSupporter } from "../lib/supporter";
import { GoldButton, Modal, VerifiedBadge } from "./ui.jsx";

/** Who a name belongs to: a User, a PublicUser, or a listing's seller (which has no `name`). */
type Person = Partial<Pick<PublicUser, "name" | "verified" | "badge">> & Partial<Pick<User | PublicUser, "supporter">>;

/** The palm from the logo, in the text colour. */
export const PalmMark = ({ className = "" }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 21c.2-4 .1-7-.6-10.2" strokeWidth="2.1" />
    <path
      d="M11.4 10.8C9.6 8.4 7 8 4.2 9.8M11.4 10.8C9 10.6 7 12 6.2 15M11.4 10.8C11 7.6 9.4 5.6 6.8 5M11.4 10.8C12 7.4 14 5.4 17 5.2M11.4 10.8C14 8.7 17 8.6 19.6 10.8M11.4 10.8C14 10.8 16 12.4 16.8 15.4"
      strokeWidth="2"
    />
  </svg>
);

/** The palm in a disc the colour of ripe dates. */
const Palm = ({ size }: { size: number }) => (
  <span
    className="inline-grid shrink-0 place-items-center rounded-full bg-dates text-onDates"
    style={{ width: size, height: size }}
  >
    <PalmMark className="size-[82%]" />
  </span>
);

/**
 * A person's name with its marks: the check when verified (or staff), then, for a supporter, the name in
 * the dates colour and a palm. The two are separate: supporting is not verification.
 * `explain` makes the palm a button that says so (profiles).
 */
export default function UserName({
  user,
  name = user?.name,
  size = 16,
  as: Name = "span",
  explain = false,
  className = "",
}: {
  user: Person | null | undefined;
  name?: string | null;
  size?: number;
  as?: "span" | "h1";
  explain?: boolean;
  className?: string;
}) {
  const [explaining, setExplaining] = useState(false);
  const supporter = !!shownSupporter(user);
  const Row = Name === "span" ? "span" : "div";
  return (
    <Row className="flex min-w-0 items-center gap-1">
      <Name dir="auto" className={`min-w-0 truncate ${supporter ? "text-dates" : "text-ink"} ${className}`}>
        {name}
      </Name>
      <VerifiedBadge verified={user?.verified} badge={user?.badge} size={size} />
      {supporter &&
        (explain ? (
          <button
            type="button"
            aria-label={S.supporter.label}
            onClick={() => setExplaining(true)}
            className="-m-2 flex rounded-full p-2"
          >
            <Palm size={size} />
          </button>
        ) : (
          <span role="img" aria-label={S.supporter.label} title={S.supporter.label} className="inline-flex shrink-0">
            <Palm size={size} />
          </span>
        ))}
      {explaining && (
        <Modal
          sheet
          title={S.supporter.explainTitle(firstName(name) ?? "")}
          lead={
            <div className="mb-3 flex justify-center">
              <Palm size={64} />
            </div>
          }
          onClose={() => setExplaining(false)}
          className="text-center"
        >
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted">{S.supporter.explainBody}</p>
          <GoldButton className="mt-5 w-full" onClick={() => setExplaining(false)}>
            {S.ok}
          </GoldButton>
        </Modal>
      )}
    </Row>
  );
}

/** «داعم أجهور الكبرى · من ديسمبر ٢٠٢٦» under a supporter's name on their profile. */
export function SupporterTag({ user }: { user: Person }) {
  const supporter = shownSupporter(user);
  if (!supporter) return null;
  return (
    <p className="my-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
      <span className="rounded-full bg-dates/13 px-3 py-1 text-xs font-bold text-dates">{S.supporter.tag}</span>
      {S.supporter.since(formatMonthYear(supporter.since))}
    </p>
  );
}

/** The ring around a supporter's picture on their profile. */
export const supporterRing = (user: Person) => (shownSupporter(user) ? "ring-[3px] ring-dates" : "");
