import { useCallback, useEffect, useRef, useState } from "react";
import { S } from "./strings";
import type { LatLng } from "./coordinates";

// "Where am I" for the map picker and the firm form (Android ui/components/CurrentLocation.kt, #87).

/**
 * Always a fresh fix (maximumAge 0: a cached one may be from far away), from GPS when the phone has
 * it, and up to 30 s to get one, as Android waits for each provider.
 */
export const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 };

/**
 * A fix less accurate than this (metres) is refused: the web's version of Android's "precise location
 * required". iOS with "Precise Location" off reports kilometres; a real GPS or Wi-Fi fix is far below.
 */
export const MAX_ACCURACY_M = 1000;

/** A failure with the Arabic message to show. */
export class LocationError extends Error {}

/** The message for a GeolocationPositionError code (1 denied, 2 unavailable, 3 timeout). */
export function locationErrorMessage(code: number) {
  if (code === 1) return S.locationPermissionRequired;
  if (code === 2) return S.locationServicesOff; // browsers cannot open the location settings
  return S.locationNotFound;
}

/** The phone's position now. Rejects with a LocationError whose message is ready to show. */
export function currentPosition(geo: Geolocation | undefined = navigator.geolocation): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!geo) return reject(new LocationError(S.locationNotFound));
    geo.getCurrentPosition(
      ({ coords }) => {
        if (coords.accuracy > MAX_ACCURACY_M) reject(new LocationError(S.locationPreciseRequired));
        else resolve({ lat: coords.latitude, lng: coords.longitude });
      },
      (e) => reject(new LocationError(locationErrorMessage(e.code))),
      GEO_OPTIONS,
    );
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
