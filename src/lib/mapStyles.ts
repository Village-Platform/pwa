import { useSyncExternalStore } from "react";

// The looks a map can take, like Android's ui/components/MapStyles.kt: OpenStreetMap data drawn from
// OpenFreeMap styles (free, no key). Credit "© OpenStreetMap contributors" wherever a map shows.

export type MapStyle = "streets" | "light" | "dark";
export const MAP_STYLES: readonly MapStyle[] = ["streets", "light", "dark"];

const FILE: Record<MapStyle, string> = { streets: "liberty", light: "positron", dark: "dark" };

/**
 * The style document's URL. `base` is a folder of OpenFreeMap-compatible styles (VITE_MAP_STYLES_URL,
 * OpenFreeMap's public server by default), so a self-hosted copy can take over without a code change.
 */
export function mapStyleUrl(
  style: MapStyle,
  base: string = import.meta.env.VITE_MAP_STYLES_URL || "https://tiles.openfreemap.org/styles",
) {
  return `${base.replace(/\/+$/, "")}/${FILE[style]}`;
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
