import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import type { MapLibre } from "../../lib/maplibre";
import type { LatLng } from "../../lib/coordinates";

/** Map pins are red on every theme, like the maps people know (Android MapPin). */
export const MAP_PIN_COLOR = "#D1242F";

/** One marker: where it is, its colour, and a name read by screen readers and shown on hover. */
export type MarkerSpec = LatLng & {
  color?: string;
  title?: string;
  element?: HTMLElement;
  anchor?: "center" | "bottom";
};

/**
 * A small imperative layer of markers by id on one map: `set` adds or moves one, `remove` drops it.
 * Live positions (a driver on the way) call `set` with the same id on every update. A component
 * gets one from MapView's `onReady`; it dies with the map.
 */
export class MarkerLayer {
  #lib: MapLibre;
  #map: MapLibreMap;
  #markers = new Map<string, Marker>();

  constructor(lib: MapLibre, map: MapLibreMap) {
    this.#lib = lib;
    this.#map = map;
  }

  /** Adds the marker, or moves it if it is already there (its colour and element are kept). */
  set(id: string, spec: MarkerSpec) {
    const at: [number, number] = [spec.lng, spec.lat];
    const existing = this.#markers.get(id);
    if (existing) {
      existing.setLngLat(at);
    } else {
      const marker = new this.#lib.Marker({
        color: spec.color ?? MAP_PIN_COLOR,
        element: spec.element,
        anchor: spec.anchor ?? (spec.element ? "center" : "bottom"),
      })
        .setLngLat(at)
        .addTo(this.#map);
      this.#markers.set(id, marker);
      if (spec.title) {
        const el = marker.getElement();
        el.setAttribute("aria-label", spec.title);
        el.setAttribute("title", spec.title);
      }
    }
  }

  has(id: string) {
    return this.#markers.has(id);
  }

  remove(id: string) {
    this.#markers.get(id)?.remove();
    this.#markers.delete(id);
  }

  clear() {
    this.#markers.forEach((m) => m.remove());
    this.#markers.clear();
  }

  /** Moves the camera so every marker shows (one marker: centred at `maxZoom`). */
  fitAll({ padding = 48, maxZoom = 16, duration = 600 } = {}) {
    const points = [...this.#markers.values()].map((m) => m.getLngLat());
    if (!points.length) return;
    if (points.length === 1) {
      this.#map.easeTo({ center: points[0], zoom: maxZoom, duration });
      return;
    }
    const bounds = new this.#lib.LngLatBounds(points[0], points[0]);
    points.forEach((p) => bounds.extend(p));
    this.#map.fitBounds(bounds, { padding, maxZoom, duration });
  }
}
