import { describe, expect, it } from "vitest";
import type { FoodOrderSummary } from "@/api/types";
import type { Cart } from "@/lib/food/cart";
import { activeOrder, foodStrip } from "@/features/home/homeFood";

const order = (over: Partial<FoodOrderSummary> = {}): FoodOrderSummary => ({
  tracking_token: "t1",
  restaurant_slug: "pizza",
  restaurant_name: "بيتزا حوا",
  status: "preparing",
  cancel_reason: null,
  total_cents: 5000,
  created_at: null,
  order_type: null,
  ...over,
});

const cart = (quantity: number): Cart => ({
  restaurantSlug: "koshary",
  restaurantName: "كشري التحرير",
  deliveryFeeCents: 0,
  serviceFeeCents: 0,
  lines: [
    {
      menuItemId: 1,
      name: "كشري",
      variantId: null,
      variantName: null,
      optionIds: [],
      optionNames: [],
      unitPriceCents: 2000,
      quantity,
    },
  ] as Cart["lines"],
});

describe("activeOrder", () => {
  it("is the newest order still on its way", () => {
    const orders = [
      order({ tracking_token: "a", status: "delivered" }),
      order({ tracking_token: "b", status: "out_for_delivery" }),
      order({ tracking_token: "c", status: "pending" }),
    ];
    expect(activeOrder(orders)?.tracking_token).toBe("b");
    expect(activeOrder([order({ status: "cancelled" })])).toBeNull();
    expect(activeOrder([])).toBeNull();
  });
});

describe("foodStrip", () => {
  it("prefers the order on its way over the cart", () => {
    const o = order();
    expect(foodStrip({ ordering: true, seesOrders: true, order: o, cart: cart(2) })).toEqual({
      kind: "order",
      order: o,
    });
  });

  it("shows the cart when there is no order, or for a guest", () => {
    const expected = { kind: "cart", count: 3, restaurant: "كشري التحرير" };
    expect(foodStrip({ ordering: true, seesOrders: true, order: null, cart: cart(3) })).toEqual(expected);
    expect(foodStrip({ ordering: true, seesOrders: false, order: order(), cart: cart(3) })).toEqual(expected);
  });

  it("shows nothing without ordering, or with nothing waiting", () => {
    expect(foodStrip({ ordering: false, seesOrders: true, order: order(), cart: cart(1) })).toBeNull();
    expect(foodStrip({ ordering: true, seesOrders: true, order: null, cart: null })).toBeNull();
    expect(foodStrip({ ordering: true, seesOrders: false, order: null, cart: null })).toBeNull();
  });

  it("keeps a way into food on screen when asked, under the order and the cart", () => {
    const o = order();
    const entry = { kind: "entry" };
    expect(foodStrip({ ordering: true, seesOrders: true, order: null, cart: null, standingEntry: true })).toEqual(
      entry,
    );
    // Browsing only: no cart or order to show, the way in still is.
    expect(foodStrip({ ordering: false, seesOrders: false, order: null, cart: cart(1), standingEntry: true })).toEqual(
      entry,
    );
    expect(foodStrip({ ordering: true, seesOrders: true, order: o, cart: null, standingEntry: true })).toEqual({
      kind: "order",
      order: o,
    });
    expect(
      foodStrip({ ordering: true, seesOrders: false, order: null, cart: cart(2), standingEntry: true }),
    ).toMatchObject({
      kind: "cart",
    });
  });
});
