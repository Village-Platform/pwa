import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  currentPosition,
  GEO_OPTIONS,
  GOOD_ACCURACY_M,
  MAX_ACCURACY_M,
  MAX_FIX_AGE_MS,
  SETTLE_MS,
  useCurrentLocation,
} from "@/lib/geolocation";
import { S } from "@/lib/strings";

type Fix = { accuracy: number; lat?: number; lng?: number; age?: number };
type Ok = (p: { coords: { latitude: number; longitude: number; accuracy: number }; timestamp: number }) => void;
type Fail = (e: { code: number }) => void;

const NOW = 1_700_000_000_000;

/** A navigator.geolocation whose watchPosition reports the given fixes (or an error), in order. */
function geo(...answers: (Fix | { code: number })[]) {
  let ok: Ok = () => {};
  let fail: Fail = () => {};
  const watchPosition = vi.fn((o: Ok, f: Fail, _options?: PositionOptions) => {
    ok = o;
    fail = f;
    for (const a of answers) emit(a);
    return 7;
  });
  const emit = (a: Fix | { code: number }) =>
    "code" in a
      ? fail({ code: a.code })
      : ok({
          coords: { latitude: a.lat ?? 30.36, longitude: a.lng ?? 31.21, accuracy: a.accuracy },
          timestamp: NOW - (a.age ?? 0),
        });
  const clearWatch = vi.fn();
  return Object.assign({ watchPosition, clearWatch } as unknown as Geolocation, { watchPosition, clearWatch, emit });
}
const now = () => NOW;

afterEach(() => vi.useRealTimers());

describe("currentPosition (Android CurrentLocation.kt, #87)", () => {
  it("asks for fresh, high-accuracy fixes", async () => {
    const g = geo({ accuracy: 10 });
    await currentPosition(g, now);
    expect(g.watchPosition.mock.calls[0][2]).toEqual(GEO_OPTIONS);
    expect(GEO_OPTIONS).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
    expect(g.clearWatch).toHaveBeenCalledWith(7);
  });

  it("uses a precise fix at once", async () => {
    await expect(currentPosition(geo({ accuracy: GOOD_ACCURACY_M }), now)).resolves.toEqual({ lat: 30.36, lng: 31.21 });
  });

  it("does not stop at a rough first answer: waits for the GPS fix that follows", async () => {
    const g = geo({ accuracy: 900, lat: 30.1, lng: 31.0 }); // the network's guess, kilometres off
    const p = currentPosition(g, now);
    g.emit({ accuracy: 12, lat: 30.3601, lng: 31.2173 });
    await expect(p).resolves.toEqual({ lat: 30.3601, lng: 31.2173 });
  });

  it("ignores a stale fix: it may be from somewhere else", async () => {
    vi.useFakeTimers();
    const p = currentPosition(geo({ accuracy: 5, age: MAX_FIX_AGE_MS + 1 }), now);
    vi.advanceTimersByTime(SETTLE_MS);
    await expect(p).rejects.toThrow(S.locationNotFound);
  });

  it("after a while settles for the best fix within the limit", async () => {
    vi.useFakeTimers();
    const g = geo({ accuracy: 180, lat: 30.2 }, { accuracy: 120, lat: 30.3 }, { accuracy: 150, lat: 30.4 });
    const p = currentPosition(g, now);
    vi.advanceTimersByTime(SETTLE_MS);
    await expect(p).resolves.toEqual({ lat: 30.3, lng: 31.21 });
  });

  it("refuses a rough-only answer, like Android's precise-location rule", async () => {
    vi.useFakeTimers();
    const p = currentPosition(geo({ accuracy: MAX_ACCURACY_M + 1 }), now);
    vi.advanceTimersByTime(SETTLE_MS);
    await expect(p).rejects.toThrow(S.locationPreciseRequired);
  });

  it("maps the browser's errors to Arabic messages", async () => {
    await expect(currentPosition(geo({ code: 1 }), now)).rejects.toThrow(S.locationPermissionRequired);
    await expect(currentPosition(geo({ code: 2 }), now)).rejects.toThrow(S.locationServicesOff);
    await expect(currentPosition(geo({ code: 3 }), now)).rejects.toThrow(S.locationNotFound);
    await expect(currentPosition(undefined, now)).rejects.toThrow(S.locationNotFound);
  });

  it("a timeout after a usable fix still ends with that fix", async () => {
    await expect(currentPosition(geo({ accuracy: 90 }, { code: 3 }), now)).resolves.toEqual({ lat: 30.36, lng: 31.21 });
  });
});

describe("useCurrentLocation", () => {
  it("passes the fix on, and reports a failure", async () => {
    Object.defineProperty(navigator, "geolocation", { value: geo({ accuracy: 10, age: 0 }), configurable: true });
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const onFix = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() => useCurrentLocation(onFix, onError));
    await act(async () => result.current.request());
    expect(onFix).toHaveBeenCalledWith({ lat: 30.36, lng: 31.21 });
    expect(result.current.fetching).toBe(false);

    Object.defineProperty(navigator, "geolocation", { value: geo({ code: 1 }), configurable: true });
    await act(async () => result.current.request());
    expect(result.current.error).toBe(S.locationPermissionRequired);
    expect(onError).toHaveBeenCalledWith(S.locationPermissionRequired);
    vi.restoreAllMocks();
  });

  it("ignores taps while a fix is on the way", async () => {
    const g = { watchPosition: vi.fn(() => 1), clearWatch: vi.fn() }; // never answers
    Object.defineProperty(navigator, "geolocation", { value: g, configurable: true });
    const { result } = renderHook(() => useCurrentLocation(vi.fn()));
    act(() => {
      result.current.request();
      result.current.request();
    });
    expect(g.watchPosition).toHaveBeenCalledTimes(1);
    expect(result.current.fetching).toBe(true);
  });
});
