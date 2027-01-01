import { S } from "./strings";
import type { AppNotification } from "../api/types";
import { listingNotificationTarget, MY_LISTINGS_PATH, MY_WANTED_PATH, savedSearchTarget } from "./market";

/**
 * A firm's status for its owner. The server marks a rejection as `suspended` plus a `rejection_reason`
 * (rule F11), so "suspended" with a reason reads as "rejected".
 */
export function firmStatusLabel(
  firm: { status: string; rejection_reason?: string | null },
  labels: { firmStatus: Record<string, string>; firmStatusRejected: string },
) {
  if (firm.status === "suspended" && firm.rejection_reason) return labels.firmStatusRejected;
  return labels.firmStatus[firm.status] || firm.status;
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arabicGrouped = new Intl.NumberFormat("ar-EG", { useGrouping: true });

/**
 * 4500 → «٤٬٥٠٠»: Arabic-Indic digits with the Arabic thousands separator (Android arabicNumber() in
 * Common.kt). Only where Android uses it: counts on posts, the market, the unread badge, photo numbers.
 * Phone numbers, dates and most relative times stay in Latin digits, as on Android.
 */
export const arabicNumber = (n: number) => arabicGrouped.format(n);

/** Latin digits in `text` as Arabic-Indic ones, other characters unchanged (Android arabicDigits()). */
export const arabicDigits = (text: string) => text.replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);

/** The unread count on the bell: Arabic digits, «٩+» above nine (Android HomeScreen BellButton). */
export const unreadBadge = (n: number) => (n > 9 ? `${arabicNumber(9)}+` : arabicNumber(n));

/** Badge colour. */
export type Tone = "gold" | "brand" | "red" | "green" | "gray";

/** yyyy/MM/dd with Latin digits, like formatDate() in the Android app's Common.kt. */
export function formatDate(iso: string | null | undefined) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
}

// Same wording as relativeTime() in the Android app's ui/components/Common.kt.
export function relativeTime(iso: string | null | undefined) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "";
  const minutes = Math.floor((Date.now() - d.getTime()) / 60000);
  if (minutes < 0) return formatDate(iso);
  if (minutes < 1) return S.ago.now;
  if (minutes < 60) return minutes === 1 ? S.ago.minute : S.ago.minutes(minutes);
  if (minutes < 60 * 24) {
    const h = Math.floor(minutes / 60);
    if (h === 1) return S.ago.hour;
    if (h === 2) return S.ago.hours2;
    return S.ago.hours(h);
  }
  const days = Math.floor(minutes / (60 * 24));
  if (days === 1) return S.ago.day;
  if (days === 2) return S.ago.days2;
  if (days <= 6) return S.ago.days(days);
  if (days <= 13) return S.ago.week;
  if (days <= 29) return S.ago.weeks(Math.floor(days / 7));
  return formatDate(iso);
}

/** The text on one line: runs of whitespace (newlines too) as one space. */
export const collapseWhitespace = (text: string | null | undefined) => (text || "").replace(/\s+/g, " ").trim();

/**
 * A title for rows that need one line: the title, or (titles are optional) the start of `fallback`
 * with whitespace collapsed, cut at `length` characters + «…». Android `displayTitle` (Common.kt).
 */
export function displayTitle(title: string | null | undefined, fallback: string | null | undefined, length = 60) {
  if (title?.trim()) return title;
  const text = collapseWhitespace(fallback);
  return text.length > length ? text.slice(0, length).trimEnd() + "…" : text;
}

const MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

/**
 * The time of day, "3:05 م", with the day before it when it is not today ("18 ديسمبر 3:05 م"). Same as
 * formatClock() in the Android app's Common.kt (java.time in Arabic: Latin digits, ص / م).
 */
export function clockTime(iso: string | null | undefined) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "";
  const clock = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "ص" : "م"}`;
  return d.toDateString() === new Date().toDateString() ? clock : `${d.getDate()} ${MONTHS[d.getMonth()]} ${clock}`;
}

/** "٣١ مارس ٢٠٢٧". */
export function longDate(iso: string | null | undefined) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "";
  return arabicDigits(`${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`);
}

/** Egyptian local numbers (01xxxxxxxxx) become international (201xxxxxxxxx) for wa.me links. */
export function whatsappUrl(number: string) {
  const digits = String(number).replace(/\D/g, "");
  return `https://wa.me/${digits.startsWith("0") ? "2" + digits : digits}`;
}

/**
 * Arabic-Indic (٠١٢…) and Eastern Arabic-Indic (۰۱۲…) digits, and the Arabic decimal separator (٫),
 * as Latin ones. Arabic keyboards type these; the API and Number() expect 0-9.
 */
export function normalizeDigits(text: string) {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, ".");
}

export const validPhone = (p: string) => /^01\d{9}$/.test(normalizeDigits(p).trim());

/** Android's phone fields keep digits only (Arabic ones become 0-9), at most 11. */
export const phoneDigits = (text: string) => normalizeDigits(text).replace(/\D/g, "").slice(0, 11);

/** The one `name` the server takes, from sign-up's first and last name (Android AuthViewModel.register). */
export const fullName = (first: string, last: string) => `${first.trim()} ${last.trim()}`.trim();

