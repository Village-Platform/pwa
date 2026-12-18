import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import type { HomeDto } from "../../api/types";

// Home's data, as Android's CatalogRepository.home() + savedHome(): one call, GET /home, and the last
// answer kept on the device so the screen never starts empty (offline, or until the server answers).
//
// The copy lives in localStorage, not in the service worker's api-read cache: the answer's `user`
// part (name, picture, unread count) is per caller, and a URL-keyed cache would hand it to whoever
// uses the device next. The copy keeps only the shared sections; the header reads the session.
const KEY = "aghour.home";

const empty = (): HomeDto => ({
  user: null,
  categories: [],
  latest_news: { featured: null, items: [] },
  new_in_market: [],
  featured_businesses: [],
  emergency_numbers: [],
});

/** Fills sections an older or partial answer left out, so the screen can read every field. */
const complete = (dto: Partial<HomeDto>): HomeDto => {
  const base = empty();
  return {
    ...base,
    ...dto,
    latest_news: { ...base.latest_news, ...dto.latest_news, items: dto.latest_news?.items ?? [] },
  };
};

/** The last Home saved on this device, without its `user`; null when there is none. */
export function savedHome(): HomeDto | null {
  try {
    const dto = JSON.parse(localStorage.getItem(KEY) || "null") as Partial<HomeDto> | null;
    return dto && Array.isArray(dto.categories) ? complete({ ...dto, user: null }) : null;
  } catch {
    return null;
  }
}

function save(home: HomeDto) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...home, user: null }));
  } catch {
    // Storage full or blocked: Home still shows; it is just not kept for next time.
  }
}

/**
 * GET /home. A server without it (404) gets the screen built from the older per-section endpoints, as
 * Android does. A success is saved for savedHome().
 */
export async function loadHome(): Promise<HomeDto> {
  let home: HomeDto;
  try {
    home = complete((await Api.home()).data);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
    home = await homeFromSections();
  }
  save(home);
  return home;
}

/**
 * Android homeFromSections(): categories are required (their failure is the result); featured firms,
 * news and the market row are optional. Emergency numbers have no older endpoint, so they stay empty.
 */
async function homeFromSections(): Promise<HomeDto> {
  const optional = <T>(p: Promise<{ data: T[] }>) => p.then((r) => r.data).catch(() => [] as T[]);
  const [categories, firms, articles, listings] = await Promise.all([
    Api.categories().then((r) => r.data),
    optional(Api.firms({ perPage: 6, sort: "random" })),
    optional(Api.articles({ perPage: 4 })),
    optional(Api.listings({ perPage: 6 })),
  ]);
  return complete({
    categories,
    featured_businesses: firms,
    new_in_market: listings.map((l) => ({
      id: l.id,
      title: l.title,
      cover_thumb_url: l.cover_thumb_url ?? null,
      price: l.price ?? null,
      price_type: l.price_type,
      created_at: l.created_at ?? null,
    })),
    latest_news: {
      featured: articles[0] ?? null,
      items: articles.slice(1).map((a) => ({ id: a.id, title: a.title, kind: a.kind, published_at: a.published_at })),
    },
  });
}
