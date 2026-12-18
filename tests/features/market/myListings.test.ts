import { describe, expect, it } from "vitest";
import { FILTER_STATUSES, filterShows, metaLine, relativeDays, statusNote } from "@/features/market/myListings";
import type { MyListing } from "@/api/types";

const NOW = new Date(2026, 11, 18, 12, 0);
const daysAgo = (n: number) => new Date(2026, 11, 18 - n, 9, 30).toISOString();

const listing = (over: Partial<MyListing> = {}): MyListing => ({
  id: 1,
  title: "x",
  description: null,
  price: 100,
  price_type: "fixed",
  condition: "used",
  location_note: null,
  status: "active",
  rejection_reason: null,
  category: { id: 1, name: "أخرى", icon: null },
  cover_thumb_url: null,
  images: [],
  approved_at: null,
  expires_at: null,
  days_left: null,
  sold_at: null,
  created_at: daysAgo(3),
  updated_at: null,
  ...over,
});

describe("my listings", () => {
  it("shows rejected listings under «منتهي»", () => {
    expect(FILTER_STATUSES.expired).toEqual(["expired", "rejected"]);
    expect(filterShows("expired", listing({ status: "rejected" }))).toBe(true);
    expect(filterShows("expired", listing({ status: "active" }))).toBe(false);
    expect(FILTER_STATUSES.all).toEqual([]);
    for (const status of ["pending", "active", "rejected", "sold", "expired"] as const)
      expect(filterShows("all", listing({ status }))).toBe(true);
  });

  it("drops a sold listing from the active chip", () => {
    expect(filterShows("active", listing({ status: "sold" }))).toBe(false);
    expect(filterShows("sold", listing({ status: "sold" }))).toBe(true);
  });

  it("says how many days ago in Egyptian Arabic", () => {
    expect(relativeDays(daysAgo(0), NOW)).toBe("النهارده");
    expect(relativeDays(daysAgo(1), NOW)).toBe("امبارح");
    expect(relativeDays(daysAgo(2), NOW)).toBe("من يومين");
    expect(relativeDays(daysAgo(5), NOW)).toBe("من ٥ أيام");
    expect(relativeDays(daysAgo(8), NOW)).toBe("من أسبوع");
    expect(relativeDays(daysAgo(15), NOW)).toBe("من أسبوعين");
    expect(relativeDays(daysAgo(22), NOW)).toBe("من ٣ أسابيع");
    expect(relativeDays(null, NOW)).toBe("");
  });

  it("writes the meta line for each status", () => {
    expect(metaLine(listing({ days_left: 5 }), NOW)).toBe("باقي ٥ يوم");
    expect(metaLine(listing({ days_left: 0 }), NOW)).toBe("آخر يوم");
    expect(metaLine(listing({ status: "pending", updated_at: daysAgo(1) }), NOW)).toBe("اتبعت امبارح");
    expect(metaLine(listing({ status: "expired", expires_at: daysAgo(2) }), NOW)).toBe("انتهى من يومين");
    expect(metaLine(listing({ status: "sold", sold_at: daysAgo(0) }), NOW)).toBe("اتباعت النهارده");
  });

  it("writes the rejection note without the reason's own full stop", () => {
    expect(statusNote(listing({ status: "rejected", rejection_reason: " صور مش واضحة. " }))).toBe(
      "سبب الرفض: صور مش واضحة. عدّل الإعلان وابعته تاني.",
    );
    expect(statusNote(listing({ status: "active" }))).toBeNull();
  });
});
