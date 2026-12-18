// MapLibre GL is about 250 kB gzipped, so it loads only when a map is about to show: nothing here is
// imported statically, and Home / Explore bundles do not grow.

export type MapLibre = typeof import("maplibre-gl");

let loading: Promise<MapLibre> | null = null;

/** WebGL is what MapLibre draws with; without it the map cards show their placeholder. */
function hasWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The library, its CSS and its worker, loaded once. Rejects without WebGL or when the chunk cannot be
 * fetched (offline before it was cached); a later call tries again.
 *
 * Arabic: MapLibre 6 shapes Arabic and orders right-to-left text itself, so the (deprecated)
 * mapbox-gl-rtl-text plugin is not loaded. Android's MapLibre Native does the same.
 */
export function loadMapLibre(): Promise<MapLibre> {
  loading ??= (async () => {
    if (!hasWebGL()) throw new Error("WebGL is not available");
    const [lib, worker] = await Promise.all([
      import("maplibre-gl"),
      // The worker is a standalone module; once bundled, MapLibre cannot find it next to itself.
      import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
      import("maplibre-gl/dist/maplibre-gl.css"),
    ]);
    lib.setWorkerUrl(worker.default);
    return lib;
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}
