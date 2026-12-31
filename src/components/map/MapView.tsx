import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { loadMapLibre, type MapLibre } from "../../lib/maplibre";
import { mapStyleSource, satelliteOnlyStyle, transformMapStyle, useMapStyle, type MapStyle } from "../../lib/mapStyles";
import type { LatLng } from "../../lib/coordinates";
import { MarkerLayer } from "./markers";
import { S } from "../../lib/strings";

/** What a screen gets once its map exists: the map itself, the library, and a marker layer. */
export type MapContext = { map: MapLibreMap; lib: MapLibre; markers: MarkerLayer };

type Props = {
  /** Where the camera starts. The map is uncontrolled afterwards: move it through `onReady`'s map. */
  center: LatLng;
  zoom: number;
  /** false: a picture of the map (no gestures, no controls), as in MapPreview. */
  interactive?: boolean;
  onReady?: (ctx: MapContext) => void;
  /** Shown until the map has drawn its style, and for good when it cannot (no WebGL, offline). */
  fallback?: ReactNode;
  /** Must position the box (relative / absolute) and give it a size. */
  className: string;
  /** Drawn over the map (pins, buttons). */
  children?: ReactNode;
};

/** How long the first draw may take before the map is reported as unavailable. */
const LOAD_TIMEOUT_MS = 15_000;

/** Every style the app loads from OpenFreeMap is relabelled in Arabic (lib/mapStyles transformMapStyle). */
const relabel = (style: MapStyle) => (_prev: unknown, next: StyleSpecification) => transformMapStyle(style, next);

/**
 * One MapLibre map in the user's map style (lib/mapStyles), Arabic labels first. North stays up:
 * no rotation and no tilt. The map is removed on unmount (browsers allow only a few WebGL contexts).
 */
export default function MapView({ center, zoom, interactive = true, onReady, fallback, className, children }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const shownStyle = useRef<MapStyle | null>(null);
  // Whether the shown style's document arrived: an error before that means it could not be fetched.
  const styleArrived = useRef(false);
  const [style] = useMapStyle();
  const [loaded, setLoaded] = useState(false);
  // The map cannot draw here: no WebGL, the map code or its style failed, or nothing drew in time.
  const [failed, setFailed] = useState(false);
  // The first render's props build the map; later changes go through the map itself.
  const init = useRef({ center, zoom, interactive, style, onReady });

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let drawn = false;
    const { center, zoom, interactive, style, onReady } = init.current;
    const fail = () => !cancelled && !drawn && setFailed(true);
    // A blocked or very slow style/tile server leaves an empty frame: say so instead of staying blank.
    const giveUp = setTimeout(fail, LOAD_TIMEOUT_MS);
    loadMapLibre()
      .then((lib) => {
        if (cancelled || !container.current) return;
        map = new lib.Map({
          container: container.current,
          style: mapStyleSource(style),
          transformStyle: relabel(style),
          center: [center.lng, center.lat],
          zoom,
          interactive,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        if (interactive) {
          map.touchZoomRotate.disableRotation();
          map.keyboard.disableRotation();
          // The credits as an "i" at the bottom end (the start corners are for the screen's buttons).
          // MapLibre opens them on load and folds them on the first drag; start folded, like Android.
          map.addControl(new lib.AttributionControl({ compact: true }), "bottom-left");
          map.once("load", () => {
            const credits = container.current?.querySelector(".maplibregl-ctrl-attrib");
            credits?.classList.remove("maplibregl-compact-show");
            credits?.setAttribute("open", "");
          });
        }
        map.once("load", () => {
          drawn = true;
          clearTimeout(giveUp);
          if (!cancelled) {
            setLoaded(true);
            setFailed(false);
          }
        });
        map.on("style.load", () => (styleArrived.current = true));
        map.on("error", () => {
          // The satellite labels come from the streets style; without it, show the imagery alone.
          if (!styleArrived.current && shownStyle.current === "satellite") {
            styleArrived.current = true;
            map?.setStyle(satelliteOnlyStyle() as StyleSpecification, { diff: false });
            return;
          }
          // An error before the first draw (style or WebGL context) means nothing will show.
          fail();
        });
        mapRef.current = map;
        shownStyle.current = style;
        onReady?.({ map, lib, markers: new MarkerLayer(lib, map) });
      })
      .catch(() => {
        // No WebGL, or the map code could not load: the fallback stays, with a note.
        clearTimeout(giveUp);
        fail();
      });
    return () => {
      cancelled = true;
      clearTimeout(giveUp);
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  // A new pick (or a theme switch) restyles the map in place; the camera stays where it is.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || shownStyle.current === style) return;
    shownStyle.current = style;
    styleArrived.current = false;
    // Whole, not patched: a patch keeps no layers a screen drew itself, and never says "style.load".
    map.setStyle(mapStyleSource(style), { transformStyle: relabel(style), diff: false });
  }, [style]);

  return (
    <div className={`overflow-hidden ${className}`}>
      {/* Not absolute: MapLibre makes its container position: relative. */}
      <div ref={container} className="h-full w-full" dir="ltr" />
      {!loaded && fallback && <div className="absolute inset-0">{fallback}</div>}
      {!loaded && failed && (
        <p
          role="status"
          className="absolute inset-x-3 top-3 mx-auto w-fit max-w-full rounded-full bg-surface/95 px-3 py-1 text-center text-xs font-semibold text-muted shadow-sm"
        >
          {S.mapUnavailable}
        </p>
      )}
      {children}
    </div>
  );
}
