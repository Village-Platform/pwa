import type {
  AdvertiserType,
  AttributeDefinition,
  AttributeValue,
  CategoryForm,
  DealType,
  ListingCondition,
  ListingDetails,
  ListingInput,
  ListingPhotoPart,
  PriceType,
  PriceUnit,
  RentPeriod,
} from "../../api/types";

// The listing form's state and rules (Android ListingFormViewModel.kt: ListingFormDraft). Pure, so
// the screen stays thin and the rules are tested on their own.

export const MAX_LISTING_PHOTOS = 5;
export const TITLE_MIN = 3;
export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 1000;
export const LOCATION_MAX = 100;
/** Digits in the price field (the server's maximum is 100,000,000). */
export const PRICE_DIGITS_MAX = 9;

/**
 * A photo on the form: one the listing already has (edit), or a picture picked now (resized, not sent
 * yet). `source` is the file as it was picked, which every edit starts from.
 */
export type FormPhoto =
  | { kind: "existing"; id: number; url: string }
  | { kind: "new"; key: string; blob: Blob; preview: string; source: File };
/** A picture picked now. */
export type NewPhoto = Extract<FormPhoto, { kind: "new" }>;

/** A form field's value as the form holds it: numbers as typed, a list for multi_enum. */
export type DraftAttribute = string | string[] | boolean | null;

export interface ListingDraft {
  title: string;
  categoryId: number | null;
  condition: ListingCondition;
  priceType: PriceType;
  /** As typed: Arabic-Indic, Persian or Latin digits. Per unit for real estate (priceUnit). */
  price: string;
  description: string;
  locationNote: string;
  // Real estate (docs/real-estate-api.md); unused elsewhere.
  dealType: DealType | null;
  rentPeriod: RentPeriod | null;
  advertiserType: AdvertiserType | null;
  priceUnit: PriceUnit | null;
  locationArea: string;
  attributes: Record<string, DraftAttribute>;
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
  dealType: null,
  rentPeriod: null,
  advertiserType: null,
  priceUnit: null,
  locationArea: "",
  attributes: {},
  photos: [],
};

export const LOCATION_AREA_MAX = 60;

/** The price units that set the rent period themselves (the server does the same). */
const IMPLIED_PERIOD: Partial<Record<PriceUnit, RentPeriod>> = { per_month: "monthly", per_feddan_year: "yearly" };

/** A rent priced in total needs its period; a monthly or yearly unit says it already. */
export const needsRentPeriod = (d: Pick<ListingDraft, "dealType" | "priceUnit">) =>
  d.dealType === "rent" && d.priceUnit === "total";

/** The fields of the form that apply to the chosen deal (deposit is rent only). */
export const fieldsFor = (form: CategoryForm, deal: DealType | null) =>
  form.attributes.filter((a) => !a.deal_type || a.deal_type === deal);

/** A number as typed (any digits, a dot or Arabic comma as the decimal point). null = not a number. */
export function parseNumber(text: string): number | null {
  const latin = [...text.trim()]
    .map((ch) => (ch === "٫" || ch === "," ? "." : (toLatin(ch) ?? (ch === "." ? "." : "x"))))
    .join("");
  if (!/^\d+(\.\d+)?$/.test(latin)) return null;
  return Number(latin);
}

const blank = (v: DraftAttribute | undefined) =>
  v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);

/** The field's value is acceptable: set when required, a number in range, an option it offers. */
export function attributeValid(def: AttributeDefinition, v: DraftAttribute | undefined) {
  if (blank(v)) return !def.required;
  switch (def.type) {
    case "number": {
      const n = typeof v === "string" ? parseNumber(v) : null;
      if (n == null) return false;
      if (def.integer && !Number.isInteger(n)) return false;
      return (def.min == null || n >= def.min) && (def.max == null || n <= def.max);
    }
    case "enum":
      return typeof v === "string" && (def.options ?? []).some((o) => o.value === v);
    case "multi_enum":
      return Array.isArray(v) && v.every((x) => (def.options ?? []).some((o) => o.value === x));
    case "text":
      return typeof v === "string" && (def.max == null || v.trim().length <= def.max);
    case "bool":
      return typeof v === "boolean";
    default:
      return true;
  }
}

