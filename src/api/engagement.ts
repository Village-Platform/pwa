import { api } from "./client";
import type { Envelope, FavoriteToggle, Firm, Page } from "./types";

// Engagement: favorites (firms; listings come with feat/marketplace-browse).
// TODO(feat/article-engagement): article reactions and comments go in this module too.
export const engagement = {
  favoriteFirm: (id: number) => api<Envelope<FavoriteToggle>>(`firms/${id}/favorite`, { method: "POST" }),
  unfavoriteFirm: (id: number) => api<Envelope<FavoriteToggle>>(`firms/${id}/favorite`, { method: "DELETE" }),
  /** The user's saved firms, newest saved first; each has is_favorite: true. Signed-in only. */
  favoriteFirms: ({ page = 1, perPage = 20 }: { page?: number; perPage?: number } = {}) =>
    api<Page<Firm>>("me/favorites/firms", { query: { page, per_page: perPage } }),
};
