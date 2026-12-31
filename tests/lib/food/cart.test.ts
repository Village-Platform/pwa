import { beforeEach, describe, expect, it } from "vitest";
import {
  __reloadCartForTest,
  cartStore,
  itemCount,
  lineKey,
  MAX_ITEMS,
  subtotalCents,
  totalCents,
  type CartLine,
} from "@/lib/food/cart";
import type { FoodRestaurant } from "@/api/types";

const pizza: FoodRestaurant = {
  slug: "pizza",
  name: "بيتزا حوا",
  name_ar: null,
  logo_url: null,
  address: null,
  open_now: true,
  accepting_orders: true,
  delivery_fee_cents: 1000,
  service_fee_cents: 500,
  opening_hours: null,
  order_types: null,
  payment_methods: null,
  contact_phone: null,
};
const grill: FoodRestaurant = { ...pizza, slug: "grill", name: "Grill", name_ar: "مشويات" };

const line = (over: Partial<CartLine> = {}): CartLine => ({
  menuItemId: 1,
  name: "مارجريتا",
  variantId: null,
  variantName: null,
  optionIds: [],
  optionNames: [],
  unitPriceCents: 5000,
  quantity: 1,
  ...over,
});

beforeEach(() => cartStore.clear());

describe("cart store", () => {
  it("merges the same item and choices (option order aside) and refreshes the unit price", () => {
    expect(cartStore.add(pizza, line({ optionIds: [3, 2], quantity: 2 }))).toBe("added");
    expect(cartStore.add(pizza, line({ optionIds: [2, 3], unitPriceCents: 6000 }))).toBe("added");
    expect(cartStore.add(pizza, line({ variantId: 5 }))).toBe("added");
    const c = cartStore.get()!;
    expect(c.lines).toHaveLength(2);
    expect(c.lines[0]).toMatchObject({ quantity: 3, unitPriceCents: 6000 });
    expect(lineKey(c.lines[0])).toBe("1::2,3");
    expect(lineKey(c.lines[1])).toBe("1:5:");
    expect(c).toMatchObject({ restaurantName: "بيتزا حوا", deliveryFeeCents: 1000, serviceFeeCents: 500 });
  });

  it("keeps another restaurant's cart unless told to replace it", () => {
    cartStore.add(grill, line());
    expect(cartStore.add(pizza, line({ menuItemId: 2 }))).toEqual({ otherRestaurant: "مشويات" });
    expect(cartStore.get()!.restaurantSlug).toBe("grill");
    expect(cartStore.add(pizza, line({ menuItemId: 2 }), true)).toBe("added");
    expect(cartStore.get()).toMatchObject({ restaurantSlug: "pizza", lines: [{ menuItemId: 2 }] });
  });

  it("caps the cart at 30 items on add and on setQuantity", () => {
    cartStore.add(pizza, line({ quantity: 29 }));
    expect(cartStore.add(pizza, line({ menuItemId: 2, quantity: 2 }))).toBe("full");
    expect(itemCount(cartStore.get())).toBe(29);
    cartStore.add(pizza, line({ menuItemId: 2 }));
    expect(itemCount(cartStore.get())).toBe(MAX_ITEMS);
    cartStore.setQuantity(lineKey(line({ menuItemId: 2 })), 10);
    expect(cartStore.get()!.lines[1].quantity).toBe(1);
  });

  it("removes a line at 0 and the cart with its last line", () => {
    cartStore.add(pizza, line());
    cartStore.add(pizza, line({ menuItemId: 2 }));
    cartStore.setQuantity(lineKey(line()), 0);
    expect(cartStore.get()!.lines.map((l) => l.menuItemId)).toEqual([2]);
    cartStore.setQuantity(lineKey(line({ menuItemId: 2 })), 0);
    expect(cartStore.get()).toBeNull();
    expect(localStorage.getItem("aghour.food.cart")).toBeNull();
  });

  it("prunes flags as lines go and resets them for a fresh cart", () => {
    cartStore.add(pizza, line());
    cartStore.add(pizza, line({ menuItemId: 2 }));
    cartStore.flag([1, 2]);
    cartStore.setQuantity(lineKey(line()), 0);
    expect([...cartStore.flagged()]).toEqual([2]);
    cartStore.setQuantity(lineKey(line({ menuItemId: 2 })), 0);
    expect(cartStore.flagged().size).toBe(0);
    cartStore.add(pizza, line());
    cartStore.flag([1]);
    cartStore.add(grill, line(), true);
    expect(cartStore.flagged().size).toBe(0);
  });

  it("works out the totals", () => {
    cartStore.add(pizza, line({ quantity: 2 }));
    cartStore.add(pizza, line({ menuItemId: 2, unitPriceCents: 2500 }));
    const c = cartStore.get()!;
    expect(subtotalCents(c)).toBe(12500);
    expect(totalCents(c)).toBe(14000);
  });

  it("updates the name and fees of its own restaurant only", () => {
    cartStore.add(pizza, line());
    cartStore.updateRestaurant({ ...grill, delivery_fee_cents: 0 });
    expect(cartStore.get()!.deliveryFeeCents).toBe(1000);
    cartStore.updateRestaurant({ ...pizza, name_ar: "بيتزا", delivery_fee_cents: 0 });
    expect(cartStore.get()).toMatchObject({ restaurantName: "بيتزا", deliveryFeeCents: 0 });
  });

  it("survives a reload, and reads garbage as no cart", () => {
    cartStore.add(pizza, line({ quantity: 3 }));
    __reloadCartForTest();
    expect(cartStore.get()).toMatchObject({ restaurantSlug: "pizza", lines: [{ quantity: 3 }] });
    localStorage.setItem("aghour.food.cart", "{not json");
    __reloadCartForTest();
    expect(cartStore.get()).toBeNull();
    localStorage.setItem("aghour.food.cart", JSON.stringify({ restaurantSlug: "x", lines: [{ menuItemId: "1" }] }));
    __reloadCartForTest();
    expect(cartStore.get()).toBeNull();
  });
});