/** What the real estate part of the form waits for, given the sub-type's form. */
export function realEstateComplete(d: ListingDraft, form: CategoryForm) {
  const units = (d.dealType && form.price_units[d.dealType]) || [];
  return (
    !!d.dealType &&
    !!d.advertiserType &&
    !!d.priceUnit &&
    units.some((u) => u.value === d.priceUnit) &&
    (!needsRentPeriod(d) || !!d.rentPeriod) &&
    d.locationArea.length <= LOCATION_AREA_MAX &&
    fieldsFor(form, d.dealType).every((a) => attributeValid(a, d.attributes[a.key]))
  );
}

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
 * What the submit button waits for: a photo, a category, a valid price (never free), and a title (3–80 letters)
 * or a description. The title is optional, but the listing must say what it is (the model's rule:
 * `description` is required without a title). Real estate also needs a sub-type (`parent`: only the
 * section was picked) and, once its form has loaded, everything realEstateComplete() asks.
 */
export function isComplete(
  d: ListingDraft,
  {
    parent = false,
    form = null,
    maxPhotos = MAX_LISTING_PHOTOS,
  }: { parent?: boolean; form?: CategoryForm | null; maxPhotos?: number } = {},
) {
  if (parent) return false;
  if (form?.real_estate && !realEstateComplete(d, form)) return false;
  const title = d.title.trim();
  return (
    d.photos.length > 0 &&
    d.photos.length <= maxPhotos &&
    (!title || (title.length >= TITLE_MIN && title.length <= TITLE_MAX)) &&
    (!!title || !!d.description.trim()) &&
    d.categoryId != null &&
    d.priceType !== "free" &&
    (parsePrice(d.price) ?? 0) > 0 &&
    d.description.length <= DESCRIPTION_MAX &&
    d.locationNote.length <= LOCATION_MAX
  );
}

/**
 * The edits the server reviews again on a live listing: the title, the price or its type, or a new
 * photo; for real estate also the deal, the rent period, the price unit or any attribute.
 */
