import { api } from "./client";
import type { Envelope, ListingCategory, ListingDetails, Listing, ListingFilters, Page, ReportReason } from "./types";

// The categories change only with a release of the server: ask once per session (Android keeps
// them in memory too). A failed answer is not kept, so the next call asks again.
let categories: Promise<ListingCategory[]> | null = null;

/** Test helper: forget the cached categories. */
export function __resetListingCategoriesForTest() {
  categories = null;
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
  /** Active listings, newest first by default. A blank search sends no `q`. */
  listings: ({
    q,
    categoryId,
    condition,
    priceType,
    minPrice,
    maxPrice,
    sort = "newest",
    page = 1,
    perPage = 20,
  }: ListingFilters = {}) =>
    api<Page<Listing>>("listings", {
      query: {
        q: q?.trim() || undefined,
        category_id: categoryId,
        condition,
        price_type: priceType,
        min_price: minPrice,
        max_price: maxPrice,
        sort,
        page,
        per_page: perPage,
      },
    }),
  listing: (id: number | string) => api<Envelope<ListingDetails>>(`listings/${id}`),
  /** 201 without a body; 409 already_reported, 403 on your own listing. */
  reportListing: (id: number, reason: ReportReason, note?: string | null) =>
    api<null>(`listings/${id}/report`, { method: "POST", body: { reason, note: note?.trim() || undefined } }),
  // TODO(feat/marketplace-sell): createListing, updateListing, myListings, markListingSold, renewListing.
  /** The owner deletes their listing (MyListingsController#destroy). */
  deleteListing: (id: number) => api<null>(`me/listings/${id}`, { method: "DELETE" }),
};
