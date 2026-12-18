import { beforeEach, describe, expect, it, vi } from "vitest";
import { Api } from "@/api/endpoints";
import { __resetListingCategoriesForTest } from "@/api/market";
import { session } from "@/lib/session";
import { json, sent, testUser } from "../helpers";

beforeEach(() => {
  vi.restoreAllMocks();
  session.signIn({ token: "t", user: testUser() });
  __resetListingCategoriesForTest();
});

describe("market API", () => {
  it("drops a blank search and sends the filters and paging", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.listings({ q: "  ", categoryId: 2, page: 3 });
    const { url } = sent(spy);
    expect(url.pathname).toMatch(/\/listings$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      category_id: "2",
      sort: "newest",
      page: "3",
      per_page: "20",
    });
    await Api.listings({ q: " تلاجة " });
    expect(sent(spy).url.searchParams.get("q")).toBe("تلاجة");
  });

  it("asks for the categories once and sorts them by position", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, {
        data: [
          { id: 2, name: "أجهزة", icon: "appliances", position: 2 },
          { id: 1, name: "موبايلات", icon: "phones", position: 1 },
        ],
      }),
    );
    expect((await Api.listingCategories()).map((c) => c.id)).toEqual([1, 2]);
    await Api.listingCategories();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(sent(spy).url.searchParams.get("per_page")).toBe("100");
  });

  it("asks again after a failed categories call", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementationOnce(async () => json(500, { error: { message: "x" } }))
      .mockImplementation(async () => json(200, { data: [] }));
    await expect(Api.listingCategories()).rejects.toThrow();
    await expect(Api.listingCategories()).resolves.toEqual([]);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("reports with a reason and an optional note", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(201));
    await Api.reportListing(7, "fraud", "  ");
    const { url, init } = sent(spy);
    expect(url.pathname).toMatch(/\/listings\/7\/report$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ reason: "fraud" });
    await Api.reportListing(7, "other", " مكرر ");
    expect(JSON.parse(sent(spy).init.body as string)).toEqual({ reason: "other", note: "مكرر" });
  });

  it("saves, unsaves and lists saved listings", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.favoriteListing(7);
    expect(sent(spy).init.method).toBe("POST");
    expect(sent(spy).url.pathname).toMatch(/\/listings\/7\/favorite$/);
    await Api.unfavoriteListing(7);
    expect(sent(spy).init.method).toBe("DELETE");
    await Api.favoriteListings({ page: 2 });
    expect(sent(spy).url.pathname).toMatch(/\/me\/favorites$/);
    expect(sent(spy).url.searchParams.get("page")).toBe("2");
  });

  it("deletes the owner's listing", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(204));
    await Api.deleteListing(7);
    expect(sent(spy).url.pathname).toMatch(/\/me\/listings\/7$/);
    expect(sent(spy).init.method).toBe("DELETE");
  });
});
