import { api } from "./client";
import type { Article, Category, Envelope, Firm, HomeBanner, HomeDto, Page, SearchResults } from "./types";

/**
 * Published = approved and published_at in the past (rule R5). The server already sends only these to
 * guests and users, but reviewers get every article from GET /articles (drafts, pending, rejected,
 * scheduled), which must not show up in the public News and Home feeds.
 */
export const isPublished = (a: Pick<Article, "review_status" | "published_at">, now = Date.now()) =>
  // A reply without review_status (only reviewers need the filter) is taken as approved, so the
  // feed never empties because of a missing field.
  (a.review_status ?? "approved") === "approved" && !!a.published_at && new Date(a.published_at).getTime() <= now;

// Public reading: categories, firms, articles. Works for guests.
export const catalog = {
  categories: () => api<Page<Category>>("categories", { query: { per_page: 50 } }),
  /** `categoryIds` filters by several categories (ransack `f[category_id_in][]`, Explore's filter);
      `categoryId` is the older single-category param. Both make the server put advertised firms first. */
  firms: ({
    q,
    categoryId,
    categoryIds,
    page = 1,
    perPage = 20,
    sort,
  }: {
    q?: string;
    categoryId?: number | null;
    categoryIds?: readonly number[];
    page?: number;
    perPage?: number;
    /** "random": Home's featured row on a server without GET /home (Android featuredFirms()). */
    sort?: "random";
  } = {}) =>
    api<Page<Firm>>("firms", {
      query: {
        q,
        category_id: categoryId,
        "f[category_id_in][]": categoryIds?.length ? categoryIds : undefined,
        page,
        per_page: perPage,
        sort,
      },
    }),
  firm: (id: number | string) => api<Envelope<Firm>>(`firms/${id}`),
  /** Firms, listings and articles at once, a few of each (Home's search box). */
  search: (q: string) => api<Envelope<SearchResults>>("search", { query: { q: q.trim() } }),
  articles: ({
    q,
    kind,
    page = 1,
    perPage = 20,
  }: { q?: string; kind?: string | null; page?: number; perPage?: number } = {}) =>
    api<Page<Article>>("articles", { query: { q: q?.trim(), kind, page, per_page: perPage } }).then((res) => ({
      ...res,
      data: res.data.filter((a) => isPublished(a)),
    })),
  article: (id: number | string) => api<Envelope<Article>>(`articles/${id}`),
  /** Every Home section in one call (Android CatalogRepository.home()). Its `user` part is per caller. */
  home: () => api<Envelope<HomeDto>>("home"),
  /** Active banners in dashboard order. Separate from the rest of Home: a failure there hides only the banners. */
  homeBanners: () => api<Page<HomeBanner>>("home_banners", { query: { per_page: 10 } }),
};
