import type { FoodOrderType } from "../../api/types";

/*
 * How the customer gets the order: delivery, or pickup from the restaurant (dorfsys/dorfsys#304).
 * A restaurant says what it offers in `order_types`. One that doesn't send it delivers, and everything
 * about it (the checkout, the order body, the order screen) stays as it was before pickup.
 */

export const DELIVERY: FoodOrderType = "delivery";
export const PICKUP: FoodOrderType = "pickup";
/** What this version can order, in the order it is shown. */
const KNOWN: readonly FoodOrderType[] = [DELIVERY, PICKUP];

/** `order_types` as DorfSys sent it, without the values this version doesn't know. Null when not sent. */
export const toOrderTypes = (value: unknown): FoodOrderType[] | null =>
  Array.isArray(value) ? KNOWN.filter((t) => value.includes(t)) : null;

/** An order's own type; null when DorfSys sent none, or one this version doesn't know. */
export const toOrderType = (value: unknown): FoodOrderType | null => KNOWN.find((t) => t === value) ?? null;

/** The ways to order here. Empty: only ways this version doesn't know, so the menu is read-only. */
export const offered = (orderTypes: FoodOrderType[] | null | undefined): readonly FoodOrderType[] =>
  orderTypes ?? [DELIVERY];

/** The way to start checkout with: `wanted` where it is offered, else the first one offered. */
export const pickType = (
  orderTypes: FoodOrderType[] | null | undefined,
  wanted: FoodOrderType | null | undefined,
): FoodOrderType => {
  const ways = offered(orderTypes);
  return wanted && ways.includes(wanted) ? wanted : (ways[0] ?? DELIVERY);
};