/** Both empty, or both numbers within range (lat ±90, lng ±180), like the server's rule F13. */
export function validCoordinates(latitude: string, longitude: string) {
  const lat = normalizeDigits(latitude).trim();
  const lng = normalizeDigits(longitude).trim();
  if (lat === "" && lng === "") return true;
  if (lat === "" || lng === "") return false;
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
}

// Compound first names (Android Common.kt NAME_PREFIXES): «أبو أحمد», not «أبو».
const NAME_PREFIXES = new Set(["أم", "ام", "أبو", "ابو", "عبد"]);

/** The first name to greet with (Android firstName()): "عبد الله" for "عبد الله محمد"; null when empty. */
export function firstName(name: string | null | undefined): string | null {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return words.length > 1 && NAME_PREFIXES.has(words[0]) ? `${words[0]} ${words[1]}` : words[0];
}

export const greeting = (S: { goodMorning: string; goodEvening: string }) =>
  new Date().getHours() < 12 ? S.goodMorning : S.goodEvening;

/** 24900 piasters -> "249 ج.م" (same as egp() in the Android app). */
export function egp(cents: number) {
  const pounds = cents / 100;
  return `${Number.isInteger(pounds) ? pounds : pounds.toFixed(2)} ${S.currency}`;
}

export const firmStatusTone = (s: string): Tone => (s === "pending" ? "gold" : s === "suspended" ? "red" : "green");
/**
 * Posts are news or deaths (Android Common.kt kindLabel / kindTone). The server still has the old
 * `article` / `announcement` kinds, so anything that is not `deaths` shows as news.
 */
export const kindTone = (k: string): Tone => (k === "deaths" ? "gray" : "green");
export const kindLabel = (k: string) => (k === "deaths" ? S.kind.deaths : S.kind.news);

/** Icon name for a notification row, from the server's kind (Common.kt notificationIcon). */
export function notificationIcon(kind = "") {
  if (kind.startsWith("supporter")) return "volunteerActivism";
  if (kind.includes("wanted_request")) return "campaign";
  if (kind.includes("saved_search")) return "bell";
  if (kind.includes("listing")) return "shoppingBag";
  if (kind.includes("food")) return "delivery";
  if (kind.includes("firm")) return "storefront";
  if (kind.includes("article") || kind.includes("news")) return "news";
  if (kind.includes("invit")) return "handshake";
  return "bell";
}

/**
 * Where a notification tap leads: the server's destination (data.screen + data.id), else a guess
 * from its kind. Same table as Android's NotificationClickAction. Returns a path, or null (a category
 * screen without an id). Anything it does not know opens the inbox.
 */
export function notificationAction(
  n: AppNotification,
  { foodOrderingOn = null }: { foodOrderingOn?: boolean | null } = {},
) {
  // A supporter's request or plan: the server sends no screen, so that Android opens its inbox.
  if (n.data?.type === "supporter_status") return "/support/status";
  const screen = n.data?.screen;
  const id = n.data?.id;
  let to: string | null = "/notifications";
  if (screen && screen !== "none") {
    const targets: Record<string, string | null> = {
      article: id ? `/news/${id}` : "/news",
      firm: id ? `/firms/${id}` : "/my-firms",
      category: id ? `/explore?category=${id}` : null,
      // The kind travels with inbox rows (and with pushes once the server adds it to their data).
      my_listing: listingNotificationTarget(n.kind, id),
      // Real estate: a wanted request was reviewed (your requests); new listings match an alert (its results).
      my_wanted_request: MY_WANTED_PATH,
      saved_search: savedSearchTarget(id),
      // A food order's status changed: its live screen (`id` is the tracking token). Ordering known off
      // (Android: Notifications) → the inbox.
      food_order: id && foodOrderingOn !== false ? `/food/orders/${encodeURIComponent(id)}` : "/notifications",
    };
    // A screen this app does not know yet opens the inbox (the contract that keeps old apps safe).
    to = Object.hasOwn(targets, screen) ? targets[screen] : "/notifications";
  } else if (n.kind) {
    const k = n.kind;
    if (k.includes("wanted_request")) to = MY_WANTED_PATH;
    else if (k.includes("saved_search")) to = savedSearchTarget(null);
    else if (k.includes("listing")) to = MY_LISTINGS_PATH;
    else if (k.includes("firm")) to = "/my-firms";
    else if (k.includes("article") || k.includes("news")) to = "/news";
  }
  return to;
}

// Latitude, longitude in text or a Google Maps URL ("30.36,31.21", "@30.36,31.21,17z", "?q=30.36,31.21").
// Same pattern as LocationPicker.parseCoordinates on Android. Short links (maps.app.goo.gl) cannot be
// expanded from the browser (no CORS), so those need the full link or the numbers.
const COORD = /(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/;
export function parseCoordinates(input: string) {
  let text = normalizeDigits(String(input));
  try {
    text = decodeURIComponent(text);
  } catch {
    // Not URL-encoded (for example a bare "%"): match the text as it is.
  }
  const m = text.match(COORD);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** A firm's cover photo (Android FirmDto.coverUrl): `cover_url` when sent, else its first photo; null without one. */
export const firmCover = (firm: { cover_url?: string | null; attachments?: { url: string }[] } | null | undefined) =>
  firm?.cover_url || firm?.attachments?.[0]?.url || null;
