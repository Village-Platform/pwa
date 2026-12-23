import type { GuestContact } from "./checkoutStore";

/*
 * The name and phone a guest types at checkout (Android data/food/GuestContact.kt, backend#372). Our
 * backend signs them into a guest DorfSys token; nobody checks the phone, so the restaurant calls to
 * confirm.
 */

/** The backend's limit (FoodOrders::Guest). */
export const MAX_GUEST_NAME_LENGTH = 120;

const EGYPTIAN_MOBILE = /^01[0125]\d{8}$/;

/**
 * An Egyptian mobile in any spelling people type ("+20 100 111 2223", "00201001112223", Arabic-Indic
 * digits) as `01xxxxxxxxx`, or null when it isn't one.
 */
export function normalizeGuestPhone(raw: string): string | null {
  const digits = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "");
  const national = digits.startsWith("0020")
    ? digits.slice(4)
    : digits.startsWith("20") && digits.length === 12
      ? digits.slice(2)
      : digits;
  const local = national.length === 10 && national.startsWith("1") ? `0${national}` : national;
  return EGYPTIAN_MOBILE.test(local) ? local : null;
}

export type GuestProblem = "nameMissing" | "nameTooLong" | "phoneInvalid";

export function guestNameProblem(name: string): GuestProblem | null {
  const trimmed = name.trim();
  if (!trimmed) return "nameMissing";
  return trimmed.length > MAX_GUEST_NAME_LENGTH ? "nameTooLong" : null;
}

export const guestPhoneProblem = (phone: string): GuestProblem | null =>
  normalizeGuestPhone(phone) == null ? "phoneInvalid" : null;

/** As sent: the name with its spaces tidied, the phone as `01…`; null while either has a problem. */
export function normalizedGuest({ name, phone }: GuestContact): GuestContact | null {
  const local = normalizeGuestPhone(phone);
  if (guestNameProblem(name) || !local) return null;
  return { name: name.trim().split(/\s+/).join(" "), phone: local };
}
