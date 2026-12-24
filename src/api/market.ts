import { api, upload } from "./client";
import { imageFileName } from "../lib/images";
import type {
  CategoryForm,
  Envelope,
  ListingCategory,
  ListingDetails,
  Listing,
  ListingFilters,
  ListingInput,
  ListingPhotoPart,
  ListingStatus,
  MyListing,
  Page,
  ReportReason,
} from "./types";

// The categories change only with a release of the server: ask once per session (Android keeps
// them in memory too). A failed answer is not kept, so the next call asks again.
let categories: Promise<ListingCategory[]> | null = null;

/** Test helper: forget the cached categories. */
export function __resetListingCategoriesForTest() {
  categories = null;
}

/**
 * The multipart body of create / edit, in the order Android sends it: every `listing[...]` field
 * (trimmed; an empty one clears it, the price is empty for a free item), then one `images[]` part per
 * photo in order: a kept photo's id, or a new picture. `photos` null sends no `images[]` at all, so
 * an edit leaves the photos alone.
 */
export function listingFormData(input: ListingInput, photos: ListingPhotoPart[] | null) {
  const form = new FormData();
  form.append("listing[title]", input.title.trim());
  form.append("listing[category_id]", String(input.categoryId));
  const re = input.realEstate;
  // Real estate has no condition; its own fields are refused anywhere else.
  if (!re) form.append("listing[condition]", input.condition);
  form.append("listing[price_type]", input.priceType);
  form.append("listing[price]", input.priceType === "free" || input.price == null ? "" : String(input.price));
  form.append("listing[description]", input.description.trim());
  form.append("listing[location_note]", input.locationNote.trim());
  if (re) {
    form.append("listing[deal_type]", re.dealType);
    form.append("listing[rent_period]", re.rentPeriod ?? "");
    form.append("listing[advertiser_type]", re.advertiserType);
    form.append("listing[price_unit]", re.priceUnit);
    form.append("listing[location_area]", re.locationArea.trim());
    // Merged over the stored values on edit: an empty one removes it.
    for (const [key, value] of Object.entries(re.attributes)) {
      const name = `listing[attributes][${key}]`;
      if (Array.isArray(value) && value.length) value.forEach((v) => form.append(`${name}[]`, v));
      else if (Array.isArray(value) || value == null) form.append(name, "");
      else form.append(name, typeof value === "string" ? value.trim() : String(value));
    }
  }
  photos?.forEach((photo, i) => {
    if (typeof photo === "number") form.append("images[]", String(photo));
    else form.append("images[]", photo, imageFileName(photo, `photo-${i}`));
  });
  return form;
}

// The marketplace (docs/marketplace-api.md). Browsing works for guests; the seller's contact only
// comes to signed-in users. Hearts are in ./engagement.ts.
export const market = {
  /** Every category, in the server's `position` order. */
  listingCategories: () => {
    categories ??= api<Page<ListingCategory>>("listing_categories", { query: { per_page: 100 } })
      .then((r) => [...r.data].sort((a, b) => a.position - b.position))
      .catch((e) => {
        categories = null;
        throw e;
      });
    return categories;
  },
  /**
   * Active listings: best match first when `q` is typed, else newest first. A saved alert's words come in
   * `extra.q` and stay newest first. A blank search sends no `q`.
   */
  listings: ({
    q,
    categoryId,
    condition,
    priceType,
    minPrice,
    maxPrice,
    sort,
    dealType,
    extra,
    page = 1,
    perPage = 20,
  }: ListingFilters = {}) =>
    api<Page<Listing>>("listings", {
      query: {
        ...extra,
        q: q?.trim() || extra?.q || undefined,
        category_id: categoryId ?? extra?.category_id,
        condition: condition ?? extra?.condition,
        price_type: priceType ?? extra?.price_type,
        min_price: minPrice ?? extra?.min_price,
        max_price: maxPrice ?? extra?.max_price,
        sort: sort ?? extra?.sort ?? (q?.trim() ? "relevance" : "newest"),
        deal_type: dealType ?? extra?.deal_type,
        page,
        per_page: perPage,
      },
    }),
  listing: (id: number | string) => api<Envelope<ListingDetails>>(`listings/${id}`),
  /** The listing form of a category: its fields, deals and price units (empty outside real estate). */
  categoryForm: (id: number) => api<Envelope<CategoryForm>>(`listing_categories/${id}/attributes`),
  /** 201 without a body; 409 already_reported, 403 on your own listing. */
  reportListing: (id: number, reason: ReportReason, note?: string | null) =>
    api<null>(`listings/${id}/report`, { method: "POST", body: { reason, note: note?.trim() || undefined } }),
  /** The user's own listings in every status, newest first; `statuses` narrows them (none = all). */
  myListings: ({ statuses = [], page = 1 }: { statuses?: ListingStatus[]; page?: number } = {}) =>
    api<Page<MyListing>>("me/listings", {
      query: { status: statuses.join(",") || undefined, page, per_page: 20 },
    }),
  /** A new listing with 1–5 new photos (10 for real estate); it waits for review (201, status pending). */
  createListing: (input: ListingInput, photos: Blob[], onProgress?: (fraction: number) => void) =>
    upload<Envelope<MyListing>>("listings", { form: listingFormData(input, photos), onProgress }),
  /** The owner's edit. `photos` is the full new list in order, or null to leave the photos alone. */
  updateListing: (
    id: number,
    input: ListingInput,
    photos: ListingPhotoPart[] | null,
    onProgress?: (fraction: number) => void,
  ) =>
    upload<Envelope<MyListing>>(`me/listings/${id}`, {
      method: "PUT",
      form: listingFormData(input, photos),
      onProgress,
    }),
  /** An active listing closes as sold (final). 422 listing_not_active otherwise. */
  markListingSold: (id: number) => api<Envelope<MyListing>>(`me/listings/${id}/sold`, { method: "POST" }),
  /** An active rent listing closes as rented (اتأجر). 422 listing_not_for_rent for a sale. */
  markListingRented: (id: number) => api<Envelope<MyListing>>(`me/listings/${id}/rented`, { method: "POST" }),
  /** A rented listing back in the market (متاحة تاني), without review. 403 listing_limit_reached. */
  markListingAvailable: (id: number) => api<Envelope<MyListing>>(`me/listings/${id}/available`, { method: "POST" }),
  /** An expired listing back in the market for 30 days. 422 listing_not_expired, 403 listing_limit_reached. */
  renewListing: (id: number) => api<Envelope<MyListing>>(`me/listings/${id}/renew`, { method: "POST" }),
  /** The owner deletes their listing (MyListingsController#destroy). */
  deleteListing: (id: number) => api<null>(`me/listings/${id}`, { method: "DELETE" }),
};
