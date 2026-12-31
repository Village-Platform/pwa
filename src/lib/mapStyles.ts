import { useSyncExternalStore } from "react";
import type { StyleSpecification } from "maplibre-gl";
import { S } from "./strings";
import { villageMapStyle } from "./villageMapStyle";

// The looks a map can take, like Android's ui/components/MapStyles.kt. Streets and dark are our own style
// (villageMapStyle.ts) over OpenFreeMap's tiles; light is OpenFreeMap's own (free, no key). Satellite is Esri World Imagery
// (public tile service, no key) under the streets style's Arabic place and road names. Credit
// `mapAttribution(style)` wherever a map shows.

export type MapStyle = "streets" | "light" | "dark" | "satellite";
export const MAP_STYLES: readonly MapStyle[] = ["streets", "light", "dark", "satellite"];

// Satellite takes its labels from the streets style (withSatelliteImagery).
const FILE: Record<MapStyle, string> = { streets: "liberty", light: "positron", dark: "dark", satellite: "liberty" };

/** The credits a map in this style must show (OpenStreetMap's ODbL, and Esri's for the imagery). */
export const mapAttribution = (style: MapStyle) =>
  style === "satellite" ? S.mapAttributionSatellite : style === "light" ? S.mapAttribution : S.mapAttributionVillage;

/** A folder of OpenFreeMap-compatible styles, so a self-hosted copy can take over without a code change. */
const stylesBase = (): string => import.meta.env.VITE_MAP_STYLES_URL || "https://tiles.openfreemap.org/styles";

/** The OpenFreeMap style document's URL. */
export function mapStyleUrl(style: MapStyle, base: string = stylesBase()) {
  return `${base.replace(/\/+$/, "")}/${FILE[style]}`;
}

/** What MapLibre loads for a style: our own document for streets and dark, else OpenFreeMap's URL. */
export function mapStyleSource(style: MapStyle, base: string = stylesBase()): string | StyleSpecification {
  if (style === "streets") return villageMapStyle("day", base);
  if (style === "dark") return villageMapStyle("night", base);
  return mapStyleUrl(style, base);
}

/** The saved choice if it is still a style; otherwise the default, which follows the app's theme. */
export function resolveMapStyle(saved: string | null | undefined, dark: boolean): MapStyle {
  return MAP_STYLES.find((s) => s === saved) ?? (dark ? "dark" : "streets");
}

const ARABIC_FIRST = ["coalesce", ["get", "name:ar"], ["get", "name"]];
/** OpenFreeMap's dark style draws names dark grey on black: light text with a dark halo instead. */
const BRIGHT_LABEL_PAINT = { "text-color": "#e8e8e8", "text-halo-color": "#111111", "text-halo-width": 1.2 };

type Layer = { type?: unknown; layout?: Record<string, unknown>; paint?: Record<string, unknown> };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * OpenFreeMap labels places "Latin + local script". Every symbol layer that shows a name gets the
 * Arabic name, or the local one when OSM has none. Other labels (road numbers) and other layers are
 * kept. `brightText` (the dark style) also makes those names light on a dark halo. Anything that is
 * not a style comes back unchanged. Pure: the input is not modified.
 */
export function withArabicLabels<T>(style: T, brightText = false): T {
  if (!isObject(style) || !Array.isArray(style.layers)) return style;
  const layers = style.layers.map((layer: unknown) => {
    if (!isObject(layer)) return layer;
    const l = layer as Layer;
    const textField = l.layout?.["text-field"];
    if (l.type !== "symbol" || textField == null || !JSON.stringify(textField).includes("name")) return layer;
    const relabelled = { ...layer, layout: { ...l.layout, "text-field": ARABIC_FIRST } };
    return brightText ? { ...relabelled, paint: { ...l.paint, ...BRIGHT_LABEL_PAINT } } : relabelled;
  });
  return { ...style, layers } as T;
}

/** Esri World Imagery: public tiles, no key; credited in mapAttribution("satellite"). */
export const SATELLITE_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

const SATELLITE_SOURCE = "satellite";
const satelliteSource = () => ({
  type: "raster",
  tiles: [SATELLITE_TILES],
  tileSize: 256,
  maxzoom: 19, // deeper zooms stretch the last level
  // For the interactive map's credits control (the label layers' source brings OpenStreetMap's).
  attribution: "© Esri, Maxar, Earthstar Geographics",
});
const satelliteLayer = () => ({ id: SATELLITE_SOURCE, type: "raster", source: SATELLITE_SOURCE });

/** Imagery alone, for when the labels style can't be fetched (offline with nothing cached). */
export const satelliteOnlyStyle = () => ({
  version: 8 as const,
  sources: { [SATELLITE_SOURCE]: satelliteSource() },
  layers: [satelliteLayer()],
});

/**
 * Hybrid satellite: the imagery as the bottom layer and, of `style` (an already relabelled OpenFreeMap
 * style), only its labels (symbol layers), so place and road names stay in Arabic. Fills and lines are
 * dropped: they would hide the imagery. Anything that is not a style comes back as the imagery alone.
 * Pure: the input is not modified.
 */
export function withSatelliteImagery<T>(style: T): T {
  if (!isObject(style) || !Array.isArray(style.layers)) return satelliteOnlyStyle() as T;
  const sources = isObject(style.sources) ? style.sources : {};
  const labels = style.layers.filter((l: unknown) => isObject(l) && l.type === "symbol");
  return {
    ...style,
    sources: { ...sources, [SATELLITE_SOURCE]: satelliteSource() },
    layers: [satelliteLayer(), ...labels],
  } as T;
}

/**
 * What every style the app loads goes through: Arabic names first; over the imagery, bright names on a
 * dark halo. Our own style (streets, dark) is already as it should be.
 */
export function transformMapStyle<T>(style: MapStyle, next: T): T {
  if (style === "streets" || style === "dark") return next;
  const relabelled = withArabicLabels(next, style === "satellite");
  return style === "satellite" ? withSatelliteImagery(relabelled) : relabelled;
}

// The user's pick, shared by every map in the app (Android SettingsStore.mapStyle).
const KEY = "aghour.mapStyle";
const listeners = new Set<() => void>();
let themeWatch: MutationObserver | null = null;

const isDarkTheme = () => document.documentElement.classList.contains("dark");
const notify = () => listeners.forEach((l) => l());
const onStorage = (e: StorageEvent) => e.key === KEY && notify();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    // The default follows the app's theme, so a theme switch can change the style.
    themeWatch = new MutationObserver(notify);
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      themeWatch?.disconnect();
      themeWatch = null;
      removeEventListener("storage", onStorage);
    }
  };
}

/** The style every map shows now. */
export const currentMapStyle = () => resolveMapStyle(localStorage.getItem(KEY), isDarkTheme());

/** Saves the pick for every map. */
export function setMapStyle(style: MapStyle) {
  localStorage.setItem(KEY, style);
  notify();
}

/** The current style and a way to change it; re-renders when either the pick or the theme changes. */
export function useMapStyle() {
  const style = useSyncExternalStore(subscribe, currentMapStyle);
  return [style, setMapStyle] as const;
}
