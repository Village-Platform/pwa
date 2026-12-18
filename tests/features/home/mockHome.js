import { vi } from "vitest";
import { json } from "../../helpers";

/** A GET /home answer: every section empty unless `over` fills it. */
export const homeDto = (over = {}) => ({
  user: null,
  categories: [],
  latest_news: { featured: null, items: [] },
  new_in_market: [],
  featured_businesses: [],
  emergency_numbers: [],
  ...over,
});

/**
 * Answers Home's calls with a fetch spy: `home(url)` gives GET /home's response, `routes` answers
 * other paths by their last segment (e.g. { home_banners: () => json(...) }); the rest get an empty page.
 */
export function mockHomeFetch(home = () => json(200, { data: homeDto() }), routes = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    const last = url.pathname.split("/").pop();
    if (last === "home") return home(url);
    if (routes[last]) return routes[last](url);
    return json(200, { data: [], meta: { total_pages: 1, total: 0, unread_count: 0 } });
  });
}

/** The URLs a fetch spy was called with, as URL objects. */
export const calledUrls = (spy) => spy.mock.calls.map(([u]) => new URL(String(u)));
