import { describe, expect, it } from "vitest";
import { arabicNumber } from "@/lib/format";
import {
  formatMonthYear,
  listingCountLabel,
  listingNotificationTarget,
  listingPrice,
  listingPriceSpoken,
  listingTitle,
  whatsappMessageUrl,
} from "@/lib/market";
import { S } from "@/lib/strings";

describe("listing prices", () => {
  it("writes amounts in Arabic digits with the pound sign", () => {
    expect(arabicNumber(4500)).toBe("٤٬٥٠٠");
    expect(listingPrice(4500, "fixed")).toBe("٤٬٥٠٠ ج");
  });

  it("adds the negotiable note unless asked not to", () => {
    expect(listingPrice(4500, "negotiable")).toBe("٤٬٥٠٠ ج · قابل للتفاوض");
    expect(listingPrice(4500, "negotiable", { withNote: false })).toBe("٤٬٥٠٠ ج");
    expect(listingPrice(null, "negotiable")).toBe("قابل للتفاوض");
    expect(listingPrice(null, "negotiable", { withNote: false })).toBe("");
  });

  it("calls a free item a gift", () => {
    expect(listingPrice(null, "free")).toBe("ببلاش / هدية");
  });

  it("speaks the full word for pounds", () => {
    expect(listingPriceSpoken(4500, "fixed")).toBe("4500 جنيه");
    expect(listingPriceSpoken(4500, "negotiable")).toBe("4500 جنيه، قابل للتفاوض");
    expect(listingPriceSpoken(null, "negotiable")).toBe("قابل للتفاوض");
    expect(listingPriceSpoken(null, "free")).toBe("ببلاش");
  });
});

describe("listingCountLabel", () => {
  it.each([
    [0, "مفيش إعلانات تانية"],
    [1, "إعلان واحد"],
    [2, "إعلانين"],
    [3, "٣ إعلانات"],
    [10, "١٠ إعلانات"],
    [11, "١١ إعلان"],
    [103, "١٠٣ إعلانات"],
  ])("%i → %s", (n, label) => {
    expect(listingCountLabel(n)).toBe(label);
  });
});

describe("listingTitle", () => {
  it("keeps the listing's own title", () => {
    expect(listingTitle("غسالة توشيبا", "أجهزة")).toBe("غسالة توشيبا");
  });

  it("falls back, collapsing spaces and cutting at 60 characters", () => {
    expect(listingTitle("  ", "أجهزة")).toBe("أجهزة");
    expect(listingTitle("", "غسالة\n\n  ٨   كيلو")).toBe("غسالة ٨ كيلو");
    const long = "ا".repeat(70);
    expect(listingTitle("", long)).toBe(`${"ا".repeat(60)}…`);
    expect(listingTitle("", null)).toBe("");
  });
});

describe("formatMonthYear", () => {
  it("names the month in Arabic", () => {
    expect(formatMonthYear("2026-01-05")).toBe("يناير ٢٠٢٦");
    expect(formatMonthYear("2025-12-31T23:30:00Z")).toBe("ديسمبر ٢٠٢٥");
  });

  it("is empty when unreadable", () => {
    expect(formatMonthYear(null)).toBe("");
    expect(formatMonthYear("soon")).toBe("");
  });
});

describe("listing links", () => {
  it("adds the greeting to the seller's WhatsApp link", () => {
    expect(whatsappMessageUrl("https://wa.me/201012345678", "غسالة")).toBe(
      `https://wa.me/201012345678?text=${encodeURIComponent(S.listingWhatsappMessage("غسالة"))}`,
    );
  });

  it("opens an approved listing, else My listings", () => {
    expect(listingNotificationTarget("listing_approved", 7)).toBe("/market/7");
    expect(listingNotificationTarget("listing_approved", null)).toBe("/my-listings");
    expect(listingNotificationTarget("listing_rejected", 7)).toBe("/my-listings");
    expect(listingNotificationTarget(undefined, 7)).toBe("/my-listings");
  });
});
