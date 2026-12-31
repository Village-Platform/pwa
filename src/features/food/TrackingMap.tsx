import { useCallback, useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import type { FoodPlace, FoodPosition } from "../../api/types";
import Icon from "../../components/Icon.jsx";
import MapView, { type MapContext } from "../../components/map/MapView";
import StylePicker from "../../components/map/StylePicker";
import { asset } from "../../lib/asset";
import { ScooterMotion } from "../../lib/food/scooterMotion";
import { useMapStyle } from "../../lib/mapStyles";
import { S } from "../../lib/strings";

const ROUTE = "order-route";
const ROUTE_EDGE = "order-route-edge";
/** Closer than this shows roofs, not where they are. */
const CLOSEST_ZOOM = 17;
const ONE_POINT_ZOOM = 16;

interface Props {
  driver: FoodPosition | null;
  /** The position is old: the scooter turns grey. */
  stale: boolean;
  /** The way ahead along the streets; empty when DorfSys knows none, and then no line is drawn. */
  route: FoodPlace[];
  /** Until the order leaves it. */
  restaurant: FoodPlace | null;
  house: FoodPlace | null;
  /** What the screen draws over the map's edges, in px. */
  topInset: number;
  bottomInset: number;
}

const lineOf = (route: readonly FoodPlace[]) => ({
  type: "FeatureCollection" as const,
  features:
    route.length < 2
      ? []
      : [
          {
            type: "Feature" as const,
            properties: {},
            geometry: { type: "LineString" as const, coordinates: route.map((p) => [p.lng, p.lat]) },
          },
        ],
});

/** `bright`: over a dark map, where the day's green would sink into the ground. */
function addRoute(map: MapLibreMap, bright: boolean, route: readonly FoodPlace[]) {
  if (map.getSource(ROUTE)) return;
  map.addSource(ROUTE, { type: "geojson", data: lineOf(route) });
  for (const [id, color, width] of [
    [ROUTE_EDGE, bright ? "#0B1F12" : "#FFFFFF", 10],
    [ROUTE, bright ? "#3FB950" : "#0E6648", 6],
  ] as const) {
    map.addLayer({
      id,
      type: "line",
      source: ROUTE,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": color, "line-width": width },
    });
  }
}

/** A picture standing on its point. MapLibre moves the outer element, so the picture inside is free to turn. */
function picture(file: string, size: number) {
  const box = document.createElement("div");
  const img = document.createElement("img");
  img.src = asset(`map/${file}`);
  img.alt = "";
  img.width = img.height = size;
  img.draggable = false;
  box.style.pointerEvents = "none";
  box.append(img);
  return { box, img };
}

const keyOf = (p: FoodPlace | null) => (p ? `${p.lat},${p.lng}` : "");

/**
 * The order on a live map (Android TrackingMap, aghour#426): the customer's house, the restaurant until the
 * order leaves it, then the driver's scooter and the route ahead of it. The camera keeps them in view until
 * the user moves the map; the button brings it back. The scooter rides from one position to the next along
 * the streets, grey once its position is old.
 */
export default function TrackingMap({ driver, stale, route, restaurant, house, topInset, bottomInset }: Props) {
  const [ctx, setCtx] = useState<MapContext | null>(null);
  const [following, setFollowing] = useState(true);
  const [style] = useMapStyle();
  const bright = useRef(false);
  // The imagery is as dark as the night map.
  bright.current = style === "dark" || style === "satellite";
  const scooter = useRef<{ box: HTMLElement; img: HTMLElement } | null>(null);
  const motion = useRef<ScooterMotion | null>(null);
  const framed = useRef(false);

  const onReady = useCallback((ready: MapContext) => {
    const { map, markers } = ready;
    motion.current = new ScooterMotion({
      place(at) {
        if (!at) return markers.remove("driver");
        if (!markers.has("driver")) {
          scooter.current ??= picture("scooter.svg", 64);
          // Over the house when it arrives.
          scooter.current.box.style.zIndex = "1";
        }
        markers.set("driver", { ...at, element: scooter.current!.box, anchor: "bottom" });
      },
      face(east) {
        // The picture rides west.
        if (scooter.current) scooter.current.img.style.transform = east ? "scaleX(-1)" : "";
      },
      route(points) {
        map.getSource<GeoJSONSource>(ROUTE)?.setData(lineOf(points));
      },
    });
    // Every new style starts without our line.
    map.on("style.load", () => addRoute(map, bright.current, motion.current?.drawnRoute ?? []));
    map.on("movestart", (e) => {
      if ("originalEvent" in e && e.originalEvent) setFollowing(false);
    });
    // MapLibre describes its map in English.
    map.getCanvas().setAttribute("aria-label", S.foodTrackMap);
    setCtx(ready);
  }, []);
  useEffect(() => () => motion.current?.stop(), []);

  const driverKey = keyOf(driver);
  const houseKey = keyOf(house);
  const restaurantKey = keyOf(restaurant);
  const routeKey = route.map(keyOf).join(";");

  // The keys stand for the points: a new object with the same spot is no move.
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    if (!ctx) return;
    for (const [id, at, file] of [
      ["restaurant", restaurant, "shop.svg"],
      ["house", house, "house.svg"],
    ] as const) {
      if (!at) ctx.markers.remove(id);
      else ctx.markers.set(id, { ...at, element: picture(file, 60).box, anchor: "bottom" });
    }
  }, [ctx, houseKey, restaurantKey]);

  useEffect(() => {
    if (ctx) motion.current?.show(driver && { lat: driver.lat, lng: driver.lng }, route);
  }, [ctx, driverKey, routeKey]);

  useEffect(() => {
    if (scooter.current) scooter.current.box.style.filter = stale ? "grayscale(1) opacity(0.6)" : "";
  }, [ctx, stale, driverKey]);

  useEffect(() => {
    if (!ctx || !following) return;
    const { map, lib } = ctx;
    // The scooter is still riding in from where it was: keep that in view too, until the next position.
    const points = [driver, motion.current?.shown ?? null, ...route, restaurant, house].filter((p) => p != null);
    if (!points.length) return;
    const bounds = new lib.LngLatBounds();
    points.forEach((p) => bounds.extend([p.lng, p.lat]));
    const spread = new Set(points.map(keyOf)).size > 1;
    const camera = map.cameraForBounds(bounds, {
      maxZoom: spread ? CLOSEST_ZOOM : ONE_POINT_ZOOM,
      // The markers stand on their points, so there is more to clear above than below.
      padding: { top: topInset + 64, bottom: bottomInset + 24, left: 48, right: 48 },
    }) ?? { center: bounds.getCenter(), zoom: ONE_POINT_ZOOM };
    // The first view is set, not flown to.
    if (framed.current) map.easeTo({ ...camera, duration: 900 });
    else map.jumpTo(camera);
    framed.current = true;
  }, [ctx, following, driverKey, routeKey, restaurantKey, houseKey, topInset, bottomInset]);
  /* eslint-enable react-hooks/exhaustive-deps */

  const start = driver ?? restaurant ?? house;
  if (!start) return null;
  return (
    <>
      <MapView
        center={start}
        zoom={ONE_POINT_ZOOM}
        onReady={onReady}
        fallback={<div className="h-full w-full bg-primary/8" />}
        // The credits stand clear of the sheet over the map's lower edge. Important: MapLibre's CSS is in no layer.
        className="absolute inset-0 [&_.maplibregl-ctrl-bottom-left]:bottom-6!"
      />
      <div className="absolute start-3 z-10 flex items-center gap-2" style={{ bottom: bottomInset + 12 }}>
        <StylePicker menuClassName="bottom-12 start-0" />
        {!following && (
          <button
            type="button"
            aria-label={S.foodTrackRecenter}
            onClick={() => setFollowing(true)}
            className="grid h-10 w-10 place-items-center rounded-xl bg-surface text-brand shadow-md active:bg-surface2"
          >
            <Icon name="recenter" />
          </button>
        )}
      </div>
    </>
  );
}
