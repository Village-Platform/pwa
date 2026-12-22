import { api } from "./client";
import { isPublished } from "./catalog";
import type { Article, Envelope, Firm, Listing, Page, PublicUserProfile } from "./types";

// Public profiles (Android CatalogRepository.userProfile / ownerFirms / authorArticles). Work for guests.
export const users = {
  /** 404 for a user with nothing public, a deleted one or a missing id (UserPolicy#show?). */
  user: (id: number | string) => api<Envelope<PublicUserProfile>>(`users/${id}`),
  /** The user's live firms. */
  ownerFirms: (userId: number | string, page = 1) =>
    api<Page<Firm>>("firms", { query: { "f[owner_id_eq]": userId, page, per_page: 20 } }),
  /** The user's visible listings. Ask only when `listings_count` says so: an older server lists everyone's. */
  ownerListings: (userId: number, page: number) =>
    api<Page<Listing>>("listings", { query: { owner_id: userId, page, per_page: 20 } }),
  /** The user's published articles (reviewers would get drafts too: dropped, as in the public feed). */
  authorArticles: (userId: number | string, page = 1) =>
    api<Page<Article>>("articles", { query: { "f[author_id_eq]": userId, page, per_page: 20 } }).then((res) => ({
      ...res,
      data: res.data.filter((a) => isPublished(a)),
    })),
};
