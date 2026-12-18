import { firmCover, whatsappUrl } from "../lib/format";
import { placeUrl } from "../lib/mapLinks";
import { track } from "../lib/analytics";
import { S } from "../lib/strings";
import FavoriteButton from "./FavoriteButton";
import Icon from "./Icon.jsx";
import { AdBadge, Badge, FirmVerifiedBadge, PhotoOrMark } from "./ui.jsx";

/** WhatsApp green, dark enough to read as an icon on the light surface and on the dark one (Android WhatsAppGreen). */
export const WHATSAPP_GREEN = "#1FA855";

/**
 * Explore and Favorites result (Android FirmCard): the first photo (or the mark) with a photo count,
 * the name, the category as a pill, the hours or else the address, a «اتصال» button and WhatsApp (or
 * the map when there is no number) as a round secondary action, and the heart at the top end.
 *
 * The whole card opens the firm through a full-size button behind the content; the heart and the
 * contact actions sit above it, so they are separate controls, not nested in the card's button.
 */
export default function FirmCard({ firm, onClick }) {
  const phone = firm.phone?.trim() || null;
  const whatsapp = firm.whatsapp?.trim() || phone;
  const hasCoords = firm.latitude != null && firm.longitude != null;
  const photos = firm.attachments ?? [];
  const hours = firm.working_hours?.trim();
  const address = firm.address?.trim();
  const line = hours ? { icon: "clock", text: hours } : address ? { icon: "place", text: address } : null;
  const contact = (method) => () => track("contact_firm", { method, firm_id: firm.id });

  return (
    <div className="relative flex gap-3 p-2.5 rounded-[18px] bg-surface border border-line">
      <button
        type="button"
        onClick={onClick}
        aria-label={firm.name}
        className="absolute inset-0 rounded-[18px] active:bg-surface2"
      />
      <div className="relative pointer-events-none size-24 shrink-0 rounded-[14px] overflow-hidden">
        <PhotoOrMark url={firmCover(firm)} className="size-full" />
        {photos.length > 1 && (
          <span className="absolute bottom-1.5 start-1.5 flex items-center gap-[3px] rounded-[10px] bg-black/55 px-[7px] py-0.5 text-white text-[11px] font-semibold">
            <span role="img" aria-label={S.photosCount(photos.length)} className="flex">
              <Icon name="photoLibrary" size={12} />
            </span>
            <span aria-hidden="true">{photos.length}</span>
          </span>
        )}
      </div>
      <div className="relative pointer-events-none flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex items-start">
          <div className="flex-1 min-w-0 flex items-center gap-1 pt-0.5">
            <h3 dir="auto" className="font-bold text-[15px] truncate">
              {firm.name}
            </h3>
            <FirmVerifiedBadge verified={firm.verified} size={16} />
          </div>
          <span className="pointer-events-auto">
            <FavoriteButton kind="firm" id={firm.id} server={firm.is_favorite} size={32} />
          </span>
        </div>
        <div className="flex gap-1.5 min-w-0">
          {firm.advertised && <AdBadge />}
          {firm.category?.name && <Badge tone="gray">{firm.category.name}</Badge>}
        </div>
        {line && (
          <p className="flex items-center gap-[3px] min-w-0 text-xs text-muted">
            <Icon name={line.icon} size={14} />
            <span dir="auto" className="min-w-0 truncate">
              {line.text}
            </span>
          </p>
        )}
        <div className="flex items-center gap-1.5 mt-0.5 pointer-events-auto w-fit">
          {phone && (
            <a
              href={`tel:${phone}`}
              onClick={contact("call")}
              className="h-8 px-3 flex items-center gap-1 rounded-full bg-primary text-onPrimary text-[13px] font-bold"
            >
              <Icon name="phone" size={16} />
              {S.call}
            </a>
          )}
          {whatsapp ? (
            <a
              href={whatsappUrl(whatsapp)}
              onClick={contact("whatsapp")}
              target="_blank"
              rel="noreferrer"
              aria-label={S.whatsapp}
              className="size-8 grid place-items-center rounded-full bg-surface2"
              style={{ color: WHATSAPP_GREEN }}
            >
              <Icon name="whatsapp" size={17} />
            </a>
          ) : (
            hasCoords && (
              <a
                href={placeUrl(firm.latitude, firm.longitude)}
                onClick={contact("map")}
                target="_blank"
                rel="noreferrer"
                aria-label={S.openMap}
                className="size-8 grid place-items-center rounded-full bg-surface2 text-brand"
              >
                <Icon name="map" size={17} />
              </a>
            )
          )}
        </div>
      </div>
    </div>
  );
}
