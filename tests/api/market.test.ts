import { beforeEach, describe, expect, it, vi } from "vitest";
import { Api } from "@/api/endpoints";
import { __resetListingCategoriesForTest, listingFormData } from "@/api/market";
import { session } from "@/lib/session";
import { FakeXhr, json, sent, testUser } from "../helpers";
import type { ListingInput } from "@/api/types";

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

  it("puts the best match first for typed words, unless a sort is picked", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    const sort = () => sent(spy).url.searchParams.get("sort");
    await Api.listings({ q: "تلاجة" });
    expect(sort()).toBe("relevance");
    await Api.listings({ q: "تلاجة", sort: "price_asc" });
    expect(sort()).toBe("price_asc");
    // A saved alert's words come in `extra`: its results stay newest first.
    await Api.listings({ extra: { q: "شقة" } });
    expect(sort()).toBe("newest");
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

  it("lists the owner's listings by status", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.myListings({ statuses: ["expired", "rejected"], page: 2 });
    expect(sent(spy).url.pathname).toMatch(/\/me\/listings$/);
    expect(sent(spy).url.search).toContain("status=expired%2Crejected");
    expect(sent(spy).url.searchParams.get("page")).toBe("2");
    await Api.myListings();
    expect(sent(spy).url.searchParams.has("status")).toBe(false);
  });

  it("marks sold and renews", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: { id: 7 } }));
    await Api.markListingSold(7);
    expect(sent(spy).url.pathname).toMatch(/\/me\/listings\/7\/sold$/);
    expect(sent(spy).init.method).toBe("POST");
    await Api.renewListing(7);
    expect(sent(spy).url.pathname).toMatch(/\/me\/listings\/7\/renew$/);
  });

  it("creates with a POST and edits with a PUT, both as uploads", async () => {
    FakeXhr.install();
    FakeXhr.reply = (xhr) => xhr.respond(200, { data: { id: 7, status: "pending" } });
    await Api.createListing(input, [new Blob(["a"], { type: "image/jpeg" })]);
    expect(FakeXhr.last!.method).toBe("POST");
    expect(FakeXhr.last!.url).toMatch(/\/listings$/);
    await Api.updateListing(7, input, null);
    expect(FakeXhr.last!.method).toBe("PUT");
    expect(FakeXhr.last!.url).toMatch(/\/me\/listings\/7$/);
    expect(FakeXhr.last!.body!.has("images[]")).toBe(false);
  });
});

const input: ListingInput = {
  title: " غسالة ",
  categoryId: 2,
  condition: "used",
  priceType: "fixed",
  price: 4500,
  description: " شغالة ",
  locationNote: "",
};

describe("listingFormData", () => {
  it("sends every field trimmed, in Android's order, then the photos in order", () => {
    const webp = new Blob(["w"], { type: "image/webp" });
    const form = listingFormData(input, [12, webp]);
    expect([...form.keys()]).toEqual([
      "listing[title]",
      "listing[category_id]",
      "listing[condition]",
      "listing[price_type]",
      "listing[price]",
      "listing[description]",
      "listing[location_note]",
      "images[]",
      "images[]",
    ]);
    expect(form.get("listing[title]")).toBe("غسالة");
    expect(form.get("listing[category_id]")).toBe("2");
    expect(form.get("listing[price]")).toBe("4500");
    expect(form.get("listing[description]")).toBe("شغالة");
    expect(form.get("listing[location_note]")).toBe("");
    const [id, file] = form.getAll("images[]");
    expect(id).toBe("12");
    expect((file as File).name).toBe("photo-1.webp");
  });

  it("sends an empty price for a free item, and no photos part when they are left alone", () => {
    const form = listingFormData({ ...input, priceType: "free", price: 10 }, null);
    expect(form.get("listing[price]")).toBe("");
    expect(form.has("images[]")).toBe(false);
  });
});
