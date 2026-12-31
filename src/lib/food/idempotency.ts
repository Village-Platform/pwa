import type { FoodOrderRequest } from "../../api/types";
import { PICKUP } from "./orderType";

/**
 * A new Idempotency-Key: DorfSys takes 16–128 letters, digits, dashes or underscores. A UUID (36) where
 * the browser has `crypto.randomUUID` (secure contexts), else 32 random hex characters.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The order body in one fixed form (key order, sorted option ids, nulls spelled out), used both to send
 * it and to compare it with the pending one: the same order must look the same to DorfSys every time.
 */
export const canonicalBody = (b: FoodOrderRequest): FoodOrderRequest => ({
  // Left out, not null, without one: the body from before pickup.
  ...(b.order_type && { order_type: b.order_type }),
  ...(b.order_type !== PICKUP && {
    delivery_address: b.delivery_address,
    delivery_lat: b.delivery_lat ?? null,
    delivery_lng: b.delivery_lng ?? null,
  }),
  notes: b.notes,
  // Left out for a restaurant that sends no payment methods.
  ...(b.payment_method && { payment_method: b.payment_method }),
  items: b.items.map((i) => ({
    menu_item_id: i.menu_item_id,
    quantity: i.quantity,
    variant_id: i.variant_id ?? null,
    option_ids: [...i.option_ids].sort((x, y) => x - y),
  })),
});

export const sameBody = (a: FoodOrderRequest, b: FoodOrderRequest) =>
  JSON.stringify(canonicalBody(a)) === JSON.stringify(canonicalBody(b));
