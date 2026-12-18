import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { currentPosition, GEO_OPTIONS, MAX_ACCURACY_M, useCurrentLocation } from "@/lib/geolocation";
import { S } from "@/lib/strings";

type Ok = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void;
type Options = PositionOptions | undefined;
type Fail = (e: { code: number }) => void;

/** A navigator.geolocation that answers with a fix or an error code. */
function geo(answer: { accuracy?: number } | { code: number }) {
  const getCurrentPosition = vi.fn((ok: Ok, fail: Fail, _options?: Options) => {
    if ("code" in answer) fail({ code: answer.code });
    else ok({ coords: { latitude: 30.36, longitude: 31.21, accuracy: answer.accuracy ?? 10 } });
  });
  return { getCurrentPosition } as unknown as Geolocation & { getCurrentPosition: typeof getCurrentPosition };
}

describe("currentPosition", () => {
  it("asks for a fresh, precise fix and waits up to 30 s", async () => {
    const g = geo({});
    await expect(currentPosition(g)).resolves.toEqual({ lat: 30.36, lng: 31.21 });
    expect(g.getCurrentPosition.mock.calls[0][2]).toEqual({ enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    expect(GEO_OPTIONS.maximumAge).toBe(0);
  });

  it("maps each error to its message", async () => {
    await expect(currentPosition(geo({ code: 1 }))).rejects.toThrow(S.locationPermissionRequired);
    await expect(currentPosition(geo({ code: 2 }))).rejects.toThrow(S.locationServicesOff);
    await expect(currentPosition(geo({ code: 3 }))).rejects.toThrow(S.locationNotFound);
  });

  it("says 'not found' when the browser has no geolocation", async () => {
    await expect(currentPosition(undefined)).rejects.toThrow(S.locationNotFound);
  });

  it("refuses a rough fix (approximate location)", async () => {
    await expect(currentPosition(geo({ accuracy: MAX_ACCURACY_M }))).resolves.toBeTruthy();
    await expect(currentPosition(geo({ accuracy: MAX_ACCURACY_M + 1 }))).rejects.toThrow(S.locationPreciseRequired);
    expect(MAX_ACCURACY_M).toBe(1000);
  });
});

describe("useCurrentLocation", () => {
  it("passes the fix on, and reports a failure", async () => {
    Object.defineProperty(navigator, "geolocation", { value: geo({}), configurable: true });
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
  });

  it("ignores taps while a fix is on the way", async () => {
    const g = { getCurrentPosition: vi.fn() }; // never answers
    Object.defineProperty(navigator, "geolocation", { value: g, configurable: true });
    const { result } = renderHook(() => useCurrentLocation(vi.fn()));
    act(() => {
      result.current.request();
      result.current.request();
    });
    expect(g.getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(result.current.fetching).toBe(true);
  });
});
