import { useCallback, useEffect, useRef, useState } from "react";

// The place under the name on Home: the town or village the phone is in, in Arabic («أجهور الكبرى»,
// «طوخ», «بنها»), or null until it is known (Home then shows the village). Android ui/home/HomePlace.kt.
//
// Browsers have no geocoder, so the position is named by OpenStreetMap's Nominatim, which is free,
// keyless, answers browsers (CORS) and speaks Arabic. Its usage policy allows a light, cached use: one
// lookup per session (kept in memory and sessionStorage), another only when the user taps the place
// and has moved. Only the coordinates go out, rounded to about 100 m: enough to name a town.

/** Home asks for the location once per install by itself; after that only a tap on the place asks. */
export const ASKED_KEY = "aghour.homePlace.asked";
const CACHE_KEY = "aghour.homePlace";
/** Let Home draw (and any first-run prompt settle) before the browser's location prompt. */
export const ASK_DELAY_MS = 1_200;
/** A town name needs no GPS: a network fix up to 30 minutes old is fine (Android MAX_FIX_AGE_MS). */
const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: false, maximumAge: 30 * 60_000, timeout: 15_000 };
const LOOKUP_TIMEOUT_MS = 10_000;

/** The parts of a Nominatim `address` this reads. */
export interface PlaceAddress {
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  county?: string;
  state_district?: string;
  district?: string;
  state?: string;
}

/**
 * The most specific name: the village, town or city; else the district (county); else the governorate
 * (Android placeName(locality, subAdminArea, adminArea)). Null when none is set.
 */
export function placeName(address: PlaceAddress | null | undefined): string | null {
  if (!address) return null;
  const order = [
    address.village,
    address.town,
    address.city,
    address.municipality,
    address.county,
    address.state_district,
    address.district,
    address.state,
  ];
  const found = order.find((v) => typeof v === "string" && v.trim() !== "");
  return found ? found.trim() : null;
}

/** About 100 m: the town is the same, and the exact spot never leaves the phone. */
export const roundCoord = (v: number) => Math.round(v * 1000) / 1000;

export const reverseUrl = (lat: number, lng: number) =>
  "https://nominatim.openstreetmap.org/reverse?" +
  new URLSearchParams({
    format: "jsonv2",
    "accept-language": "ar",
    zoom: "14",
    lat: String(roundCoord(lat)),
    lon: String(roundCoord(lng)),
  });

/** The Arabic name of the place at (lat, lng); null when the lookup fails or names nothing. */
export async function reverseGeocode(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const res = await fetchImpl(reverseUrl(lat, lng), {
      headers: { Accept: "application/json" },
      credentials: "omit",
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { address?: PlaceAddress } | null;
    return placeName(data?.address);
  } catch {
    return null;
  }
}

interface Cached {
  /** The rounded coordinates looked up, "lat,lng". */
  at: string;
  name: string;
}

let memory: Cached | null = null;

function readCache(): Cached | null {
  if (memory) return memory;
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null") as Cached | null;
    if (c && typeof c.name === "string" && typeof c.at === "string") memory = c;
  } catch {
    // Unreadable: look it up again.
  }
  return memory;
}

function writeCache(c: Cached) {
  memory = c;
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    // Storage blocked: the memory copy still saves lookups until the page closes.
  }
}

export function __resetHomePlaceForTest() {
  memory = null;
}

function position(geo: Geolocation): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => geo.getCurrentPosition((p) => resolve(p.coords), reject, GEO_OPTIONS));
}

/**
 * Where the phone is now, named. A place already looked up for the same rounded spot is not looked up
 * again. Null without a position (denied, off, timeout) or a name.
 */
export async function currentPlaceName(
  geo: Geolocation | undefined = navigator.geolocation,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  if (!geo) return null;
  let coords: GeolocationCoordinates;
  try {
    coords = await position(geo);
  } catch {
    return null;
  }
  const at = `${roundCoord(coords.latitude)},${roundCoord(coords.longitude)}`;
  const cached = readCache();
  if (cached?.at === at) return cached.name;
  const name = await reverseGeocode(coords.latitude, coords.longitude, fetchImpl);
  if (name) writeCache({ at, name });
  return name;
}

/** "granted" | "prompt" | "denied", or null when the browser cannot tell (no Permissions API). */
async function permissionState(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions?.query({ name: "geolocation" });
    return status?.state ?? null;
  } catch {
    return null;
  }
}

function askedBefore() {
  try {
    return localStorage.getItem(ASKED_KEY) === "1";
  } catch {
    return true; // can't remember asking: never ask by itself
  }
}

function markAsked() {
  try {
    localStorage.setItem(ASKED_KEY, "1");
  } catch {
    // ignore
  }
}

/**
 * Home's place: `name` (null until known) and `request()`, which looks again (the browser asks for the
 * permission first when it still has to). On its own, Home looks once per session when the location
 * is already allowed, and asks for it once per install.
 */
export function useHomePlace(): { name: string | null; request: () => void } {
  const [name, setName] = useState<string | null>(() => readCache()?.name ?? null);
  const busy = useRef(false);
  const alive = useRef(true);

  const resolve = useCallback(() => {
    if (busy.current || typeof navigator === "undefined" || !navigator.geolocation) return;
    busy.current = true;
    currentPlaceName()
      .then((found) => {
        if (found && alive.current) setName(found);
      })
      .finally(() => {
        busy.current = false;
      });
  }, []);

  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (readCache() || typeof navigator === "undefined" || !navigator.geolocation) return;
    void permissionState().then((state) => {
      if (!alive.current) return;
      if (state === "granted") return resolve();
      if (state !== "prompt" || askedBefore()) return;
      timer = setTimeout(() => {
        markAsked();
        resolve();
      }, ASK_DELAY_MS);
    });
    return () => {
      alive.current = false;
      clearTimeout(timer);
    };
  }, [resolve]);

  return { name, request: resolve };
}
