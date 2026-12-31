import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { asset } from "./asset";

/*
 * The app's own map style (Android ui/components/VillageMapStyle.kt, aghour#425): OpenStreetMap streets
 * from an OpenFreeMap-compatible server over the village's buildings, which ship with the app
 * (public/map/aghour-buildings.geojson: the file Android's scripts/map-buildings.py writes; copy it here
 * when it changes). OpenStreetMap has no buildings for the village. Overture's miss many houses in the old
 * centre, so the file also has the built-up area around them.
 *
 * The colours are fixed per map style rather than read from the theme: the user can pick the day map in a
 * dark app. Fields are green, as they are around أجهور الكبرى.
 */
const PALETTES = {
  day: {
    ground: "#E8EFE2",
    farmland: "#E1EDDC",
    builtUp: "#F0EEE8",
    building: "#DBD8CF",
    buildingEdge: "#C5C1B5",
    street: "#FFFFFF",
    streetEdge: "#C3C9BD",
    mainStreet: "#FFFFFF",
    water: "#A9D3E6",
    label: "#46525A",
    placeLabel: "#161B18",
    labelHalo: "#FFFFFF",
  },
  night: {
    ground: "#111A16",
    farmland: "#15211B",
    builtUp: "#171E20",
    building: "#252C30",
    buildingEdge: "#353E43",
    street: "#36424A",
    streetEdge: "#0C1114",
    mainStreet: "#4A5963",
    water: "#17323F",
    label: "#C6D0D6",
    placeLabel: "#E6EDF3",
    labelHalo: "#111A16",
  },
} as const;

export type VillagePalette = keyof typeof PALETTES;

export const BUILDINGS_FILE = "map/aghour-buildings.geojson";

const classIn = (...names: string[]) => ["in", ["get", "class"], ["literal", names]];
const MAIN_STREETS = classIn("motorway", "trunk", "primary", "secondary", "tertiary");
const SIDE_STREETS = classIn("minor", "service", "track");
const PATHS = ["==", ["get", "class"], "path"];
const ARABIC_NAME = ["coalesce", ["get", "name:ar"], ["get", "name"]];

/** A line width that grows with the zoom, given at zooms 13, 16 and 19. */
const width = (at13: number, at16: number, at19: number) => [
  "interpolate",
  ["exponential", 1.6],
  ["zoom"],
  13,
  at13,
  16,
  at16,
  19,
  at19,
];

const line = (id: string, layer: string, color: string, lineWidth: unknown, filter?: unknown, dash?: number[]) => ({
  id,
  type: "line",
  source: "openmaptiles",
  "source-layer": layer,
  ...(filter ? { filter } : null),
  layout: { "line-cap": "round", "line-join": "round" },
  paint: { "line-color": color, "line-width": lineWidth, ...(dash ? { "line-dasharray": dash } : null) },
});

const fill = (
  id: string,
  source: string,
  color: string,
  { layer, edge, filter }: { layer?: string; edge?: string; filter?: unknown } = {},
) => ({
  id,
  type: "fill",
  source,
  ...(layer ? { "source-layer": layer } : null),
  ...(filter ? { filter } : null),
  paint: { "fill-color": color, ...(edge ? { "fill-outline-color": edge } : null) },
});

const names = (id: string, filter: unknown, size: number, minzoom: number, color: string, halo: string) => ({
  id,
  type: "symbol",
  source: "openmaptiles",
  "source-layer": "transportation_name",
  minzoom,
  filter,
  layout: {
    "symbol-placement": "line",
    "symbol-spacing": 260,
    "text-field": ARABIC_NAME,
    "text-font": ["Noto Sans Regular"],
    "text-size": size,
  },
  paint: { "text-color": color, "text-halo-color": halo, "text-halo-width": 1.8 },
});

/** `stylesUrl` is the server's styles folder, as in mapStyles.ts. Bottom to top: ground, built-up area, buildings, water, streets, names. */
export function villageMapStyle(palette: VillagePalette, stylesUrl: string): StyleSpecification {
  const p = PALETTES[palette];
  const server = stylesUrl.replace(/\/+$/, "").replace(/\/styles$/, "");
  const kind = (k: string) => ["==", ["get", "kind"], k];
  return {
    version: 8,
    name: `aghour-${palette}`,
    glyphs: `${server}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      openmaptiles: { type: "vector", url: `${server}/planet` },
      "village-buildings": {
        type: "geojson",
        data: asset(BUILDINGS_FILE),
        attribution: "© Overture Maps Foundation",
      },
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": p.ground } },
      fill("farmland", "openmaptiles", p.farmland, { layer: "landcover" }),
      fill("built-up", "village-buildings", p.builtUp, { filter: kind("built-up") }),
      fill("osm-buildings", "openmaptiles", p.building, { layer: "building", edge: p.buildingEdge }),
      fill("village-buildings", "village-buildings", p.building, { edge: p.buildingEdge, filter: kind("building") }),
      fill("water", "openmaptiles", p.water, { layer: "water" }),
      line("canals", "waterway", p.water, width(2, 5, 12)),
      line("side-street-edges", "transportation", p.streetEdge, width(2, 8.5, 30), SIDE_STREETS),
      line("main-street-edges", "transportation", p.streetEdge, width(5, 15, 44), MAIN_STREETS),
      line("paths", "transportation", p.street, width(0.6, 2, 6), PATHS, [2, 1.5]),
      line("side-streets", "transportation", p.street, width(1.2, 6.5, 26), SIDE_STREETS),
      line("main-streets", "transportation", p.mainStreet, width(3.5, 12.5, 40), MAIN_STREETS),
      names("side-street-names", SIDE_STREETS, 12, 14.6, p.label, p.labelHalo),
      names("main-street-names", MAIN_STREETS, 13, 13, p.label, p.labelHalo),
      {
        id: "places",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "place",
        layout: { "text-field": ARABIC_NAME, "text-font": ["Noto Sans Bold"], "text-size": 15 },
        paint: { "text-color": p.placeLabel, "text-halo-color": p.labelHalo, "text-halo-width": 2 },
      },
    ] as LayerSpecification[],
  };
}
