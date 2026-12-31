import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AGHOUR_DEFAULT } from "@/lib/coordinates";
import { mapStyleSource } from "@/lib/mapStyles";
import { BUILDINGS_FILE, villageMapStyle } from "@/lib/villageMapStyle";

describe("the village's own map style", () => {
  it("draws the buildings the app ships over the tiles of the styles' own server", () => {
    const style = villageMapStyle("day", "https://maps.test/styles/");
    expect(style.sources.openmaptiles).toMatchObject({ url: "https://maps.test/planet" });
    expect(style.glyphs).toBe("https://maps.test/fonts/{fontstack}/{range}.pbf");
    expect(style.sources["village-buildings"]).toMatchObject({ type: "geojson", data: `/${BUILDINGS_FILE}` });
    expect(existsSync(`public/${BUILDINGS_FILE}`)).toBe(true);
  });

  it("is the same map in other colours at night, and every layer has a source", () => {
    const day = villageMapStyle("day", "x");
    const night = villageMapStyle("night", "x");
    expect(night.layers.map((l) => l.id)).toEqual(day.layers.map((l) => l.id));
    expect(night.layers[0]).not.toEqual(day.layers[0]);
    for (const l of day.layers) if ("source" in l) expect(day.sources).toHaveProperty(l.source as string);
  });

  it("is used for streets and dark; the others stay OpenFreeMap's", () => {
    expect(mapStyleSource("streets", "https://maps.test/styles")).toMatchObject({ name: "aghour-day" });
    expect(mapStyleSource("dark", "https://maps.test/styles")).toMatchObject({ name: "aghour-night" });
    expect(mapStyleSource("light", "https://maps.test/styles")).toBe("https://maps.test/styles/positron");
    expect(mapStyleSource("satellite", "https://maps.test/styles")).toBe("https://maps.test/styles/liberty");
  });
});

// It was 9 km away once (aghour#424): every pin started from there.
it("opens new maps on the village: among its buildings", () => {
  const file = JSON.parse(readFileSync(`public/${BUILDINGS_FILE}`, "utf8"));
  const buildings: { geometry: { coordinates: number[][][][] } } = file.features.find(
    (f: { properties: { kind: string } }) => f.properties.kind === "building",
  );
  const near = buildings.geometry.coordinates.filter(([[[lng, lat]]]) => {
    return Math.hypot(lng - AGHOUR_DEFAULT.lng, lat - AGHOUR_DEFAULT.lat) * 111 < 1;
  });
  expect(near.length).toBeGreaterThan(100);
});
