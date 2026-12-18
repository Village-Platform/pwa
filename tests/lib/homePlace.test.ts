import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetHomePlaceForTest,
  currentPlaceName,
  placeName,
  reverseGeocode,
  reverseUrl,
  roundCoord,
} from "@/lib/homePlace";
import { json } from "../helpers";

const geoAt = (latitude: number, longitude: number) =>
  ({
    getCurrentPosition: (ok: PositionCallback) =>
      ok({ coords: { latitude, longitude, accuracy: 1000 }, timestamp: Date.now() } as GeolocationPosition),
  }) as unknown as Geolocation;

const denied = {
  getCurrentPosition: (_: PositionCallback, fail: PositionErrorCallback) =>
    fail({ code: 1 } as GeolocationPositionError),
} as unknown as Geolocation;

beforeEach(() => {
  __resetHomePlaceForTest();
  sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("placeName", () => {
  it("picks the village, town or city first", () => {
    expect(placeName({ village: "أجهور الكبرى", county: "طوخ", state: "القليوبية" })).toBe("أجهور الكبرى");
    expect(placeName({ town: "طوخ", state: "القليوبية" })).toBe("طوخ");
    expect(placeName({ city: " بنها ", state: "القليوبية" })).toBe("بنها");
  });

  it("falls back to the district, then the governorate", () => {
    expect(placeName({ county: "مركز طوخ", state: "القليوبية" })).toBe("مركز طوخ");
    expect(placeName({ state_district: "طوخ", state: "القليوبية" })).toBe("طوخ");
    expect(placeName({ village: "  ", state: "القليوبية" })).toBe("القليوبية");
  });

  it("is null when nothing is named", () => {
    expect(placeName({})).toBeNull();
    expect(placeName(null)).toBeNull();
    expect(placeName(undefined)).toBeNull();
  });
});

describe("reverse geocoding", () => {
  it("asks Nominatim in Arabic with the coordinates rounded to about 100 m", () => {
    const url = new URL(reverseUrl(30.4512345, 31.2109876));
    expect(url.origin + url.pathname).toBe("https://nominatim.openstreetmap.org/reverse");
    expect(url.searchParams.get("accept-language")).toBe("ar");
    expect(url.searchParams.get("format")).toBe("jsonv2");
    expect(url.searchParams.get("lat")).toBe("30.451");
    expect(url.searchParams.get("lon")).toBe("31.211");
    expect(roundCoord(-0.0004)).toBe(-0);
  });

  it("names the place, or null on a failure", async () => {
    const ok = vi.fn().mockResolvedValue(json(200, { address: { village: "أجهور الكبرى" } }));
    expect(await reverseGeocode(30.45, 31.21, ok)).toBe("أجهور الكبرى");
    expect(ok.mock.calls[0][1]).toMatchObject({ credentials: "omit" });
    expect(await reverseGeocode(30.45, 31.21, vi.fn().mockResolvedValue(json(500)))).toBeNull();
    expect(await reverseGeocode(30.45, 31.21, vi.fn().mockRejectedValue(new TypeError("offline")))).toBeNull();
  });
});

describe("currentPlaceName", () => {
  it("looks a spot up once, then reads the cache", async () => {
    const fetcher = vi.fn().mockResolvedValue(json(200, { address: { town: "طوخ" } }));
    expect(await currentPlaceName(geoAt(30.35, 31.2), fetcher)).toBe("طوخ");
    expect(await currentPlaceName(geoAt(30.3501, 31.2001), fetcher)).toBe("طوخ");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("aghour.homePlace")).toContain("طوخ");
  });

  it("is null without a position, and sends nothing", async () => {
    const fetcher = vi.fn();
    expect(await currentPlaceName(denied, fetcher)).toBeNull();
    expect(await currentPlaceName(undefined, fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
