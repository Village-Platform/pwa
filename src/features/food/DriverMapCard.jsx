import { useEffect, useRef, useState } from "react";
import MapView from "../../components/map/MapView";
import { MAP_PIN_COLOR } from "../../components/map/markers";
import { MapAttribution } from "../../components/map/parts";
import { SurfaceCard } from "../../components/ui.jsx";
import { distanceText } from "../../lib/food/format";
import { S } from "../../lib/strings";

/**
 * While the order is out for delivery (Android DriverMapCard, #93): the driver's first name, the
 * distance, and a small live map with the driver's dot and the delivery pin. The map takes no gestures
 * (it sits in a scrolling page) and frames both points on every update. A driver with no recent fix
 * keeps the last dot, greyed.
 */
export default function DriverMapCard({ tracking, driverPosition, stale, deliveryLat, deliveryLng }) {
  const name = tracking?.driver?.first_name?.trim();
  const delivery = deliveryLat != null && deliveryLng != null ? { lat: deliveryLat, lng: deliveryLng } : null;
  const driver = driverPosition ? { lat: driverPosition.lat, lng: driverPosition.lng } : null;
  const note = !driver
    ? S.foodDriverWaiting
    : stale
      ? S.foodDriverStale
      : tracking?.distance_m != null
        ? distanceText(tracking.distance_m)
        : null;
  return (
    <SurfaceCard className="p-4 space-y-1.5">
      <p className="font-bold text-[15px]">{name ? S.foodDriverOnWay(name) : S.foodDriverOnWayUnnamed}</p>
      {note && <p className="text-sm text-muted">{note}</p>}
      {(driver || delivery) && <DriverMap driver={driver} stale={stale} delivery={delivery} />}
    </SurfaceCard>
  );
}

/** A round dot with a white ring (Android's CircleLayer: radius, white stroke 3). */
function dot(radius, color) {
  const el = document.createElement("div");
  const size = radius * 2 + 6;
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;border:3px solid #fff;box-sizing:border-box;background:${color};box-shadow:0 1px 3px rgb(0 0 0 / 0.3)`;
  return el;
}

const DRIVER_FRESH = "rgb(var(--ok))";
const DRIVER_STALE = "rgb(var(--muted))";

function DriverMap({ driver, stale, delivery }) {
  const [ctx, setCtx] = useState(null);
  const driverDot = useRef(null);
  const start = driver ?? delivery;

  const driverKey = driver ? `${driver.lat},${driver.lng}` : "";
  const deliveryKey = delivery ? `${delivery.lat},${delivery.lng}` : "";
  useEffect(() => {
    if (!ctx) return;
    const { markers } = ctx;
    if (delivery) markers.set("delivery", { ...delivery, element: dot(7, MAP_PIN_COLOR) });
    else markers.remove("delivery");
    if (driver) {
      if (!markers.has("driver")) driverDot.current = dot(9, DRIVER_FRESH);
      markers.set("driver", { ...driver, element: driverDot.current });
    } else markers.remove("driver");
    markers.fitAll({ padding: 80, maxZoom: 16, duration: 600 });
    // The keys stand for the points: a new object with the same spot is no move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, driverKey, deliveryKey]);

  useEffect(() => {
    if (driverDot.current) driverDot.current.style.background = stale ? DRIVER_STALE : DRIVER_FRESH;
  }, [stale, ctx, driverKey]);

  return (
    <div className="relative h-[200px] overflow-hidden rounded-[14px] border border-line">
      <MapView
        center={start}
        zoom={16}
        interactive={false}
        onReady={setCtx}
        fallback={<div className="w-full h-full bg-primary/8" />}
        className="absolute inset-0"
      />
      <MapAttribution className="absolute bottom-0 end-0 rounded-ss-md" />
    </div>
  );
}