export function changesReviewedFields(d: ListingDraft, original: ListingDraft) {
  return (
    d.title.trim() !== original.title.trim() ||
    d.dealType !== original.dealType ||
    d.rentPeriod !== original.rentPeriod ||
    d.priceUnit !== original.priceUnit ||
    JSON.stringify(d.attributes) !== JSON.stringify(original.attributes) ||
    d.priceType !== original.priceType ||
    parsePrice(d.price) !== parsePrice(original.price) ||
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
  return (
    (Object.keys(a) as (keyof DraftText)[]).some((k) =>
      k === "attributes" ? JSON.stringify(a[k]) !== JSON.stringify(b[k]) : a[k] !== b[k],
    ) || photosChanged(d.photos, original.photos)
  );
}

/**
 * The form filled from a listing to edit, photos in their order. An old free listing starts on a fixed
 * price, empty: free is no longer offered.
 */
export function draftFrom(
  l: Pick<
    ListingDetails,
    "title" | "category" | "condition" | "price_type" | "price" | "description" | "location_note" | "images"
  > &
    Partial<
      Pick<
        ListingDetails,
        "deal_type" | "rent_period" | "advertiser_type" | "price_unit" | "location_area" | "attributes"
      >
    >,
): ListingDraft {
  const attributes: Record<string, DraftAttribute> = {};
  for (const [k, v] of Object.entries(l.attributes ?? {})) {
    attributes[k] = typeof v === "number" ? String(v) : Array.isArray(v) ? v.map(String) : (v as DraftAttribute);
  }
  return {
    dealType: l.deal_type ?? null,
    rentPeriod: l.rent_period ?? null,
    advertiserType: l.advertiser_type ?? null,
    priceUnit: l.price_unit ?? null,
    locationArea: l.location_area ?? "",
    attributes,
    title: l.title ?? "",
    categoryId: l.category.id,
    condition: l.condition ?? "used",
    priceType: l.price_type === "free" ? "fixed" : l.price_type,
    price: l.price?.toString() ?? "",
    description: l.description ?? "",
    locationNote: l.location_note ?? "",
    photos: [...(l.images ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((img) => ({ kind: "existing", id: img.id, url: img.url })),
  };
}

/**
 * The real estate fields to send: the sub-type's fields for the deal (numbers parsed, blanks empty so
 * an edit clears them), and every other stored one emptied (a field of the other deal, an old key).
 */
export function realEstateInput(d: ListingDraft, form: CategoryForm): NonNullable<ListingInput["realEstate"]> {
  const fields = fieldsFor(form, d.dealType);
  const attributes: Record<string, AttributeValue | null> = {};
  for (const key of Object.keys(d.attributes)) attributes[key] = null;
  for (const def of fields) {
    const v = d.attributes[def.key];
    if (blank(v)) attributes[def.key] = null;
    else if (def.type === "number") attributes[def.key] = parseNumber(v as string);
    else attributes[def.key] = v as AttributeValue;
  }
  return {
    dealType: d.dealType as DealType,
    rentPeriod: d.dealType !== "rent" ? null : (d.priceUnit && IMPLIED_PERIOD[d.priceUnit]) || d.rentPeriod,
    advertiserType: d.advertiserType as AdvertiserType,
    priceUnit: d.priceUnit as PriceUnit,
    locationArea: d.locationArea,
    attributes,
  };
}

/** The request's fields. Only for a complete draft (it has a category, and a loaded form for real estate). */
export const toInput = (d: ListingDraft, form: CategoryForm | null = null): ListingInput => ({
  title: d.title,
  categoryId: d.categoryId as number,
  condition: d.condition,
  priceType: d.priceType,
  price: parsePrice(d.price),
  description: d.description,
  locationNote: d.locationNote,
  realEstate: form?.real_estate ? realEstateInput(d, form) : null,
});

/** Farm land is stored in سهم: 1 فدان = 24 قيراط, 1 قيراط = 24 سهم. */
export const SAHM_PER_QIRAT = 24;
export const QIRAT_PER_FEDDAN = 24;

/** سهم → [فدان, قيراط, سهم]. */
export function splitSahm(total: number) {
  const perFeddan = SAHM_PER_QIRAT * QIRAT_PER_FEDDAN;
  return [Math.floor(total / perFeddan), Math.floor((total % perFeddan) / SAHM_PER_QIRAT), total % SAHM_PER_QIRAT];
}

/** [فدان, قيراط, سهم] → سهم. */
export const joinSahm = (feddan: number, qirat: number, sahm: number) =>
  (feddan * QIRAT_PER_FEDDAN + qirat) * SAHM_PER_QIRAT + sahm;

/** The `images[]` parts in order: kept ids and new pictures. */
export const photoParts = (photos: FormPhoto[]): ListingPhotoPart[] =>
  photos.map((p) => (p.kind === "existing" ? p.id : p.blob));

/** Puts an edited picture in place of the new photo with `key`, with a new preview. The caller revokes the old one. */
export const replacePhoto = (photos: FormPhoto[], key: string, blob: Blob): FormPhoto[] =>
  photos.map((p) => (p.kind === "new" && p.key === key ? { ...p, blob, preview: URL.createObjectURL(blob) } : p));

/** Moves the photo at `from` to `to` (no change when either is out of range). */
export function movePhoto(photos: FormPhoto[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= photos.length || to >= photos.length) return photos;
  const next = [...photos];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
