import { useCallback, useEffect, useRef, useState } from "react";
import { S } from "./strings";
import type { LatLng } from "./coordinates";

// "Where am I" for the map picker and the firm form (Android ui/components/CurrentLocation.kt, #87).

/**
 * Always a fresh fix (maximumAge 0: a cached one may be from far away), from GPS when the phone has
 * it, and up to 30 s overall, as Android waits for each provider.
 */
export const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 };

/** A fix this precise (metres) is used at once: Android's MAX_CACHED_FIX_ACCURACY_M, good enough to pin a door. */
export const GOOD_ACCURACY_M = 50;
/** How long to keep listening for a better fix before settling for the best one so far. */
export const SETTLE_MS = 20_000;
/**
 * The roughest fix accepted when nothing better came in time. Rougher (a Wi-Fi/IP or cell guess, or iOS
 * with "Precise Location" off) is the wrong street in a village: refused like Android's "precise location".
 */
export const MAX_ACCURACY_M = 200;
/** A fix older than this may be from somewhere else (Android MAX_CACHED_FIX_AGE_MS, the #87 bug). */
export const MAX_FIX_AGE_MS = 60_000;

/** A failure with the Arabic message to show. */
export class LocationError extends Error {}

/** The message for a GeolocationPositionError code (1 denied, 2 unavailable, 3 timeout). */
export function locationErrorMessage(code: number) {
  if (code === 1) return S.locationPermissionRequired;
  if (code === 2) return S.locationServicesOff; // browsers cannot open the location settings
  return S.locationNotFound;
}

/**
 * The phone's position now. Browsers often answer first with a rough network guess and refine it with
 * GPS a few seconds later, so this listens (watchPosition) instead of taking the first answer: it
 * resolves with the first fix within GOOD_ACCURACY_M, else after SETTLE_MS with the most precise one if
 * it is within MAX_ACCURACY_M. Stale fixes are ignored. Rejects with a LocationError ready to show.
 */
export function currentPosition(
  geo: Geolocation | undefined = navigator.geolocation,
  now: () => number = Date.now,
): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!geo) return reject(new LocationError(S.locationNotFound));
    let best: GeolocationPosition | null = null;
    let done = false;
    let watch: number | null = null;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      if (watch != null) geo.clearWatch(watch);
      clearTimeout(timer);
      fn();
    };
    const settle = () =>
      finish(() => {
        if (best && best.coords.accuracy <= MAX_ACCURACY_M)
          resolve({ lat: best.coords.latitude, lng: best.coords.longitude });
        else reject(new LocationError(best ? S.locationPreciseRequired : S.locationNotFound));
      });
    const timer = setTimeout(settle, SETTLE_MS);
    watch = geo.watchPosition(
      (pos) => {
        if (now() - pos.timestamp > MAX_FIX_AGE_MS) return;
        if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
        if (pos.coords.accuracy <= GOOD_ACCURACY_M) settle();
      },
      (e) => {
        // A timeout after a usable fix still ends well; a denial or no fix at all is the error.
        if (e.code === 3 && best) settle();
        else finish(() => reject(new LocationError(locationErrorMessage(e.code))));
      },
      GEO_OPTIONS,
    );
    // An answer given during the call itself finished before `watch` was set: stop listening now.
    if (done) geo.clearWatch(watch);
  });
}

/**
 * `request()` asks for a fix and calls `onFix` with it. Taps while one is on the way are ignored, and an
 * answer that arrives after the component is gone is dropped. `error` is the last failure's message,
 * also passed to `onError` (the map picker shows it as a toast, the firm form under its buttons).
 */
export function useCurrentLocation(onFix: (at: LatLng) => void, onError?: (message: string) => void) {
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const latest = useRef({ onFix, onError });
  useEffect(() => {
    latest.current = { onFix, onError };
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const request = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    setFetching(true);
    setError(null);
    currentPosition()
      .then((at) => alive.current && latest.current.onFix(at))
      .catch((e) => {
        if (!alive.current) return;
        const message = e instanceof LocationError ? e.message : S.locationNotFound;
        setError(message);
        latest.current.onError?.(message);
      })
      .finally(() => {
        busy.current = false;
        if (alive.current) setFetching(false);
      });
  }, []);

  return { fetching, error, request };
}
