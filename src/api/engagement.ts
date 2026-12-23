import { api } from "./client";
import type {
  Comment,
  Envelope,
  FavoriteToggle,
  Firm,
  Listing,
  Page,
  ReactionEntry,
  ReactionKind,
  ReactionState,
} from "./types";

// Engagement: favorites (firms and marketplace listings), article reactions and comments. Reacting and
// writing need a signed-in user; anyone who can open an article reads its comments.
export const engagement = {
  favoriteFirm: (id: number) => api<Envelope<FavoriteToggle>>(`firms/${id}/favorite`, { method: "POST" }),
  unfavoriteFirm: (id: number) => api<Envelope<FavoriteToggle>>(`firms/${id}/favorite`, { method: "DELETE" }),
  /** The user's saved firms, newest saved first; each has is_favorite: true. Signed-in only. */
  favoriteFirms: ({ page = 1, perPage = 20 }: { page?: number; perPage?: number } = {}) =>
    api<Page<Firm>>("me/favorites/firms", { query: { page, per_page: perPage } }),

  /** Sets or changes the user's reaction; answers with the article's new counts. */
  react: (articleId: number, kind: ReactionKind) =>
    api<Envelope<ReactionState>>(`articles/${articleId}/reaction`, { method: "PUT", body: { kind } }),
  /** Removes the user's reaction (idempotent); answers with the article's new counts. */
  unreact: (articleId: number) => api<Envelope<ReactionState>>(`articles/${articleId}/reaction`, { method: "DELETE" }),
  /** Who reacted, newest first, 30 a page (fixed by the server); `kind` keeps one reaction. */
  reactions: (articleId: number, { kind, page = 1 }: { kind?: ReactionKind; page?: number } = {}) =>
    api<Page<ReactionEntry>>(`articles/${articleId}/reactions`, { query: { page, kind } }),
  /** Oldest first, 30 a page (fixed by the server). */
  comments: (articleId: number, page = 1) => api<Page<Comment>>(`articles/${articleId}/comments`, { query: { page } }),
  /** At most 1000 characters; the server trims it. */
  addComment: (articleId: number, body: string) =>
    api<Envelope<Comment>>(`articles/${articleId}/comments`, { method: "POST", body: { body } }),
  updateComment: (articleId: number, id: number, body: string) =>
    api<Envelope<Comment>>(`articles/${articleId}/comments/${id}`, { method: "PATCH", body: { body } }),
  /** 204, no body. */
  deleteComment: (articleId: number, id: number) =>
    api<null>(`articles/${articleId}/comments/${id}`, { method: "DELETE" }),
  favoriteListing: (id: number) => api<Envelope<FavoriteToggle>>(`listings/${id}/favorite`, { method: "POST" }),
  unfavoriteListing: (id: number) => api<Envelope<FavoriteToggle>>(`listings/${id}/favorite`, { method: "DELETE" }),
  /** The user's saved listings, newest saved first (still active ones only). Signed-in only. */
  favoriteListings: ({ page = 1, perPage = 20 }: { page?: number; perPage?: number } = {}) =>
    api<Page<Listing>>("me/favorites", { query: { page, per_page: perPage } }),
};
