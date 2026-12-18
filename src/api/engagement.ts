import { api } from "./client";
import type { Envelope, FavoriteToggle, Firm, Listing, Page } from "./types";

// Engagement: favorites (firms and marketplace listings).
// TODO(feat/article-engagement): article reactions and comments go in this module too.
export const engagement = {
  favoriteFirm: (id: number) => api<Envelope<FavoriteToggle>>(`firms/${id}/favorite`, { method: "POST" }),
  unfavoriteFirm: (id: number) => api<Envelope<FavoriteToggle>>(`firms/${id}/favorite`, { method: "DELETE" }),
  /** The user's saved firms, newest saved first; each has is_favorite: true. Signed-in only. */
  favoriteFirms: ({ page = 1, perPage = 20 }: { page?: number; perPage?: number } = {}) =>
    api<Page<Firm>>("me/favorites/firms", { query: { page, per_page: perPage } }),
  favoriteListing: (id: number) => api<Envelope<FavoriteToggle>>(`listings/${id}/favorite`, { method: "POST" }),
  unfavoriteListing: (id: number) => api<Envelope<FavoriteToggle>>(`listings/${id}/favorite`, { method: "DELETE" }),
  /** The user's saved listings, newest saved first (still active ones only). Signed-in only. */
  favoriteListings: ({ page = 1, perPage = 20 }: { page?: number; perPage?: number } = {}) =>
    api<Page<Listing>>("me/favorites", { query: { page, per_page: perPage } }),
};
