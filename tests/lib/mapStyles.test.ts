import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  MAP_STYLES,
  SATELLITE_TILES,
  mapAttribution,
  mapStyleUrl,
  resolveMapStyle,
  satelliteOnlyStyle,
  setMapStyle,
  transformMapStyle,
  useMapStyle,
  withArabicLabels,
  withSatelliteImagery,
} from "@/lib/mapStyles";

// Port of Android MapStylesTest.kt.
const STYLE = {
  version: 8,
  name: "liberty",
  sources: { openmaptiles: { type: "vector" } },
  layers: [
    { id: "water", type: "fill", paint: { "fill-color": "#aad" } },
    {
      id: "label_city",
      type: "symbol",
      layout: {
        "text-field": [
          "case",
          ["has", "name:nonlatin"],
          ["concat", ["get", "name:latin"], "\n", ["get", "name:nonlatin"]],
          ["coalesce", ["get", "name_en"], ["get", "name"]],
        ],
        "text-size": 14,
      },
    },
    { id: "water_name", type: "symbol", layout: { "text-field": "{name:latin}\n{name:nonlatin}" } },
    { id: "highway-shield", type: "symbol", layout: { "text-field": "{ref}" } },
    { id: "poi", type: "symbol", layout: { "icon-image": "dot" } },
  ],
};
type Layer = { id: string; type?: string; layout?: Record<string, unknown>; paint?: Record<string, unknown> };
const layer = (style: { layers: unknown[] }, id: string) => (style.layers as Layer[]).find((l) => l.id === id)!;
const ARABIC_FIRST = ["coalesce", ["get", "name:ar"], ["get", "name"]];

describe("map styles", () => {
  it("has the three OpenStreetMap looks and satellite, none needing a key", () => {
    expect(MAP_STYLES).toEqual(["streets", "light", "dark", "satellite"]);
  });

  it("comes from OpenFreeMap by default", () => {
    expect(mapStyleUrl("streets")).toBe("https://tiles.openfreemap.org/styles/liberty");
    expect(mapStyleUrl("light")).toBe("https://tiles.openfreemap.org/styles/positron");
    expect(mapStyleUrl("dark")).toBe("https://tiles.openfreemap.org/styles/dark");
    // Satellite borrows the streets style's labels.
    expect(mapStyleUrl("satellite")).toBe("https://tiles.openfreemap.org/styles/liberty");
  });

  it("can use another styles server", () => {
    expect(mapStyleUrl("streets", "https://maps.example.org/styles")).toBe("https://maps.example.org/styles/liberty");
    expect(mapStyleUrl("dark", "https://maps.example.org/styles/")).toBe("https://maps.example.org/styles/dark");
  });

  it("falls back to the theme's default when the saved choice is not a style", () => {
    expect(resolveMapStyle("light", true)).toBe("light");
    expect(resolveMapStyle(null, true)).toBe("dark");
    expect(resolveMapStyle(null, false)).toBe("streets");
    expect(resolveMapStyle("satellite", false)).toBe("satellite");
    expect(resolveMapStyle("Satellite", false)).toBe("streets");
    expect(resolveMapStyle("Hybrid", true)).toBe("dark");
  });

  it("labels places and streets in Arabic first", () => {
    const out = withArabicLabels(STYLE);
    expect(layer(out, "label_city").layout!["text-field"]).toEqual(ARABIC_FIRST);
    expect(layer(out, "water_name").layout!["text-field"]).toEqual(ARABIC_FIRST);
  });

  it("leaves everything else alone, and does not change its input", () => {
    const before = structuredClone(STYLE);
    const out = withArabicLabels(STYLE);
    expect(layer(out, "highway-shield").layout!["text-field"]).toBe("{ref}");
    expect(layer(out, "water")).toEqual(layer(STYLE, "water"));
    expect(layer(out, "poi")).toEqual(layer(STYLE, "poi"));
    expect(layer(out, "label_city").layout!["text-size"]).toBe(14);
    expect(out.layers).toHaveLength(5);
    expect(STYLE).toEqual(before);
  });

  it("makes dark-style names bright enough to read", () => {
    const out = withArabicLabels(STYLE, true);
    const paint = layer(out, "label_city").paint!;
    expect(paint["text-color"]).toBe("#e8e8e8");
    expect(paint["text-halo-color"]).toBe("#111111");
    expect(paint["text-halo-width"]).toBe(1.2);
    expect(layer(withArabicLabels(STYLE), "label_city").paint).toBeUndefined();
    expect(layer(out, "highway-shield").paint).toBeUndefined();
  });

  it("returns what is not a style unchanged", () => {
    expect(withArabicLabels("not json")).toBe("not json");
    expect(withArabicLabels(null)).toBeNull();
    const noLayers = { version: 8 };
    expect(withArabicLabels(noLayers)).toBe(noLayers);
  });

  it("keeps only the labels, bright and in Arabic, over the satellite imagery", () => {
    const before = structuredClone(STYLE);
    const out = transformMapStyle("satellite", STYLE);
    const layers = out.layers as Layer[];
    expect(layers[0]).toEqual({ id: "satellite", type: "raster", source: "satellite" });
    // Fills and lines would hide the imagery; every label stays.
    expect(layers.map((l) => l.id)).toEqual(["satellite", "label_city", "water_name", "highway-shield", "poi"]);
    expect(out.sources).toMatchObject({
      openmaptiles: { type: "vector" },
      satellite: { type: "raster", tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: 19 },
    });
    expect(SATELLITE_TILES).toBe(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    );
    expect(layer(out, "label_city").layout!["text-field"]).toEqual(ARABIC_FIRST);
    expect(layer(out, "label_city").paint!["text-color"]).toBe("#e8e8e8");
    expect(STYLE).toEqual(before);
  });

  it("shows the imagery alone when there is no labels style", () => {
    expect(withSatelliteImagery("not json")).toEqual(satelliteOnlyStyle());
    expect(withSatelliteImagery({ version: 8 })).toEqual(satelliteOnlyStyle());
    expect(satelliteOnlyStyle().layers).toEqual([{ id: "satellite", type: "raster", source: "satellite" }]);
  });

  it("relabels the other styles without adding imagery", () => {
    expect(transformMapStyle("light", STYLE)).toEqual(withArabicLabels(STYLE));
    // Our own style is already in Arabic, in its own colours.
    for (const own of ["streets", "dark"] as const) expect(transformMapStyle(own, STYLE)).toBe(STYLE);
    expect(transformMapStyle("light", STYLE).layers).toHaveLength(5);
  });

  it("credits Esri as well under the imagery", () => {
    expect(mapAttribution("light")).toBe("© OpenStreetMap contributors");
    for (const own of ["streets", "dark"] as const)
      expect(mapAttribution(own)).toBe("© OpenStreetMap contributors · © Overture Maps Foundation");
    expect(mapAttribution("satellite")).toBe("© Esri, Maxar, Earthstar Geographics · © OpenStreetMap contributors");
  });

  it("keeps the pick for every map and follows the theme until there is one", async () => {
    const { result } = renderHook(() => useMapStyle());
    expect(result.current[0]).toBe("streets");
    act(() => document.documentElement.classList.add("dark"));
    await act(async () => {}); // the theme watcher is a MutationObserver
    expect(result.current[0]).toBe("dark");
    act(() => setMapStyle("light"));
    expect(result.current[0]).toBe("light");
    expect(localStorage.getItem("aghour.mapStyle")).toBe("light");
    document.documentElement.classList.remove("dark");
  });
});
