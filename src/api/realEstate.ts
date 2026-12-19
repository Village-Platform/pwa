import { api } from "./client";
import type { Envelope, Page, SavedSearch, WantedContact, WantedDeal, WantedInput, WantedRequest } from "./types";

/** The body of POST /wanted_requests: blank optional fields are left out, the text is trimmed. */
export function wantedBody(input: WantedInput) {
  const details = input.details.trim();
  const hasArea = input.areaMin != null || input.areaMax != null;
  return {
    wanted_request: {
      category_id: input.categoryId,
      deal_type: input.dealType,
      title: input.title.trim(),
      ...(details && { details }),
      ...(input.budgetMax != null && { budget_max: input.budgetMax }),
      ...(input.areaMin != null && { area_min: input.areaMin }),
      ...(input.areaMax != null && { area_max: input.areaMax }),
      ...(hasArea && { area_unit: input.areaUnit }),
      ...(Object.keys(input.attributes).length > 0 && { attributes: input.attributes }),
    },
  };
}

// طلبات الشراء والإيجار and نبهني (docs/real-estate-api.md). Browsing wanted requests works for guests; everything
// else needs a signed-in user.
export const realEstate = {
  /** Everyone's active requests, newest first. `categoryId`: a sub-type or the whole section. */
  wantedRequests: ({
    categoryId,
    dealType,
    page = 1,
  }: { categoryId?: number | null; dealType?: WantedDeal; page?: number } = {}) =>
    api<Page<WantedRequest>>("wanted_requests", {
      query: { category_id: categoryId, deal_type: dealType, page, per_page: 20 },
    }),
  wantedRequest: (id: number | string) => api<Envelope<WantedRequest>>(`wanted_requests/${id}`),
  /** A new request; it waits for review (201, pending). 403 wanted_limit_reached at 3 open. */
  createWanted: (input: WantedInput) =>
    api<Envelope<WantedRequest>>("wanted_requests", { method: "POST", body: wantedBody(input) }),
  /** «عندي اللي بيدوّر عليه»: the requester's phone and WhatsApp link. 403 on your own request. */
  wantedContact: (id: number) => api<Envelope<WantedContact>>(`wanted_requests/${id}/contact`),
  /** The user's own requests in every status, newest first. */
  myWanted: ({ page = 1 }: { page?: number } = {}) =>
    api<Page<WantedRequest>>("me/wanted_requests", { query: { page, per_page: 20 } }),
  /** Closed is final. 422 wanted_request_not_open unless pending or active. */
  closeWanted: (id: number) => api<Envelope<WantedRequest>>(`me/wanted_requests/${id}/close`, { method: "POST" }),

  /** The user's alerts, newest first (at most 10, so one page holds them all). */
  savedSearches: () => api<Page<SavedSearch>>("me/saved_searches", { query: { per_page: 50 } }),
  /** «نبهني»: the market's current filters under the server's default label. 403 saved_search_limit. */
  saveSearch: (categoryId: number, filters: Record<string, string | number>) =>
    api<Envelope<SavedSearch>>("me/saved_searches", {
      method: "POST",
      body: { saved_search: { category_id: categoryId, filters } },
    }),
  setSavedSearchEnabled: (id: number, enabled: boolean) =>
    api<Envelope<SavedSearch>>(`me/saved_searches/${id}`, {
      method: "PATCH",
      body: { saved_search: { is_enabled: enabled } },
    }),
  deleteSavedSearch: (id: number) => api<null>(`me/saved_searches/${id}`, { method: "DELETE" }),
  /** Call it when showing the alert's results: its new_matches_count starts again from 0. */
  openSavedSearch: (id: number) => api<Envelope<SavedSearch>>(`me/saved_searches/${id}/open`, { method: "POST" }),
};
