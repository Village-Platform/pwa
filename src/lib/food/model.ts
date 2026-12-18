import type { FoodItem, FoodRestaurant, FoodVariant } from "../../api/types";
import { egp } from "../format";
import { S } from "../strings";

// The derived values Android keeps on its DTOs (data/food/FoodDtos.kt).

/** The Arabic name when the restaurant set one. */
export const restaurantName = (r: Pick<FoodRestaurant, "name" | "name_ar">) => r.name_ar?.trim() || r.name;

/** Open now and taking online orders: anything else shows "مقفول دلوقتي" and a read-only menu. */
export const restaurantCanOrder = (r: Pick<FoodRestaurant, "open_now" | "accepting_orders">) =>
  r.open_now && r.accepting_orders;

export const variantName = (v: Pick<FoodVariant, "name" | "name_ar">) => v.name_ar?.trim() || v.name;

/** Nothing to choose: one tap adds it to the cart. */
export const isSimpleItem = (item: FoodItem) => item.variants.length === 0 && item.option_groups.length === 0;

/** "من 55 ج.م" when the sizes cost different amounts, else the price. */
export function itemPriceText(item: FoodItem) {
  const prices = new Set(item.variants.map((v) => v.price_cents));
  return prices.size > 1 ? S.foodFromPrice(egp(item.price_cents)) : egp(item.price_cents);
}

export const deliveryFeeText = (cents: number) => (cents === 0 ? S.foodFreeDelivery : S.foodDeliveryFee(egp(cents)));
