import { describe, expect, it } from "vitest";
import { directionsUrl, mapShareUrl, placeUrl } from "@/lib/mapLinks";

// Port of Android MapIntentSpecTest.kt (the web has no geo: URI).
describe("map links", () => {
  it("place opens Google Maps search on the point", () => {
    expect(placeUrl(30.3601, 31.2173)).toBe("https://www.google.com/maps/search/?api=1&query=30.3601,31.2173");
  });

  it("directions route to the destination", () => {
    expect(directionsUrl(30.3601, 31.2173)).toBe("https://www.google.com/maps/dir/?api=1&destination=30.3601,31.2173");
  });

  it("rounds to six decimals", () => {
    expect(placeUrl(30.1234567, 31.0000009)).toBe(
      "https://www.google.com/maps/search/?api=1&query=30.123457,31.000001",
    );
  });

  it("share link keeps the short Google Maps form", () => {
    expect(mapShareUrl(30.1, 31.2)).toBe("https://maps.google.com/?q=30.1,31.2");
  });
});
