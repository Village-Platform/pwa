import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodOrder, FoodPlace, FoodTracking } from "@/api/types";
import { RIDE_MS, ScooterMotion } from "@/lib/food/scooterMotion";
import {
  arrivalOf,
  cashToPrepare,
  glides,
  movedSideways,
  orderProgress,
  pointAlong,
  ridePath,
  showsTrackingMap,
} from "@/lib/food/tracking";

const order = (over: Partial<FoodOrder>) =>
  ({
    status: "preparing",
    order_type: null,
    payment_method: null,
    total_cents: 9000,
    cash_due_cents: 0,
    ...over,
  }) as FoodOrder;
const at = (lat: number, lng: number): FoodPlace => ({ lat, lng });
const spot = { lat: 30, lng: 31, recorded_at: null };

describe("the step bar", () => {
  it.each([
    ["pending", 1, 0],
    ["received", 1, 0.5],
    ["preparing", 2, 0.5],
    ["ready", 2, 1],
    ["out_for_delivery", 3, 0.5],
    ["delivered", 4, 0],
  ])("a delivery that is %s has reached %d steps", (status, reached, toNext) => {
    expect(orderProgress(order({ status }))).toMatchObject({ reached, toNext });
  });

  it("has a pickup's own steps, and none for a cancelled or unknown status", () => {
    const ready = orderProgress(order({ status: "ready", order_type: "pickup" }));
    expect(ready).toEqual({ steps: ["placed", "preparing", "ready", "collected"], reached: 3, toNext: 0 });
    expect(orderProgress(order({ status: "cancelled" }))).toBeNull();
    expect(orderProgress(order({ status: "teleported" }))).toBeNull();
  });
});

it("shows a map only while there is something to put on it", () => {
  const pin = { delivery_lat: 30, delivery_lng: 31 };
  expect(showsTrackingMap(order(pin), null)).toBe(true);
  expect(showsTrackingMap(order({}), null)).toBe(false);
  expect(showsTrackingMap(order({ status: "out_for_delivery" }), spot)).toBe(true);
  expect(showsTrackingMap(order({ ...pin, status: "delivered" }), spot)).toBe(false);
  expect(showsTrackingMap(order({ ...pin, order_type: "pickup" }), null)).toBe(false);
  expect(showsTrackingMap(order({ order_type: "pickup", restaurant: at(30, 31) }), null)).toBe(true);
});

it("says when it arrives from the freshest answer, until the window has gone by", () => {
  const now = Date.parse("2026-12-18T10:00:00Z");
  const till = (to: string) => ({ at: to, from: to, to });
  const [later, sooner] = [till("2026-12-18T10:30:00Z"), till("2026-12-18T10:20:00Z")];
  const tracking = { estimated_arrival: sooner } as FoodTracking;
  expect(arrivalOf(order({ estimated_arrival: later }), null, now)).toBe(later);
  const out = order({ status: "out_for_delivery", estimated_arrival: later });
  expect(arrivalOf(out, tracking, now)).toBe(sooner);
  // No fresh position, no time.
  expect(arrivalOf(out, { estimated_arrival: null } as FoodTracking, now)).toBeNull();
  expect(arrivalOf(order({ estimated_arrival: later }), null, Date.parse(later.to))).toBeNull();
  expect(arrivalOf(order({ status: "delivered", estimated_arrival: later }), null, now)).toBeNull();
});

it("says how much cash to have ready, and nothing for a transfer or a finished order", () => {
  expect(cashToPrepare(order({}))).toBe(9000);
  expect(cashToPrepare(order({ payment_method: "cash", cash_due_cents: 8000 }))).toBe(8000);
  expect(cashToPrepare(order({ payment_method: "instapay", cash_due_cents: 1000 }))).toBeNull();
  expect(cashToPrepare(order({ status: "delivered" }))).toBeNull();
});

describe("the scooter's ride", () => {
  // Up a street, then right into another: about 111 m and 96 m.
  const corner = [at(30, 31), at(30.001, 31), at(30.001, 31.001)];

  it("glides between near positions only", () => {
    expect(glides(null, at(30, 31))).toBe(false);
    expect(glides(at(30, 31), at(30, 31))).toBe(false);
    expect(glides(at(30, 31), at(30.001, 31))).toBe(true);
    expect(glides(at(30, 31), at(30.01, 31))).toBe(false);
  });

  it("follows the street round the corner, or goes straight when it left the route", () => {
    expect(ridePath(corner[0], corner, corner[2])).toEqual(corner);
    const away = at(30.0005, 31.002);
    expect(ridePath(corner[0], corner, away)).toEqual([corner[0], away]);
    expect(ridePath(corner[0], [], corner[2])).toEqual([corner[0], corner[2]]);
    expect(pointAlong(corner, 0.25).lng).toBe(31);
    expect(pointAlong(corner, 0.9).lat).toBeCloseTo(30.001, 6);
    expect(pointAlong(corner, 1)).toEqual(corner[2]);
  });

  it("counts a sideways move over GPS noise only", () => {
    expect(movedSideways(31, 31.001)).toBe(true);
    expect(movedSideways(31, 30.999)).toBe(true);
    expect(movedSideways(31, 31.00001)).toBe(false);
  });

  describe("on the map", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const canvas = () => ({ place: vi.fn(), face: vi.fn(), route: vi.fn() });

    it("appears, then rides the old route and draws the new one on arrival", () => {
      const on = canvas();
      const scooter = new ScooterMotion(on);
      scooter.show(corner[0], corner);
      expect(on.place).toHaveBeenLastCalledWith(corner[0]);
      const ahead = [corner[2], at(30.001, 31.003)];
      scooter.show(corner[2], ahead);
      vi.advanceTimersByTime(RIDE_MS / 4);
      expect(scooter.shown!.lng).toBe(31);
      expect(on.route).toHaveBeenLastCalledWith(corner);
      vi.advanceTimersByTime(RIDE_MS);
      expect(scooter.shown).toEqual(corner[2]);
      expect(on.face).toHaveBeenLastCalledWith(true);
      expect(on.route).toHaveBeenLastCalledWith(ahead);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("takes the line away at once when there is none any more", () => {
      const on = canvas();
      const scooter = new ScooterMotion(on);
      scooter.show(corner[0], corner);
      scooter.show(corner[2], []);
      expect(on.route).toHaveBeenLastCalledWith([]);
      scooter.show(null, []);
      expect(on.place).toHaveBeenLastCalledWith(null);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
