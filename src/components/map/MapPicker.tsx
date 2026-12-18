import { useCallback, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Map as MapLibreMap } from "maplibre-gl";
import Icon from "../Icon.jsx";
import { GoldButton } from "../ui.jsx";
import { toast } from "../Toast.jsx";
import { S } from "../../lib/strings";
import { useModal } from "../../lib/useModal";
import { useCurrentLocation } from "../../lib/geolocation";
import { AGHOUR_DEFAULT, formatCoordinate, type LatLng } from "../../lib/coordinates";
import MapView, { type MapContext } from "./MapView";
import StylePicker from "./StylePicker";
import { MapPin } from "./parts";

const DROP_MS = 300;
const PIN_SIZE = 44;

type Props = {
  /** Where to start; null opens on Aghour. */
  initial: LatLng | null;
  onConfirm: (lat: number, lng: number) => void;
  onDismiss: () => void;
  title?: string;
  hint?: string;
  confirmLabel?: string;
};

/**
 * A full-screen map with one pin, for choosing where a place is (the firm form, the food delivery pin).
 * The pin always ends on the map's centre, and the centre is the answer:
 * - dragging the map moves the ground under the pin;
 * - dragging the pin moves it, and when it's let go the map glides to centre on it, pin and all;
 * - a tap glides the map to the tapped point;
 * - "my location" glides it to the phone's position.
 * Escape, the close button and the phone's back button dismiss it (it adds a history entry while open).
 */
export default function MapPickerDialog({
  initial,
  onConfirm,
  onDismiss,
  title = S.mapPickerTitle,
  hint = S.mapPickerHint,
  confirmLabel = S.mapPickerConfirm,
}: Props) {
  const start = useRef(initial ?? AGHOUR_DEFAULT);
  const [center, setCenter] = useState<LatLng>(start.current);
  const mapRef = useRef<MapLibreMap | null>(null);
  const titleId = useId();
  const dismiss = useBackToClose(onDismiss);
  const panel = useModal(dismiss);

  const here = useCurrentLocation(
    ({ lat, lng }) => {
      // Without a map (no WebGL) the fix is still the answer: the confirm button sends the centre.
      if (mapRef.current) mapRef.current.easeTo({ center: [lng, lat], zoom: 17, duration: 600 });
      else setCenter({ lat, lng });
    },
    (message) => toast(message),
  );

  const onReady = useCallback(({ map }: MapContext) => {
    mapRef.current = map;
    const sync = () => {
      const c = map.getCenter();
      setCenter({ lat: c.lat, lng: c.lng });
    };
    map.on("move", sync);
    map.on("click", (e) => map.easeTo({ center: e.lngLat, duration: DROP_MS }));
  }, []);

  // How far the pin has been dragged from the centre, in screen pixels.
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const grab = useRef({ x: 0, y: 0 });

  const onPinDown = (e: ReactPointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
    setDragging(true);
  };
  const onPinMove = (e: ReactPointerEvent) => {
    if (dragging) setOffset({ x: e.clientX - grab.current.x, y: e.clientY - grab.current.y });
  };
  // The pin was let go: find the spot under its tip, then move map and pin together until that spot is
  // the centre. A map pan is linear on screen, so a linear ease keeps the pin on the spot.
  const onPinUp = () => {
    if (!dragging) return;
    setDragging(false);
    const map = mapRef.current;
    if (map && (offset.x || offset.y)) {
      const box = map.getContainer();
      const target = map.unproject([box.clientWidth / 2 + offset.x, box.clientHeight / 2 + offset.y]);
      map.easeTo({ center: target, duration: DROP_MS, easing: (t) => t });
    }
    setOffset({ x: 0, y: 0 });
  };

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-page outline-hidden"
    >
      <header className="bg-surface border-b border-line pt-safe">
        <div className="flex items-center gap-1 p-1">
          <button
            type="button"
            onClick={dismiss}
            aria-label={S.close}
            className="grid h-12 w-12 place-items-center rounded-full active:bg-surface2"
          >
            <Icon name="close" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-bold">
              {title}
            </h2>
            <p className="text-xs text-muted">{hint}</p>
          </div>
        </div>
      </header>

      <MapView
        center={start.current}
        zoom={initial ? 17 : 15}
        onReady={onReady}
        fallback={<div className="h-full w-full bg-primary/8" />}
        className="relative flex-1"
      >
        <div
          role="img"
          aria-label={S.mapPickerPin}
          onPointerDown={onPinDown}
          onPointerMove={onPinMove}
          onPointerUp={onPinUp}
          onPointerCancel={onPinUp}
          className="absolute left-1/2 top-1/2 cursor-grab touch-none"
          style={{
            width: PIN_SIZE,
            height: PIN_SIZE,
            margin: -PIN_SIZE / 2,
            transform: `translate(${offset.x}px, ${offset.y}px)`,
            transition: dragging ? "none" : `transform ${DROP_MS}ms linear`,
          }}
        >
          <MapPin size={PIN_SIZE} />
        </div>
        <StylePicker className="absolute top-3 start-3" />
        <button
          type="button"
          onClick={here.request}
          disabled={here.fetching}
          aria-label={S.useCurrentLocation}
          aria-busy={here.fetching}
          className="absolute bottom-3 start-3 grid h-10 w-10 place-items-center rounded-xl bg-surface text-brand shadow-md active:bg-surface2"
        >
          {here.fetching ? (
            <span className="h-[18px] w-[18px] animate-spin rounded-full border-2 border-brand border-t-transparent" />
          ) : (
            <Icon name="myLocation" />
          )}
        </button>
      </MapView>

      <div className="bg-surface border-t border-line pb-safe">
        <div className="space-y-2.5 p-4">
          {/* Coordinates read left to right in any language. */}
          <p dir="ltr" className="text-xs text-muted">
            {formatCoordinate(center.lat)}, {formatCoordinate(center.lng)}
          </p>
          <GoldButton type="button" className="w-full" onClick={() => onConfirm(center.lat, center.lng)}>
            {confirmLabel}
          </GoldButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * While the picker is open the page has one more history entry, so the phone's back button closes the
 * picker instead of leaving the page. Returns the function every other way of closing must call:
 * it drops that entry (which fires `onDismiss` through popstate) or, if it is gone, dismisses directly.
 */
function useBackToClose(onDismiss: () => void) {
  const latest = useRef(onDismiss);
  useEffect(() => {
    latest.current = onDismiss;
  });

  useEffect(() => {
    // Pushed a tick later: StrictMode's mount-unmount-mount then pushes once. A back() from the first
    // cleanup would land after the second push and close the picker it just opened.
    const push = setTimeout(() => history.pushState({ ...history.state, mapPicker: true }, ""));
    // Back lands on an entry without the mark.
    const onPop = () => !history.state?.mapPicker && latest.current();
    addEventListener("popstate", onPop);
    return () => {
      clearTimeout(push);
      removeEventListener("popstate", onPop);
      // Closed some other way (confirm, the parent unmounting): drop the entry we added.
      if (history.state?.mapPicker) history.back();
    };
  }, []);

  return useCallback(() => {
    if (history.state?.mapPicker) history.back();
    else latest.current();
  }, []);
}
