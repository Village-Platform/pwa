import { formatDate } from "../../lib/format";
import { arabicNumber } from "../../lib/format";
import { S } from "../../lib/strings";
import type { ListingStatus, MyListing } from "../../api/types";

// My listings' filters and wording (Android MyListingsViewModel.kt, MyListingsScreen.kt). Pure.

export type MyListingsFilter = "all" | "active" | "pending" | "expired" | "sold";

/** The statuses each chip asks for. «منتهي» also shows rejected listings: both wait for the owner. */
export const FILTER_STATUSES: Record<MyListingsFilter, ListingStatus[]> = {
  all: [],
  active: ["active"],
  pending: ["pending"],
  expired: ["expired", "rejected"],
  // Closed deals: sold, and real estate that was rented (it can come back with «متاحة تاني»).
  sold: ["sold", "rented"],
};

export const FILTERS: MyListingsFilter[] = ["all", "active", "pending", "expired", "sold"];

export const filterLabel = (f: MyListingsFilter) =>
  f === "all" ? S.all : f === "sold" ? S.myListingsFilterClosed : S.listingStatus[f];

/** The listing still belongs under the chip (after it was sold or renewed here). */
export const filterShows = (f: MyListingsFilter, l: Pick<MyListing, "status">) =>
  FILTER_STATUSES[f].length === 0 || FILTER_STATUSES[f].includes(l.status);

const DAY_MS = 24 * 60 * 60 * 1000;

/** «النهارده», «امبارح», «من ٥ أيام», «من أسبوعين»… by calendar days; a date after four weeks. */
export function relativeDays(iso: string | null | undefined, now = new Date()) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "";
  const day = (t: Date) => Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
  const days = Math.round((day(now) - day(d)) / DAY_MS);
  if (days <= 0) return S.days.today;
  if (days === 1) return S.days.yesterday;
  if (days === 2) return S.days.two;
  if (days <= 6) return S.days.few(arabicNumber(days));
  if (days <= 13) return S.days.week;
  if (days <= 20) return S.days.twoWeeks;
  if (days <= 29) return S.days.weeks(arabicNumber(Math.floor(days / 7)));
  return formatDate(iso);
}

/** «باقي ٥ يوم», «اتبعت النهارده», «انتهى من يومين», «اتباعت امبارح»… */
export function metaLine(l: MyListing, now = new Date()) {
  switch (l.status) {
    case "active":
      if (l.days_left == null) return "";
      return l.days_left <= 0 ? S.myListingsMetaLastDay : S.myListingsMetaDaysLeft(arabicNumber(l.days_left));
    case "pending":
      return S.myListingsMetaSent(relativeDays(l.updated_at || l.created_at, now));
    case "expired":
      return S.myListingsMetaExpired(relativeDays(l.expires_at, now));
    case "sold":
      return S.myListingsMetaSold(relativeDays(l.sold_at, now));
    case "rented":
      return S.myListingsMetaRented(relativeDays(l.rented_at, now));
    default:
      return relativeDays(l.updated_at || l.created_at, now);
  }
}

/** The note under a card that waits for something: review, a fix, or a renewal. */
export function statusNote(l: MyListing) {
  switch (l.status) {
    case "pending":
      return S.myListingsNotePending;
    case "rejected":
      return S.myListingsNoteRejected((l.rejection_reason ?? "").trim().replace(/\.+$/, ""));
    case "expired":
      return S.myListingsNoteExpired;
    default:
      return null;
  }
}

/** Text, 10% background and 35% border, from the badge tones (Android statusColors). */
export const STATUS_CLASSES: Record<ListingStatus, string> = {
  active: "text-ok bg-ok/10 border-ok/35",
  pending: "text-goldInk bg-goldInk/10 border-goldInk/35",
  rejected: "text-bad bg-bad/10 border-bad/35",
  sold: "text-brand bg-brand/10 border-brand/35",
  expired: "text-muted bg-muted/10 border-muted/35",
  rented: "text-brand bg-brand/10 border-brand/35",
};

/**
 * The owner may edit in these states (a sold one is final; a pending one waits for review). A rented
 * one stays rented unless the edit is one the server reviews again.
 */
export const canEditListing = (l: Pick<MyListing, "status">) =>
  ["active", "expired", "rejected", "rented"].includes(l.status);
