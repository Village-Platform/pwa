import type { FoodItem, FoodRestaurant, FoodVariant } from "../../api/types";
import { egp } from "../format";
import { S } from "../strings";
import { PICKUP, offered } from "./orderType";

// The derived values Android keeps on its DTOs (data/food/FoodDtos.kt).

/** The Arabic name when the restaurant set one. */
export const restaurantName = (r: Pick<FoodRestaurant, "name" | "name_ar">) => r.name_ar?.trim() || r.name;

/** Open now and taking online orders: anything else shows "مقفول دلوقتي" and a read-only menu. */
export const restaurantOpen = (r: Pick<FoodRestaurant, "open_now" | "accepting_orders">) =>
  r.open_now && r.accepting_orders;

/** Offers a way to order and a way to pay this version knows; otherwise the menu is only browsed. */
export const restaurantSupported = (r: Pick<FoodRestaurant, "order_types" | "payment_methods">) =>
  offered(r.order_types).length > 0 && r.payment_methods?.length !== 0;

/** Open, and this version can order from it. */
export const restaurantCanOrder = (
  r: Pick<FoodRestaurant, "open_now" | "accepting_orders" | "order_types" | "payment_methods">,
) => restaurantOpen(r) && restaurantSupported(r);

export const variantName = (v: Pick<FoodVariant, "name" | "name_ar">) => v.name_ar?.trim() || v.name;

/** Nothing to choose: one tap adds it to the cart. */
export const isSimpleItem = (item: FoodItem) => item.variants.length === 0 && item.option_groups.length === 0;

/** "من 55 ج.م" when the sizes cost different amounts, else the price. */
export function itemPriceText(item: FoodItem) {
  const prices = new Set(item.variants.map((v) => v.price_cents));
  return prices.size > 1 ? S.foodFromPrice(egp(item.price_cents)) : egp(item.price_cents);
}

/** What a restaurant offers, on its row and its menu: the delivery fee, pickup, or both. */
export const orderTypeTexts = (r: Pick<FoodRestaurant, "order_types" | "delivery_fee_cents">): string[] =>
  offered(r.order_types).map((t) => (t === PICKUP ? S.foodOrderType.pickup : deliveryFeeText(r.delivery_fee_cents)));

export const deliveryFeeText = (cents: number) => (cents === 0 ? S.foodFreeDelivery : S.foodDeliveryFee(egp(cents)));
