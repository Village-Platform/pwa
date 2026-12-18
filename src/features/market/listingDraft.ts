import type { ListingCondition, ListingDetails, ListingInput, ListingPhotoPart, PriceType } from "../../api/types";

// The listing form's state and rules (Android ListingFormViewModel.kt: ListingFormDraft). Pure, so
// the screen stays thin and the rules are tested on their own.

export const MAX_LISTING_PHOTOS = 5;
export const TITLE_MIN = 3;
export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 1000;
export const LOCATION_MAX = 100;
/** Digits in the price field (the server's maximum is 100,000,000). */
export const PRICE_DIGITS_MAX = 9;

/** A photo on the form: one the listing already has (edit), or a picture picked now (resized, not sent yet). */
export type FormPhoto =
  { kind: "existing"; id: number; url: string } | { kind: "new"; key: string; blob: Blob; preview: string };

export interface ListingDraft {
  title: string;
  categoryId: number | null;
  condition: ListingCondition;
  priceType: PriceType;
  /** As typed: Arabic-Indic, Persian or Latin digits. */
  price: string;
  description: string;
  locationNote: string;
  photos: FormPhoto[];
}

export const EMPTY_DRAFT: ListingDraft = {
  title: "",
  categoryId: null,
  condition: "used",
  priceType: "fixed",
  price: "",
  description: "",
  locationNote: "",
  photos: [],
};

const toLatin = (ch: string) => {
  const code = ch.charCodeAt(0);
  if (code >= 0x30 && code <= 0x39) return ch;
  if (code >= 0x660 && code <= 0x669) return String(code - 0x660);
  if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0);
  return null;
};

/** Arabic-Indic, Persian and Latin digits all count; separators and spaces are ignored. null = not a number. */
export function parsePrice(text: string): number | null {
  const digits = [...text].map(toLatin).filter(Boolean).join("");
  if (!digits || digits.length > PRICE_DIGITS_MAX) return null;
  return Number(digits);
}

/** Keeps only digits (any of the three scripts) in the price field, at most 9. */
export const cleanPriceInput = (text: string) =>
  [...text]
    .filter((ch) => toLatin(ch) != null)
    .slice(0, PRICE_DIGITS_MAX)
    .join("");

/**
 * What the submit button waits for: a photo, a category, a valid price, and a title (3–80 letters)
 * or a description. The title is optional, but the listing must say what it is (the model's rule:
 * `description` is required without a title).
 */
export function isComplete(d: ListingDraft) {
  const title = d.title.trim();
  return (
    d.photos.length > 0 &&
    (!title || (title.length >= TITLE_MIN && title.length <= TITLE_MAX)) &&
    (!!title || !!d.description.trim()) &&
    d.categoryId != null &&
    (d.priceType === "free" || (parsePrice(d.price) ?? 0) > 0) &&
    d.description.length <= DESCRIPTION_MAX &&
    d.locationNote.length <= LOCATION_MAX
  );
}

/** The edits the server reviews again on a live listing: the title, the price or its type, or a new photo. */
export function changesReviewedFields(d: ListingDraft, original: ListingDraft) {
  return (
    d.title.trim() !== original.title.trim() ||
    d.priceType !== original.priceType ||
    (d.priceType !== "free" && parsePrice(d.price) !== parsePrice(original.price)) ||
    d.photos.some((p) => p.kind === "new")
  );
}

const photoKey = (p: FormPhoto) => (p.kind === "existing" ? `e:${p.id}` : `n:${p.key}`);

/** The photo list differs (content or order). */
export const photosChanged = (a: FormPhoto[], b: FormPhoto[]) =>
  a.length !== b.length || a.some((p, i) => photoKey(p) !== photoKey(b[i]));

/** The text fields, which are what a new draft keeps across a reload (photos are not kept). */
export type DraftText = Omit<ListingDraft, "photos">;
export const draftText = ({ photos: _photos, ...text }: ListingDraft): DraftText => text;

/** Anything differs from what was loaded (an empty form for a new listing). */
export function hasChanges(d: ListingDraft, original: ListingDraft) {
  const a = draftText(d);
  const b = draftText(original);
  return (Object.keys(a) as (keyof DraftText)[]).some((k) => a[k] !== b[k]) || photosChanged(d.photos, original.photos);
}

/** The form filled from a listing to edit, photos in their order. */
export function draftFrom(
  l: Pick<
    ListingDetails,
    "title" | "category" | "condition" | "price_type" | "price" | "description" | "location_note" | "images"
  >,
): ListingDraft {
  return {
    title: l.title ?? "",
    categoryId: l.category.id,
    condition: l.condition ?? "used",
    priceType: l.price_type,
    price: l.price?.toString() ?? "",
    description: l.description ?? "",
    locationNote: l.location_note ?? "",
    photos: [...(l.images ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((img) => ({ kind: "existing", id: img.id, url: img.url })),
  };
}

/** The request's fields. Only for a complete draft (it has a category). */
export const toInput = (d: ListingDraft): ListingInput => ({
  title: d.title,
  categoryId: d.categoryId as number,
  condition: d.condition,
  priceType: d.priceType,
  price: d.priceType === "free" ? null : parsePrice(d.price),
  description: d.description,
  locationNote: d.locationNote,
});

/** The `images[]` parts in order: kept ids and new pictures. */
export const photoParts = (photos: FormPhoto[]): ListingPhotoPart[] =>
  photos.map((p) => (p.kind === "existing" ? p.id : p.blob));

/** Moves the photo at `from` to `to` (no change when either is out of range). */
export function movePhoto(photos: FormPhoto[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= photos.length || to >= photos.length) return photos;
  const next = [...photos];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
