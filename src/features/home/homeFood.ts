import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { FoodOrder, FoodOrderSummary, FoodTracking } from "../../api/types";
import type { Cart } from "../../lib/food/cart";
import { itemCount } from "../../lib/food/cart";
import { CODE_NOT_FOUND, tracking } from "../../lib/food/dorfsys";
import { openOrder, orderHistory } from "../../lib/food/orderHistory";
import { onAnyFoodOrderUpdate } from "../../lib/food/orderUpdates";
import { hasDriver, isFinal } from "../../lib/food/status";
import { usePageVisible } from "../food/useOrderWatch";

// Food ordering on Home (Android ui/home/HomeFood.kt): the strip under the carousel.

export type FoodStrip =
  | { kind: "order"; active: ActiveFoodOrder }
  | { kind: "cart"; count: number; restaurant: string }
  | { kind: "entry" }
  | null;

/**
 * What the strip shows, if anything: the order on its way (people come back to check it; an account
 * or a guest who may order), else the cart waiting to be ordered (ordering on). With neither, and
 * `standingEntry`, a plain way into the restaurants: the food slide shares the carousel with the
 * dashboard's banners and rotates away, so this stays put. Nothing otherwise.
 */
export function foodStrip({
  ordering,
  seesOrders,
  order,
  cart,
  standingEntry = false,
}: {
  standingEntry?: boolean;
  ordering: boolean;
  seesOrders: boolean;
  order: ActiveFoodOrder | null;
  cart: Cart | null;
}): FoodStrip {
  const entry: FoodStrip = standingEntry ? { kind: "entry" } : null;
  if (!ordering) return entry;
  if (seesOrders && order) return { kind: "order", active: order };
  const count = itemCount(cart);
  if (cart && count > 0) return { kind: "cart", count, restaurant: cart.restaurantName };
  return entry;
}

/** An order under way, and where its driver is once it is out for delivery. */
export interface ActiveFoodOrder {
  token: string;
  order: FoodOrder;
  tracking: FoodTracking | null;
}

/** How often it is asked for again while Home is on screen and an order is under way. */
export const ACTIVE_POLL_MS = 30_000;

const errorCode = (e: unknown) => (e instanceof ApiError ? e.code : null);

/** The list's row standing in for an order that could not be read: no times, no items. */
const asOrder = (o: FoodOrderSummary): FoodOrder => ({
  status: o.status,
  cancel_reason: o.cancel_reason,
  restaurant_slug: o.restaurant_slug,
  created_at: o.created_at,
  steps: {},
  items: [],
  subtotal_cents: 0,
  delivery_fee_cents: 0,
  service_fee_cents: 0,
  total_cents: o.total_cents,
  restaurant_name: o.restaurant_name,
  restaurant_phone: null,
  delivery_address: null,
  delivery_lat: null,
  delivery_lng: null,
  order_type: o.order_type ?? null,
  estimated_ready_at: null,
  payment_method: null,
  transfer_to: null,
  transfer_cents: 0,
  payment_received_at: null,
  cash_due_cents: 0,
  restaurant: null,
  estimated_arrival: null,
});

/**
 * The list has no times, so the order is asked for too, and the driver once it is out. Null when it has
 * finished since it was listed. `before`: what is on screen, kept where an answer fails.
 */
async function detailsOf(listed: FoodOrderSummary, before: ActiveFoodOrder | null): Promise<ActiveFoodOrder | null> {
  const token = listed.tracking_token;
  const last = before?.token === token ? before : null;
  let order: FoodOrder;
  try {
    order = await openOrder(token);
  } catch {
    order = last?.order.status === listed.status ? last.order : asOrder(listed);
  }
  if (isFinal(order.status)) return null;
  if (!hasDriver(order)) return { token, order, tracking: null };
  try {
    return { token, order, tracking: await tracking(token) };
  } catch (e) {
    // Not found: the driver moved on, and the next round says where to.
    return { token, order, tracking: errorCode(e) === CODE_NOT_FOUND ? null : (last?.tracking ?? null) };
  }
}

async function loadActive(before: ActiveFoodOrder | null): Promise<ActiveFoodOrder | null> {
  for (const listed of (await orderHistory(null, { recent: true })).orders.filter((o) => !isFinal(o.status))) {
    const active = await detailsOf(listed, before);
    if (active) return active;
  }
  return null;
}

/**
 * The newest order still on its way, from «طلباتي» (Android ActiveFoodOrderViewModel). While `enabled` and the
 * page is visible: asked at once, again every 30 s as long as there is one, and at once when a push names an
 * order. A failure keeps what was shown: the order screen is the source of truth. `owner` is the account id,
 * or null for a guest: the last one's order is not the next one's.
 */
export function useActiveFoodOrder(enabled: boolean, owner: number | null): ActiveFoodOrder | null {
  const [active, setActive] = useState<ActiveFoodOrder | null>(null);
  const visible = usePageVisible();
  const shown = useRef<ActiveFoodOrder | null>(null);
  const show = (next: ActiveFoodOrder | null) => {
    shown.current = next;
    setActive(next);
  };
  useEffect(() => () => show(null), [enabled, owner]);
  useEffect(() => {
    if (!enabled || !visible) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One at a time: a push and a poll can coincide, and the later answer must be the later question's.
    let turn = Promise.resolve();
    const load = () => {
      clearTimeout(timer);
      turn = turn.then(async () => {
        if (!alive) return;
        try {
          const next = await loadActive(shown.current);
          if (alive) show(next);
        } catch {
          // What was shown stays.
        }
        clearTimeout(timer);
        if (alive && shown.current) timer = setTimeout(load, ACTIVE_POLL_MS);
      });
    };
    load();
    const off = onAnyFoodOrderUpdate(load);
    return () => {
      alive = false;
      clearTimeout(timer);
      off();
    };
  }, [enabled, visible, owner]);
  return enabled ? active : null;
}
