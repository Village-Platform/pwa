import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { __clearDorfsysMemory, DorfsysError, dorfsysBaseUrl, menu, restaurant, restaurants } from "@/lib/food/dorfsys";
import { S } from "@/lib/strings";
import { json, sent } from "../../helpers";

const BASE = "https://api.dorfsys.test";
const setUrl = (url: string | null | undefined) =>
  __setAppConfigForTest({ features: { food_browsing: true }, dorfsys_api_url: url });

const raw = (slug: string, open: boolean) => ({
  slug,
  name: `مطعم ${slug}`,
  name_ar: null,
  logo_url: null,
  address: "أجهور",
  open_now: open,
  accepting_orders: true,
  delivery_fee_cents: 1000,
  service_fee_cents: 0,
});

let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv("DEV", false);
  __clearDorfsysMemory();
  setUrl(BASE);
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  // @ts-expect-error test stub
  delete globalThis.caches;
});

describe("base URL", () => {
  it("adds one trailing slash and accepts only http(s)", () => {
    setUrl(" https://api.dorfsys.test// ");
    expect(dorfsysBaseUrl()).toBe("https://api.dorfsys.test/");
    setUrl("ftp://x");
    expect(dorfsysBaseUrl()).toBeNull();
    setUrl("not a url");
    expect(dorfsysBaseUrl()).toBeNull();
    setUrl("  ");
    expect(dorfsysBaseUrl()).toBeNull();
  });

  it("fails with the not-configured message and sends nothing without a URL", async () => {
    setUrl(null);
    await expect(restaurants()).rejects.toThrow(S.foodNotConfigured);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps a path under the base", async () => {
    setUrl("https://api.dorfsys.test/v2");
    fetchSpy.mockResolvedValue(json(200, { restaurants: [] }));
    await restaurants();
    expect(sent(fetchSpy).url.toString()).toBe("https://api.dorfsys.test/v2/aghour/restaurants");
  });
});

describe("reads", () => {
  it("sends only CORS-safe headers: no X-* and no Cache-Control", async () => {
    fetchSpy.mockResolvedValue(json(200, { restaurants: [] }));
    await restaurants();
    const { url, init } = sent(fetchSpy);
    expect(url.toString()).toBe(`${BASE}/aghour/restaurants`);
    expect(init.headers).toEqual({ Accept: "application/json", "Accept-Language": "ar" });
    expect(init.cache).toBe("default");
  });

  it("asks past the caches when fresh, and always in dev builds", async () => {
    fetchSpy.mockImplementation(async () => json(200, { restaurants: [] }));
    await restaurants(true);
    expect(sent(fetchSpy).init.cache).toBe("no-cache");
    vi.stubEnv("DEV", true);
    await restaurants();
    expect(sent(fetchSpy).init.cache).toBe("no-cache");
  });

  it("keeps an answer for 60 seconds unless fresh", async () => {
    fetchSpy.mockImplementation(async () => json(200, { restaurants: [raw("a", true)] }));
    await restaurants();
    await restaurants();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await restaurants(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61_000);
    await restaurants();
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("puts restaurants taking orders first, keeping DorfSys's order otherwise", async () => {
    fetchSpy.mockResolvedValue(
      json(200, { restaurants: [raw("a", false), raw("b", true), raw("c", false), raw("d", true)] }),
    );
    const { data, offline } = await restaurants();
    expect(data.map((r) => r.slug)).toEqual(["b", "d", "a", "c"]);
    expect(offline).toBe(false);
  });

  it("picks one restaurant out of the list", async () => {
    fetchSpy.mockResolvedValue(json(200, { restaurants: [raw("a", false), raw("b", true)] }));
    const { data } = await restaurant("b");
    expect(sent(fetchSpy).url.pathname).toBe("/aghour/restaurants");
    expect(data.slug).toBe("b");
  });

  it("answers not_found for a restaurant no longer listed", async () => {
    fetchSpy.mockResolvedValue(json(200, { restaurants: [raw("a", true)] }));
    await expect(restaurant("gone")).rejects.toMatchObject({ message: S.foodRestaurantGone, code: "not_found" });
  });

  it("fills the defaults of a sparse menu", async () => {
    fetchSpy.mockResolvedValue(
      json(200, { categories: [{ id: 1, name: "بيتزا", items: [{ id: 5, name: "مارجريتا", price_cents: 5500 }] }] }),
    );
    const { data } = await menu("pizza");
    expect(sent(fetchSpy).url.pathname).toBe("/aghour/restaurants/pizza/menu");
    expect(data.categories[0].items[0]).toEqual({
      id: 5,
      name: "مارجريتا",
      description: "",
      price_cents: 5500,
      photo_url: null,
      variants: [],
      option_groups: [],
    });
  });

  it("turns the error envelope into a DorfsysError", async () => {
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "rate_limited", message: "استنى شوية", details: { a: "b" } } }), {
        status: 429,
        headers: { "Retry-After": "120" },
      }),
    );
    const error = await restaurant("x").catch((e) => e);
    expect(error).toBeInstanceOf(DorfsysError);
    expect(error).toMatchObject({ message: "استنى شوية", status: 429, code: "rate_limited", retryAfter: 120 });
    expect(error.details).toEqual({ a: "b" });
  });

  it("uses the generic message for an error without the envelope", async () => {
    fetchSpy.mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(restaurants()).rejects.toMatchObject({ message: S.genericError, status: 502, retryAfter: null });
  });

  it("fails with status 0 on a network error with nothing saved", async () => {
    fetchSpy.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(restaurants()).rejects.toMatchObject({ message: S.networkError, status: 0 });
  });
});

