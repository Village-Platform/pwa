import { S } from "./strings";
import type { PriceType } from "../api/types";

// Marketplace wording and numbers (Android ui/components/Common.kt: listingPrice, listingCountLabel,
// displayTitle, formatMonthYear). Pure functions, so the screens stay thin.

const numberFormat = new Intl.NumberFormat("ar-EG", { useGrouping: true });

/** 4500 → «٤٬٥٠٠» (Arabic-Indic digits, Arabic thousands separator). */
export const arabicNumber = (n: number) => numberFormat.format(n);

/**
 * A price for cards and the listing page: «ببلاش / هدية» when free, else «٤٬٥٠٠ ج», with «قابل
 * للتفاوض» after it for a negotiable price (unless `withNote` is false). Empty for a negotiable
 * listing without a price and `withNote` false.
 */
export function listingPrice(price: number | null, type: PriceType | string, { withNote = true } = {}) {
  if (type === "free") return S.priceFreeGift;
  const amount = price != null ? `${arabicNumber(price)} ${S.pound}` : null;
  const note = type === "negotiable" && withNote ? S.priceType.negotiable : null;
  return [amount, note].filter(Boolean).join(" · ");
}

/** The price as a screen reader should say it: the word «جنيه» instead of the short sign. */
export function listingPriceSpoken(price: number | null, type: PriceType | string) {
  if (type === "free") return S.priceSpokenFree;
  if (type === "negotiable") return price != null ? S.priceSpokenNegotiable(price) : S.priceType.negotiable;
  return price != null ? S.priceSpoken(price) : "";
}

const TITLE_MAX = 60;

/**
 * The title to show: the listing's own, else `fallback` (cards: the category name; the listing
 * page: the description, else the category) with whitespace collapsed and cut at 60 characters.
 */
export function listingTitle(title: string | null | undefined, fallback: string | null | undefined) {
  if (title?.trim()) return title;
  const text = (fallback ?? "").replace(/\s+/g, " ").trim();
  return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX).trimEnd()}…` : text;
}

/** "N listings" with Arabic counting: none, one, two, 3 to 10 (by the last two digits), 11 and up. */
export function listingCountLabel(n: number) {
  if (n <= 0) return S.listingCount.zero;
  if (n === 1) return S.listingCount.one;
  if (n === 2) return S.listingCount.two;
  const rest = n % 100;
  return rest >= 3 && rest <= 10 ? S.listingCount.few(arabicNumber(n)) : S.listingCount.many(arabicNumber(n));
}

const monthYear = new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-01-05" (or a full timestamp) → «يناير ٢٠٢٦». Empty when unreadable. */
export function formatMonthYear(iso: string | null | undefined) {
  const m = iso?.match(/^(\d{4})-(\d{2})/);
  if (!m) return "";
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  return isNaN(date.getTime()) ? "" : monthYear.format(date).replace(/٬/g, "");
}

/** The seller's chat message about one listing, on top of its wa.me link. */
export const whatsappMessageUrl = (link: string, title: string) =>
  `${link}?text=${encodeURIComponent(S.listingWhatsappMessage(title))}`;

// TODO(feat/marketplace-sell): the My listings screen. Notifications, the market's bag button and
// «إدارة الإعلان» already lead here.
export const MY_LISTINGS_PATH = "/my-listings";

/**
 * Where a listing notification leads (Android parseNotificationAction): an approved listing with an
 * id opens its page; anything else about your listings (rejected, expiring, expired) opens My listings.
 */
export const listingNotificationTarget = (kind: string | null | undefined, id: number | string | null | undefined) =>
  kind === "listing_approved" && id ? `/market/${id}` : MY_LISTINGS_PATH;
