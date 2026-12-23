import { useEffect, useState } from "react";
import type { FoodOrderSummary } from "../../api/types";
import type { Cart } from "../../lib/food/cart";
import { itemCount } from "../../lib/food/cart";
import { myOrders } from "../../lib/food/dorfsys";
import { isFinal } from "../../lib/food/status";

// Food ordering on Home (Android ui/home/HomeFood.kt): the strip under the carousel.

export type FoodStrip =
  | { kind: "order"; order: FoodOrderSummary }
  | { kind: "cart"; count: number; restaurant: string }
  | { kind: "entry" }
  | null;

/** The newest order still on its way; null when there is none. Orders come newest first. */
export const activeOrder = (orders: readonly FoodOrderSummary[]) => orders.find((o) => !isFinal(o.status)) ?? null;

/**
 * What the strip shows, if anything: the order on its way (people come back to check it; signed in
 * with ordering on), else the cart waiting to be ordered (ordering on). With neither, and
 * `standingEntry`, a plain way into the restaurants: the food slide shares the carousel with the
 * dashboard's banners and rotates away, so this stays put. Nothing otherwise.
 */
export function foodStrip({
  ordering,
  signedIn,
  order,
  cart,
  standingEntry = false,
}: {
  standingEntry?: boolean;
  ordering: boolean;
  signedIn: boolean;
  order: FoodOrderSummary | null;
  cart: Cart | null;
}): FoodStrip {
  const entry: FoodStrip = standingEntry ? { kind: "entry" } : null;
  if (!ordering) return entry;
  if (signedIn && order) return { kind: "order", order };
  const count = itemCount(cart);
  if (cart && count > 0) return { kind: "cart", count, restaurant: cart.restaurantName };
  return entry;
}

/**
 * The newest order still on its way, from «طلباتي»: one request per Home visit while `enabled`.
 * A failure (offline, DorfSys down) shows nothing: the order screen is the source of truth.
 */
export function useActiveFoodOrder(enabled: boolean): FoodOrderSummary | null {
  const [order, setOrder] = useState<FoodOrderSummary | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    myOrders()
      .then((page) => alive && setOrder(activeOrder(page.orders)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);
  return enabled ? order : null;
}
