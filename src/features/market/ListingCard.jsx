import { useEffect, useState } from "react";
import { assetUrl } from "../../api/client";
import { relativeTime } from "../../lib/format";
import { dealLabel, isRealEstate, listingTitle, priceOf, priceSpokenOf } from "../../lib/market";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { Badge } from "../../components/ui.jsx";

// A failed cover is asked for again after 2, 4 and 6 seconds (Android ListingCover), then the tile stays.
const RETRY_DELAYS = [2000, 4000, 6000];

/** The cover photo, or a neutral tile with a picture icon while it loads or when there is none. */
function Cover({ url, className = "h-[120px]" }) {
  const src = assetUrl(url);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!failed || attempt >= RETRY_DELAYS.length) return;
    const t = setTimeout(() => {
      setFailed(false);
      setAttempt((a) => a + 1);
    }, RETRY_DELAYS[attempt]);
    return () => clearTimeout(t);
  }, [failed, attempt]);
  const shown = src && !failed;
  return (
    <div className={`relative bg-surface2 grid place-items-center overflow-hidden ${className}`}>
      {!loaded && <Icon name="image" size={28} className="text-muted" />}
      {shown && (
        <img
          key={attempt}
          src={attempt ? `${src}${src.includes("?") ? "&" : "?"}retry=${attempt}` : src}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setFailed(true);
          }}
          className={`absolute inset-0 w-full h-full object-cover ${loaded ? "" : "opacity-0"}`}
        />
      )}
    </div>
  );
}

/**
 * A listing in the market grid and the saved listings (Android ListingCard): cover, condition pill,
 * a two-line title (the category name when it has none), the price and how long ago it went up.
 * `hideCondition` leaves the pill out (Home's «جديد في السوق» row, as Android). Real estate shows its
 * deal instead of a condition, the server's price text (per unit and in total) and its facts.
 */
export default function ListingCard({ listing, onClick, hideCondition = false }) {
  const title = listingTitle(listing.title, listing.category?.name);
  const realEstate = isRealEstate(listing);
  // The list price leaves the negotiable note out (the page shows it).
  const price = priceOf(listing, { withNote: false });
  const pill = realEstate ? dealLabel(listing.deal_type) : !hideCondition && S.condition[listing.condition];
  const facts = realEstate ? (listing.facts ?? []).slice(0, 3).join(" · ") : "";
  return (
    // relative: holds the sr-only price (position: absolute). Without it a card in a sideways-scrolling
    // row escapes the row's clipping and makes the page wider than the phone (#57).
    <button
      type="button"
      onClick={onClick}
      className="relative flex flex-col w-full h-full min-w-0 text-start rounded-2xl bg-surface border border-line overflow-hidden active:bg-surface2"
    >
      <div className="relative w-full">
        <Cover url={listing.cover_thumb_url} />
        {pill && (
          <span className="absolute top-2 inset-s-2 rounded-full bg-page/85 px-2 py-0.5 text-[11px] font-bold text-ink">
            {pill}
          </span>
        )}
        {realEstate && listing.is_inspected && (
          <span className="absolute top-2 inset-e-2 rounded-full bg-ok px-2 py-0.5 text-[11px] font-bold text-white">
            {S.realEstate.inspected}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1 p-2.5 w-full">
        <p className="font-bold text-sm leading-snug line-clamp-2 min-h-[2lh]">{title}</p>
        {price && (
          <p className={`font-extrabold text-brand ${realEstate ? "text-[13px] leading-snug line-clamp-2" : ""}`}>
            <span className="sr-only">{priceSpokenOf(listing)}</span>
            <span aria-hidden="true">{price}</span>
          </p>
        )}
        {facts && <p className="text-xs text-ink line-clamp-1">{facts}</p>}
        <p className="text-xs text-muted">{relativeTime(listing.created_at)}</p>
      </div>
    </button>
  );
}

/**
 * ListingCard for a list (Android ListingRow): the photo at the side, then the title, the price with its
 * negotiable note (there is room for it here), real estate facts, and the condition or deal with the time.
 */
export function ListingRow({ listing, onClick }) {
  const realEstate = isRealEstate(listing);
  const price = priceOf(listing);
  const tag = realEstate ? dealLabel(listing.deal_type) : S.condition[listing.condition];
  const facts = realEstate ? (listing.facts ?? []).slice(0, 3).join(" · ") : "";
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex w-full min-w-0 gap-3 rounded-2xl border border-line bg-surface p-2.5 text-start active:bg-surface2"
    >
      <Cover url={listing.cover_thumb_url} className="size-24 shrink-0 rounded-xl" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span dir="auto" className="line-clamp-2 text-sm leading-snug font-bold">
          {listingTitle(listing.title, listing.category?.name)}
        </span>
        {price && (
          <span className="line-clamp-2 text-sm leading-snug font-extrabold text-brand">
            <span className="sr-only">{priceSpokenOf(listing)}</span>
            <span aria-hidden="true">{price}</span>
          </span>
        )}
        {facts && <span className="truncate text-xs text-ink">{facts}</span>}
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {tag && <Badge tone="gray">{tag}</Badge>}
          {realEstate && listing.is_inspected && <Badge tone="brand">{S.realEstate.inspected}</Badge>}
          {relativeTime(listing.created_at)}
        </span>
      </span>
    </button>
  );
}

/** Placeholder cards while a grid loads: `rows` × `columns`. */
export function ListingGridSkeleton({ rows = 3, columns = 2 }) {
  return (
    <div className="grid grid-cols-2 gap-3 px-4 py-2" aria-label={S.loading}>
      {Array.from({ length: rows * columns }, (_, i) => (
        <div key={i} className="rounded-2xl bg-surface border border-line overflow-hidden">
          <div className="h-[120px] bg-surface2 animate-pulse" />
          <div className="p-2.5 space-y-2">
            <div className="h-3.5 rounded bg-surface2 animate-pulse" />
            <div className="h-3.5 w-2/3 rounded bg-surface2 animate-pulse" />
            <div className="h-3 w-1/3 rounded bg-surface2 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The 2-column grid with its paging, shared by the market and the saved listings. */
export const LISTING_GRID = "grid grid-cols-2 gap-3 px-4";
export const gridSkeleton = (count) => <ListingGridSkeleton rows={Math.max(1, Math.ceil(count / 2))} />;
