import { firmCover } from "../lib/format";
import { track } from "../lib/analytics";
import { S } from "../lib/strings";
import FavoriteButton from "./FavoriteButton";
import { AD_CARD_STYLE } from "./FirmCard.jsx";
import { FirmStatusLine } from "./FirmHours.jsx";
import Icon from "./Icon.jsx";
import { AdBadge, Badge, FirmVerifiedBadge, PhotoOrMark } from "./ui.jsx";

/**
 * FirmCard for a grid (Android FirmGridCard): the photo on top with the heart (and «إعلان»), the name,
 * the category, then the open / closed line beside a small call button. As in FirmCard, the button that
 * opens the firm is behind the content, so the heart and the call are separate controls.
 */
export default function FirmGridCard({ firm, onClick }) {
  const phone = firm.phone?.trim() || null;
  const ad = !!firm.advertised;
  return (
    <div
      className={`relative min-w-0 overflow-hidden rounded-2xl ${ad ? "" : "bg-surface border border-line"}`}
      style={ad ? AD_CARD_STYLE : undefined}
    >
      <button type="button" onClick={onClick} aria-label={firm.name} className="absolute inset-0 active:bg-surface2" />
      <div className="relative pointer-events-none h-[118px]">
        <PhotoOrMark url={firmCover(firm)} className="size-full" />
        {ad && (
          <span className="absolute top-2 start-2">
            <AdBadge />
          </span>
        )}
        <span className="absolute top-1.5 end-1.5 pointer-events-auto">
          <FavoriteButton kind="firm" id={firm.id} server={firm.is_favorite} size={34} overPhoto />
        </span>
      </div>
      <div className="relative pointer-events-none space-y-1 px-2.5 py-2">
        <div className="flex items-center gap-1 min-w-0">
          <h3 dir="auto" className="font-bold text-sm truncate">
            {firm.name}
          </h3>
          <FirmVerifiedBadge verified={firm.verified} size={14} />
        </div>
        <div className="flex min-w-0">
          <Badge tone="gray">{firm.category?.name}</Badge>
        </div>
        <div className="flex h-8 items-center gap-1.5">
          <div className="min-w-0 flex-1 truncate">{firm.status_text?.trim() && <FirmStatusLine firm={firm} />}</div>
          {phone && (
            <a
              href={`tel:${phone}`}
              onClick={() => track("contact_firm", { method: "call", firm_id: firm.id })}
              aria-label={S.call}
              className="pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full bg-primary text-onPrimary"
            >
              <Icon name="phone" size={16} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
