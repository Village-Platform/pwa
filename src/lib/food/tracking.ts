import type { FoodArrival, FoodOrder, FoodPlace, FoodPosition, FoodTracking } from "../../api/types";
import { PICKUP } from "./orderType";
import { DELIVERED, OUT_FOR_DELIVERY, PENDING, PREPARING, hasDriver, isFinal } from "./status";

// The rules of the order tracking screen (Android ui/food/OrderTracking.kt, aghour#426). DorfSys works out
// every time and route; the app never makes up its own.

/** The steps a customer follows, fewer than DorfSys's statuses: two of those can share a step. */
export type OrderStep = "placed" | "preparing" | "onTheWay" | "home" | "ready" | "collected";
const DELIVERY_STEPS: readonly OrderStep[] = ["placed", "preparing", "onTheWay", "home"];
const PICKUP_STEPS: readonly OrderStep[] = ["placed", "preparing", "ready", "collected"];

/** How many of `steps` are `reached`, and how much of the line to the next one is filled (0..1). */
export interface OrderProgress {
  steps: readonly OrderStep[];
  reached: number;
  toNext: number;
}

/**
 * The step bar of an order; null when it is cancelled or its status is one this version does not know.
 * A half-filled line means "in progress": nothing says how far along it is.
 */
export function orderProgress(order: Pick<FoodOrder, "status" | "order_type">): OrderProgress | null {
  const pickup = order.order_type === PICKUP;
  const at = (reached: number, toNext: number) => ({ steps: pickup ? PICKUP_STEPS : DELIVERY_STEPS, reached, toNext });
  switch (order.status) {
    case PENDING:
      return at(1, 0);
    case "received":
      return at(1, 0.5);
    case PREPARING:
      return at(2, 0.5);
    // A ready delivery is not on the way yet: no driver has it.
    case "ready":
      return pickup ? at(3, 0) : at(2, 1);
    case OUT_FOR_DELIVERY:
      return at(3, 0.5);
    case DELIVERED:
      return at(4, 0);
    default:
      return null;
  }
}

/** The delivery pin, when the order has one. */
export const deliveryPin = (order: Pick<FoodOrder, "delivery_lat" | "delivery_lng">): FoodPlace | null =>
  order.delivery_lat != null && order.delivery_lng != null
    ? { lat: order.delivery_lat, lng: order.delivery_lng }
    : null;

/** An order still under way, with at least one point to put on the map: for pickup, the restaurant. */
export function showsTrackingMap(order: FoodOrder, driver: FoodPosition | null): boolean {
  if (isFinal(order.status)) return false;
  if (order.order_type === PICKUP) return order.restaurant != null;
  return driver != null || deliveryPin(order) != null;
}

/**
 * When the order should arrive, as DorfSys last said; null when it said nothing, or the whole window has
 * gone by (the phone was offline). Once the driver is out it comes with their position, which is asked for
 * more often: no fresh position then means no time.
 */
export function arrivalOf(order: FoodOrder, tracking: FoodTracking | null, now = Date.now()): FoodArrival | null {
  if (isFinal(order.status)) return null;
  const arrival = (hasDriver(order) && tracking ? tracking.estimated_arrival : order.estimated_arrival) ?? null;
  return arrival && Date.parse(arrival.to) > now ? arrival : null;
}

/** Cash to have ready, in cents; null when there is none to say (a transfer has its own card). */
export function cashToPrepare(order: FoodOrder): number | null {
  if (isFinal(order.status)) return null;
  // No method: a DorfSys from before payment methods, when every order was cash.
  if (order.payment_method != null && order.payment_method !== "cash") return null;
  return order.cash_due_cents > 0 ? order.cash_due_cents : order.total_cents;
}

const METERS_PER_DEGREE = 111_320;
const shrinkAt = (lat: number) => Math.cos((lat * Math.PI) / 180);

function metersBetween(a: FoodPlace, b: FoodPlace) {
  return Math.hypot(b.lat - a.lat, (b.lng - a.lng) * shrinkAt(b.lat)) * METERS_PER_DEGREE;
}

/** Farther than a scooter rides between two answers: the phone was offline, so there is no path to show. */
const LONGEST_GLIDE_M = 500;

/** Whether the scooter moves smoothly from one position to the next, rather than appearing there. */
export function glides(from: FoodPlace | null, to: FoodPlace): boolean {
  if (!from) return false;
  const meters = metersBetween(from, to);
  return meters > 0.5 && meters < LONGEST_GLIDE_M;
}

/** About 2 m: less than that sideways is GPS noise, and the scooter keeps facing as it was. */
const TURN_DEGREES = 0.00002;
export const movedSideways = (from: number, to: number) => Math.abs(to - from) >= TURN_DEGREES;

/** GPS is this far off at most; farther, the driver left the route they were on. */
const ON_ROUTE_M = 40;

function metersToLeg(p: FoodPlace, a: FoodPlace, b: FoodPlace) {
  const shrink = shrinkAt(p.lat);
  const dx = (b.lng - a.lng) * shrink;
  const dy = b.lat - a.lat;
  const length = dx * dx + dy * dy;
  const along =
    length === 0 ? 0 : Math.min(1, Math.max(0, ((p.lng - a.lng) * shrink * dx + (p.lat - a.lat) * dy) / length));
  return metersBetween(p, { lat: a.lat + dy * along, lng: a.lng + (b.lng - a.lng) * along });
}

/**
 * The scooter's way between two positions: along the `route` it was on, so it turns with the street instead
 * of cutting over the houses, or straight when it left that route or none is known.
 */
export function ridePath(from: FoodPlace, route: readonly FoodPlace[], to: FoodPlace): FoodPlace[] {
  // The piece of route nearest to where it got to: everything before that piece was ridden.
  let leg = -1;
  let nearest = Infinity;
  for (let i = 0; i < route.length - 1; i++) {
    const meters = metersToLeg(to, route[i], route[i + 1]);
    if (meters < nearest) [leg, nearest] = [i, meters];
  }
  if (leg < 0 || nearest > ON_ROUTE_M) return [from, to];
  return [from, ...route.slice(0, leg + 1).filter((p) => metersBetween(from, p) > 1), to];
}

/** The point `done` (0..1) of the way along `path`, by distance. */
export function pointAlong(path: readonly FoodPlace[], done: number): FoodPlace {
  const last = path[path.length - 1];
  if (done >= 1) return last;
  let total = 0;
  for (let i = 1; i < path.length; i++) total += metersBetween(path[i - 1], path[i]);
  let left = total * done;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const leg = metersBetween(a, b);
    if (left <= leg && leg > 0)
      return { lat: a.lat + ((b.lat - a.lat) * left) / leg, lng: a.lng + ((b.lng - a.lng) * left) / leg };
    left -= leg;
  }
  return last;
}