describe("offline copy", () => {
  function stubCaches() {
    const store = new Map<string, Response>();
    const cache = {
      put: vi.fn(async (url: string, res: Response) => void store.set(url, res)),
      match: vi.fn(async (url: string) => store.get(url)?.clone()),
      delete: vi.fn(async (url: string) => store.delete(url)),
    };
    Object.defineProperty(globalThis, "caches", {
      value: { open: vi.fn(async () => cache) },
      configurable: true,
    });
    return { store, cache };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("shows the saved copy, marked offline, when the network fails", async () => {
    const { cache } = stubCaches();
    fetchSpy.mockResolvedValueOnce(json(200, { restaurants: [raw("a", true)] }));
    await restaurants(true);
    await settle();
    expect(cache.put).toHaveBeenCalled();
    fetchSpy.mockRejectedValueOnce(new TypeError("offline"));
    const loaded = await restaurants(true);
    expect(loaded.offline).toBe(true);
    expect(loaded.data.map((r) => r.slug)).toEqual(["a"]);
  });

  it("never saves where a restaurant's transfers go (pwa#65)", async () => {
    const { store } = stubCaches();
    const payment_methods = [{ method: "instapay", transfer_to: "abuali@instapay" }];
    fetchSpy.mockResolvedValueOnce(json(200, { restaurants: [{ ...raw("a", true), payment_methods }] }));
    const live = await restaurants(true);
    expect(live.data[0].payment_methods).toEqual(payment_methods);
    await settle();
    expect(await [...store.values()][0].clone().text()).not.toContain("abuali");
  });

  it("never hides a server error behind the saved copy", async () => {
    const { cache } = stubCaches();
    fetchSpy.mockResolvedValueOnce(json(200, { restaurants: [raw("a", true)] }));
    await restaurants(true);
    await settle();
    fetchSpy.mockResolvedValueOnce(json(500, { error: { message: "عطل", code: "server" } }));
    await expect(restaurants(true)).rejects.toMatchObject({ status: 500, message: "عطل" });
    expect(cache.match).not.toHaveBeenCalled();
  });

  it("drops a copy older than 7 days", async () => {
    const { store } = stubCaches();
    store.set(
      `${BASE}/aghour/restaurants`,
      new Response(JSON.stringify({ restaurants: [] }), {
        headers: { "x-saved-at": String(Date.now() - 8 * 24 * 3600 * 1000) },
      }),
    );
    fetchSpy.mockRejectedValue(new TypeError("offline"));
    await expect(restaurants()).rejects.toMatchObject({ status: 0 });
    expect(store.size).toBe(0);
  });
});
