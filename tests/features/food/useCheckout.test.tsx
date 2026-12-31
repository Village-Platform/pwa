import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { FoodPaymentOption, FoodRestaurant } from "@/api/types";
import { useCheckout } from "@/features/food/useCheckout";
import { cartStore } from "@/lib/food/cart";
import { GUEST_ID, checkoutStore } from "@/lib/food/checkoutStore";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { placeOrder, restaurant, type PlaceOrderResult } from "@/lib/food/dorfsys";
import { session } from "@/lib/session";
import { track } from "@/lib/analytics";
import { S } from "@/lib/strings";
import { testUser } from "../../helpers";

vi.mock("@/lib/analytics", async (original) => ({
  ...(await original<typeof import("@/lib/analytics")>()),
  track: vi.fn(),
}));
vi.mock("@/lib/food/dorfsys", async (original) => ({
  ...(await original<typeof import("@/lib/food/dorfsys")>()),
  placeOrder: vi.fn(),
  restaurant: vi.fn(),
}));
const send = vi.mocked(placeOrder);
const ask = vi.mocked(restaurant);

const pizza: FoodRestaurant = {
  slug: "pizza",
  name: "بيتزا حوا",
  name_ar: null,
  logo_url: null,
  address: null,
  open_now: true,
  accepting_orders: true,
  delivery_fee_cents: 1000,
  service_fee_cents: 0,
  opening_hours: null,
  order_types: null,
  payment_methods: null,
  contact_phone: "+201001234567",
};
/** What DorfSys says of the cart's restaurant now. */
const listed = (over: Partial<FoodRestaurant> = {}) =>
  ask.mockImplementation(async () => ({
    offline: false,
    data: { ...pizza, order_types: cartStore.get()?.orderTypes ?? null, ...over },
  }));
const fillCart = () =>
  cartStore.add(pizza, {
    menuItemId: 1,
    name: "مارجريتا",
    variantId: null,
    variantName: null,
    optionIds: [2, 1],
    optionNames: [],
    unitPriceCents: 5500,
    quantity: 2,
  });
const rejected = (over: Partial<Extract<PlaceOrderResult, { kind: "rejected" }>> = {}): PlaceOrderResult => ({
  kind: "rejected",
  message: "مرفوض",
  code: "invalid_request",
  itemIds: [],
  fields: [],
  retryAfterSeconds: null,
  ...over,
});

let events: {
  onPlaced: Mock<(token: string, name: string) => void>;
  onBackToCart: Mock<() => void>;
  onEditPhone: Mock<() => void>;
};
const open = () => renderHook(() => useCheckout(events));
async function order(hook: ReturnType<typeof open>) {
  await act(() => hook.result.current.placeOrder());
}
const sentKey = (i = -1) => send.mock.calls.at(i)![2];

beforeEach(() => {
  session.signIn({ token: "t", user: testUser({ id: 7 }) });
  cartStore.clear();
  fillCart();
  send.mockReset();
  listed();
  events = { onPlaced: vi.fn(), onBackToCart: vi.fn(), onEditPhone: vi.fn() };
});
afterEach(() => session.clear());

describe("useCheckout", () => {
  it("fills in this user's last address", () => {
    checkoutStore.saveAddress(7, { address: "شارع المدرسة", lat: 30.1, lng: 31.2 });
    const { result } = open();
    expect(result.current.state).toMatchObject({ address: "شارع المدرسة", lat: 30.1, lng: 31.2 });
    checkoutStore.saveAddress(8, { address: "غيره", lat: null, lng: null });
    expect(open().result.current.state.address).toBe("");
  });

  it("checks the address before sending", async () => {
    const hook = open();
    await order(hook);
    expect(hook.result.current.errors.address).toBe(S.foodAddressRequired);
    act(() => hook.result.current.setAddress("x".repeat(501)));
    // Said as it is typed, once tried.
    expect(hook.result.current.errors.address).toBe(S.foodAddressTooLong);
    await order(hook);
    expect(hook.result.current.errors.address).toBe(S.foodAddressTooLong);
    expect(send).not.toHaveBeenCalled();
  });

  it("shows nothing wrong before a tap, then jumps to the first field on every one", async () => {
    const hook = open();
    expect(hook.result.current.problems).toEqual([]);
    expect(hook.result.current.mark("address")).toBe("plain");
    await order(hook);
    expect(hook.result.current.mark("address")).toBe("wrong");
    const first = hook.result.current.state.jump;
    await order(hook);
    expect(hook.result.current.state.jump).toEqual({ field: "address", turn: first!.turn + 1 });
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    expect(hook.result.current.problems).toEqual([]);
    expect(hook.result.current.mark("address")).toBe("done");
  });

  it("counts the checkout and the order, and never sends the tracking token", async () => {
    vi.mocked(track).mockClear();
    send.mockResolvedValueOnce({ kind: "ambiguous", message: S.foodOrderServerError });
    send.mockResolvedValueOnce({ kind: "placed", trackingToken: "trk" });
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    await order(hook);
    const value = { restaurant_slug: "pizza", value: 120, currency: "EGP" };
    expect(vi.mocked(track).mock.calls).toEqual([
      ["begin_checkout", { ...value, guest: false }],
      ["food_order_failed", { restaurant_slug: "pizza", reason: "unclear", code: undefined }],
      ["purchase", { ...value, order_type: "delivery", guest: false }],
    ]);
  });

  it("places the order: cart and pending cleared, address saved, order screen opened", async () => {
    send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
    const hook = open();
    act(() => {
      hook.result.current.setAddress("  شارع المدرسة ");
      hook.result.current.setNotes(" من غير بصل ");
      hook.result.current.setPin(30.1, 31.2);
    });
    await order(hook);
    expect(send).toHaveBeenCalledWith(
      "pizza",
      {
        delivery_address: "شارع المدرسة",
        delivery_lat: 30.1,
        delivery_lng: 31.2,
        notes: "من غير بصل",
        items: [{ menu_item_id: 1, quantity: 2, variant_id: null, option_ids: [1, 2] }],
      },
      expect.stringMatching(/^[A-Za-z0-9_-]{16,128}$/),
    );
    expect(events.onPlaced).toHaveBeenCalledWith("trk", "بيتزا حوا");
    expect(cartStore.get()).toBeNull();
    expect(checkoutStore.pending(7)).toBeNull();
    expect(checkoutStore.guestOrders()).toEqual([]);
    expect(checkoutStore.lastAddress(7)).toEqual({ address: "شارع المدرسة", lat: 30.1, lng: 31.2 });
    // The placed cart stays on screen while it leaves.
    expect(hook.result.current.cart?.restaurantSlug).toBe("pizza");
  });

  it("writes the pending order before sending, and reuses its key for the same body only", async () => {
    let pendingWhileSending = null as unknown;
    send.mockImplementation(async () => {
      pendingWhileSending = checkoutStore.pending(7);
      return { kind: "ambiguous", message: S.foodOrderNetworkError };
    });
    const first = open();
    act(() => first.result.current.setAddress("شارع المدرسة"));
    await order(first);
    expect(pendingWhileSending).toMatchObject({ userId: 7, slug: "pizza", idempotencyKey: sentKey() });
    const key = sentKey();
    first.unmount();

    // Opened again (after Back or a reload) with the same order: the same key.
    const again = open();
    act(() => again.result.current.setAddress("شارع المدرسة"));
    await order(again);
    expect(sentKey()).toBe(key);
    again.unmount();

    // Another body: a new key.
    const other = open();
    act(() => other.result.current.setAddress("شارع تاني"));
    await order(other);
    expect(sentKey()).not.toBe(key);
  });

  it("locks the form after an ambiguous answer and resends the identical order", async () => {
    send.mockResolvedValue({ kind: "ambiguous", message: S.foodOrderServerError });
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    expect(hook.result.current.state).toMatchObject({ locked: true, error: S.foodOrderServerError });
    act(() => {
      hook.result.current.setAddress("غيره");
      hook.result.current.setPin(1, 1);
    });
    expect(hook.result.current.state).toMatchObject({ address: "شارع المدرسة", lat: null });
    await order(hook);
    expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
  });

  it("ignores a second tap while the first is on its way", async () => {
    let finish = (_: PlaceOrderResult) => {};
    send.mockImplementation(() => new Promise((r) => (finish = r)));
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    let first: Promise<void>;
    act(() => {
      first = hook.result.current.placeOrder();
    });
    await act(() => hook.result.current.placeOrder());
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ kind: "placed", trackingToken: "trk" });
      await first;
    });
  });

  it("starts over with a new key after a refusal", async () => {
    send.mockResolvedValue(rejected({ message: "العنوان مش مفهوم", fields: ["delivery_address"] }));
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    const key = sentKey();
    expect(hook.result.current.state).toMatchObject({ locked: false, error: "العنوان مش مفهوم" });
    expect(checkoutStore.pending(7)).toBeNull();
    await order(hook);
    expect(sentKey()).not.toBe(key);
  });

  it("keeps the key and locks when DorfSys already has another body under it", async () => {
    send.mockResolvedValue(rejected({ message: "مفتاح مستخدم", fields: ["Idempotency-Key"] }));
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    const key = sentKey();
    expect(hook.result.current.state).toMatchObject({ locked: true, error: "مفتاح مستخدم" });
    await order(hook);
    expect(sentKey()).toBe(key);
  });

  it("flags refused items and goes back to the cart", async () => {
    send.mockResolvedValue(rejected({ code: "item_unavailable", itemIds: [1] }));
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    expect([...cartStore.flagged()]).toEqual([1]);
    expect(hook.result.current.state.error).toBeNull();
    expect(events.onBackToCart).toHaveBeenCalled();
  });

  it("opens the profile editor for a refused phone, and keeps the error for the way back (#94)", async () => {
    send.mockResolvedValue(rejected({ message: "رقم الموبايل غلط", fields: ["phone"] }));
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    expect(events.onEditPhone).toHaveBeenCalled();
    hook.unmount();
    expect(open().result.current.state.error).toBe("رقم الموبايل غلط");
    expect(open().result.current.state.error).toBeNull();
  });

  it("keeps Retry-After for rate_limited only", async () => {
    send.mockResolvedValue(rejected({ code: "rate_limited", message: "استنى شوية", retryAfterSeconds: 90 }));
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    expect(hook.result.current.state.retryAfterSeconds).toBe(90);
    send.mockResolvedValue(rejected({ code: "restaurant_closed", retryAfterSeconds: 90 }));
    await order(hook);
    expect(hook.result.current.state.retryAfterSeconds).toBeNull();
  });

  it("keeps the key and the lock when the order was not sent", async () => {
    send.mockResolvedValueOnce({ kind: "ambiguous", message: S.foodOrderNetworkError });
    send.mockResolvedValueOnce({ kind: "notSent", message: "مفيش نت", code: null });
    const hook = open();
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    await order(hook);
    expect(hook.result.current.state).toMatchObject({ locked: true, error: "مفيش نت" });
    expect(send.mock.calls[1][2]).toBe(send.mock.calls[0][2]);
  });

  describe("delivery or pickup", () => {
    const fillFrom = (order_types: FoodRestaurant["order_types"]) => {
      cartStore.clear();
      cartStore.add({ ...pizza, order_types }, { ...cartLine });
    };
    const cartLine = {
      menuItemId: 1,
      name: "مارجريتا",
      variantId: null,
      variantName: null,
      optionIds: [],
      optionNames: [],
      unitPriceCents: 5500,
      quantity: 1,
    };
    const items = [{ menu_item_id: 1, quantity: 1, variant_id: null, option_ids: [] }];

    it("sends a pickup order with no address and no pin, and keeps the last address for next time", async () => {
      send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
      checkoutStore.saveAddress(7, { address: "شارع المدرسة", lat: 30.1, lng: 31.2 });
      fillFrom(["pickup"]);
      const hook = open();
      expect(hook.result.current.orderType).toBe("pickup");
      await order(hook);
      expect(JSON.parse(JSON.stringify(send.mock.calls[0][1]))).toEqual({ order_type: "pickup", notes: "", items });
      expect(checkoutStore.lastAddress(7)).toEqual({ address: "شارع المدرسة", lat: 30.1, lng: 31.2 });
    });

    it("starts with delivery, then with the last way ordered where it is offered", async () => {
      send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
      fillFrom(["delivery", "pickup"]);
      const hook = open();
      expect(hook.result.current.orderType).toBe("delivery");
      act(() => hook.result.current.setOrderType("pickup"));
      await order(hook);

      fillFrom(["delivery", "pickup"]);
      expect(open().result.current.orderType).toBe("pickup");
      fillFrom(["delivery"]);
      expect(open().result.current.orderType).toBe("delivery");
      fillFrom(null);
      expect(open().result.current.orderType).toBe("delivery");
    });

    it("sends the type with a delivery order too, and still needs the address", async () => {
      send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
      fillFrom(["delivery", "pickup"]);
      const hook = open();
      await order(hook);
      expect(hook.result.current.errors.address).toBe(S.foodAddressRequired);
      act(() => hook.result.current.setAddress("شارع المدرسة"));
      await order(hook);
      expect(send.mock.calls[0][1]).toMatchObject({ order_type: "delivery", delivery_address: "شارع المدرسة" });
    });

    it("keeps the type and the key on a retry, here and in a checkout opened later", async () => {
      send.mockResolvedValue({ kind: "ambiguous", message: S.foodOrderNetworkError });
      fillFrom(["delivery", "pickup"]);
      const first = open();
      act(() => first.result.current.setOrderType("pickup"));
      await order(first);
      act(() => first.result.current.setOrderType("delivery"));
      expect(first.result.current.orderType).toBe("pickup");
      await order(first);
      first.unmount();
      const later = open();
      expect(later.result.current.orderType).toBe("pickup");
      await order(later);

      expect(new Set(send.mock.calls.map((c) => c[2])).size).toBe(1);
      expect(new Set(send.mock.calls.map((c) => JSON.stringify(c[1]))).size).toBe(1);
    });

    it("forgets the last way on sign-out", () => {
      checkoutStore.saveType(7, "pickup");
      act(() => session.clear());
      expect(checkoutStore.lastType(7)).toBeNull();
    });
  });
});

describe("paying (pwa#65)", () => {
  const cash: FoodPaymentOption = { method: "cash", transfer_to: null };
  const instapay: FoodPaymentOption = { method: "instapay", transfer_to: "abuali@instapay" };
  const body = (i = -1) => send.mock.calls.at(i)![1];
  /** Checkout with DorfSys's answer in, the address typed and InstaPay picked. */
  const openPaying = async (payment_methods: FoodPaymentOption[] | null = [cash, instapay]) => {
    listed({ payment_methods });
    setUrl();
    const hook = open();
    await act(async () => {});
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    return hook;
  };
  const setUrl = () => act(() => __setAppConfigForTest({ features: {}, dorfsys_api_url: "https://api.dorfsys.test" }));
  afterEach(() => __setAppConfigForTest(null));

  it("starts with the first method, and sends the one picked", async () => {
    send.mockResolvedValue(rejected());
    const hook = await openPaying();
    expect(hook.result.current.payment).toEqual(cash);
    await order(hook);
    expect(body().payment_method).toBe("cash");
    act(() => hook.result.current.setPaymentMethod("instapay"));
    expect(hook.result.current.payment).toEqual(instapay);
    // The total without the delivery fee, which the driver takes.
    expect(hook.result.current).toMatchObject({ transferCents: 11000, deliveryCashCents: 1000 });
    await order(hook);
    expect(body().payment_method).toBe("instapay");
  });

  it("transfers everything for a pickup", async () => {
    cartStore.updateRestaurant({ ...pizza, order_types: ["pickup"], service_fee_cents: 500 });
    listed({ payment_methods: [instapay], service_fee_cents: 500 });
    setUrl();
    const hook = open();
    await act(async () => {});
    expect(hook.result.current).toMatchObject({ transferCents: 11500, deliveryCashCents: 0 });
  });

  it("says nothing of payment for a restaurant that sends no methods", async () => {
    send.mockResolvedValue(rejected());
    const hook = await openPaying(null);
    expect(hook.result.current.payment).toBeNull();
    await order(hook);
    expect(body()).not.toHaveProperty("payment_method");
  });

  it("asks past the caches, takes today's delivery fee, and never uses the offline copy", async () => {
    ask.mockResolvedValue({ offline: true, data: { ...pizza, payment_methods: [cash, instapay] } });
    setUrl();
    const hook = open();
    await act(async () => {});
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    expect(ask).toHaveBeenCalledWith("pizza", true);
    expect(hook.result.current.state.payments).toBeUndefined();
    await order(hook);
    expect(hook.result.current.state.error).toBe(S.networkError);
    expect(send).not.toHaveBeenCalled();
    listed({ payment_methods: [cash], delivery_fee_cents: 2000 });
    await order(hook);
    expect(hook.result.current.deliveryCashCents).toBe(2000);
  });

  it("asks the user to choose when the methods come only after the tap", async () => {
    listed({ payment_methods: [cash, instapay] });
    const hook = open(); // The app config, so DorfSys's address, isn't known yet.
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.state.choosePayment).toBe(true);
    act(() => hook.result.current.setPaymentMethod("instapay"));
    expect(hook.result.current.state.choosePayment).toBe(false);
    send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
    await order(hook);
    expect(body().payment_method).toBe("instapay");
  });

  it("says so and goes there on a tap where every method is unknown", async () => {
    const hook = await openPaying([]);
    await order(hook);
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.state).toMatchObject({ placing: false, jump: { field: "payment" } });
    expect(hook.result.current.problems).toEqual([{ field: "payment", message: S.foodPaymentNone }]);
  });

  it("keeps the method and the key on a retry, here and in a checkout opened later", async () => {
    send.mockResolvedValue({ kind: "ambiguous", message: S.foodOrderNetworkError });
    const first = await openPaying();
    act(() => first.result.current.setPaymentMethod("instapay"));
    await order(first);
    act(() => first.result.current.setPaymentMethod("cash"));
    await order(first);
    first.unmount();
    const later = open();
    await act(async () => {});
    await order(later);
    expect(send).toHaveBeenCalledTimes(3);
    expect(new Set(send.mock.calls.map((c) => c[2])).size).toBe(1);
    expect(new Set(send.mock.calls.map((c) => JSON.stringify(c[1]))).size).toBe(1);
  });

  it("keeps everything typed over a reload, until the order is placed", async () => {
    cartStore.updateRestaurant({ ...pizza, order_types: ["delivery", "pickup"] });
    const first = await openPaying();
    act(() => {
      first.result.current.setNotes("من غير بصل");
      first.result.current.setPin(30.1, 31.2);
      first.result.current.setOrderType("delivery");
      first.result.current.setPaymentMethod("instapay");
    });
    first.unmount();
    const again = open();
    await act(async () => {});
    expect(again.result.current.state).toMatchObject({
      address: "شارع المدرسة",
      notes: "من غير بصل",
      lat: 30.1,
      lng: 31.2,
      wantedType: "delivery",
    });
    expect(again.result.current.payment).toEqual(instapay);
    send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
    await order(again);
    expect(checkoutStore.draft(7, "pizza")).toBeNull();
  });

  it("says what to do about the money when a transfer order is refused", async () => {
    send.mockResolvedValue(rejected({ code: "restaurant_closed", message: "المطعم قفل" }));
    const hook = await openPaying();
    await order(hook);
    expect(hook.result.current.state).toMatchObject({ error: "المطعم قفل", moneyHelp: false });
    act(() => hook.result.current.setPaymentMethod("instapay"));
    await order(hook);
    expect(hook.result.current.state).toMatchObject({
      error: "المطعم قفل",
      moneyHelp: true,
      restaurantPhone: "+201001234567",
    });
  });

  it("stays to say so when a transfer order's items are refused, then goes back to the cart", async () => {
    send.mockResolvedValue(rejected({ code: "item_unavailable", message: "صنف خلص", itemIds: [1] }));
    const hook = await openPaying();
    act(() => hook.result.current.setPaymentMethod("instapay"));
    await order(hook);
    expect(events.onBackToCart).not.toHaveBeenCalled();
    expect(hook.result.current.state).toMatchObject({ error: "صنف خلص", moneyHelp: true, reviewCart: true });
    act(() => hook.result.current.reviewCart());
    expect(events.onBackToCart).toHaveBeenCalled();
  });

  it("shows what the restaurant takes now when it stopped taking the method", async () => {
    send.mockResolvedValue(rejected({ code: "payment_method_unavailable", message: "مش متاح" }));
    const hook = await openPaying();
    act(() => hook.result.current.setPaymentMethod("instapay"));
    listed({ payment_methods: [cash] });
    await order(hook);
    expect(hook.result.current.payment).toEqual(cash);
    expect(hook.result.current.state).toMatchObject({ error: "مش متاح", moneyHelp: true });
  });

  it("keeps the money advice with a refused phone, for the way back from the profile", async () => {
    send.mockResolvedValue(rejected({ message: "رقم الموبايل غلط", fields: ["phone"] }));
    const hook = await openPaying();
    act(() => hook.result.current.setPaymentMethod("instapay"));
    await order(hook);
    hook.unmount();
    expect(open().result.current.state.error).toBe(`رقم الموبايل غلط ${S.foodTransferRefused}`);
  });
});

describe("useCheckout for a guest (backend#372)", () => {
  const guestsMayOrder = (on: boolean) =>
    act(() =>
      __setAppConfigForTest({
        features: { food_browsing: true, food_ordering: false, food_guest_ordering: on },
        dorfsys_api_url: "https://api.dorfsys.test",
      }),
    );
  beforeEach(() => {
    session.clear();
    guestsMayOrder(true);
  });
  afterEach(() => __setAppConfigForTest(null));

  it("places nothing while guests may not order", async () => {
    guestsMayOrder(false);
    const hook = open();
    expect(hook.result.current.guest).toBe(false);
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    expect(send).not.toHaveBeenCalled();
  });

  it("checks the name and phone, saves them tidied, then places the order", async () => {
    send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
    const hook = open();
    expect(hook.result.current.guest).toBe(true);
    act(() => hook.result.current.setAddress("شارع المدرسة"));
    await order(hook);
    expect(hook.result.current.errors).toMatchObject({
      name: S.errorNameRequired,
      phone: S.foodGuestPhoneRequired,
    });
    act(() => hook.result.current.setGuestName("x".repeat(121)));
    await order(hook);
    expect(hook.result.current.errors.name).toBe(S.foodGuestNameTooLong);
    expect(send).not.toHaveBeenCalled();
    act(() => {
      hook.result.current.setGuestName("  منى  أحمد ");
      hook.result.current.setGuestPhone("+20 100 111 2223");
    });
    expect(hook.result.current.errors.phone).toBeNull();
    await order(hook);
    expect(send).toHaveBeenCalledTimes(1);
    expect(checkoutStore.guestContact()).toEqual({ name: "منى أحمد", phone: "01001112223" });
    expect(checkoutStore.lastAddress(GUEST_ID)?.address).toBe("شارع المدرسة");
    expect(events.onPlaced).toHaveBeenCalledWith("trk", "بيتزا حوا");
    // Kept, so they find it again in «طلباتي».
    expect(checkoutStore.guestOrders()).toEqual([
      expect.objectContaining({
        tracking_token: "trk",
        restaurant_name: "بيتزا حوا",
        status: "pending",
        total_cents: 12000,
      }),
    ]);
  });

  it("fills in the last name, phone and address on this device", () => {
    checkoutStore.saveGuestContact({ name: "منى", phone: "01001112223" });
    checkoutStore.saveAddress(GUEST_ID, { address: "شارع المدرسة", lat: null, lng: null });
    expect(open().result.current.state).toMatchObject({
      guestName: "منى",
      guestPhone: "01001112223",
      address: "شارع المدرسة",
    });
  });

  const ready = () => {
    const hook = open();
    act(() => {
      hook.result.current.setAddress("شارع المدرسة");
      hook.result.current.setGuestName("منى");
      hook.result.current.setGuestPhone("01001112223");
    });
    return hook;
  };

  it("orders a pickup with a name and phone but no address, and retries it as the same order", async () => {
    send.mockResolvedValue({ kind: "ambiguous", message: S.foodOrderNetworkError });
    cartStore.updateRestaurant({ ...pizza, order_types: ["delivery", "pickup"] });
    const first = open();
    act(() => first.result.current.setOrderType("pickup"));
    await order(first);
    expect(first.result.current.errors).toMatchObject({ address: null, name: S.errorNameRequired });
    expect(send).not.toHaveBeenCalled();
    act(() => {
      first.result.current.setGuestName("منى");
      first.result.current.setGuestPhone("01001112223");
    });
    await order(first);
    first.unmount();

    send.mockResolvedValue({ kind: "placed", trackingToken: "trk" });
    const later = open();
    expect(later.result.current.orderType).toBe("pickup");
    await order(later);
    expect(send.mock.calls[0][1]).toMatchObject({ order_type: "pickup" });
    expect(send.mock.calls[0][1]).not.toHaveProperty("delivery_address");
    expect(send.mock.calls[1].slice(1)).toEqual(send.mock.calls[0].slice(1));
    expect(checkoutStore.lastType(GUEST_ID)).toBe("pickup");
  });

  it("shows a refused name or phone on its field", async () => {
    send.mockResolvedValueOnce({
      kind: "notSent",
      message: "راجع البيانات",
      code: "validation_failed",
      fieldErrors: { phone: "الرقم غلط" },
    });
    const hook = ready();
    await order(hook);
    expect(hook.result.current.errors.phone).toBe("الرقم غلط");
    expect(hook.result.current.state).toMatchObject({ error: null, jump: { field: "phone" } });
    send.mockResolvedValueOnce(rejected({ fields: ["phone"], message: "رقم الموبايل غلط" }));
    await order(hook);
    expect(hook.result.current.errors.phone).toBe("رقم الموبايل غلط");
    expect(events.onEditPhone).not.toHaveBeenCalled();
  });

  it("says a pending order must be answered first, without a countdown", async () => {
    send.mockResolvedValueOnce(rejected({ code: "rate_limited", message: "استنى", retryAfterSeconds: 60 }));
    const hook = ready();
    await order(hook);
    expect(hook.result.current.state).toMatchObject({
      error: S.foodGuestWaiting,
      guestWaiting: true,
      retryAfterSeconds: null,
    });
    // The daily cap is a long wait: DorfSys's message and the countdown, as for anyone.
    send.mockResolvedValueOnce(rejected({ code: "rate_limited", message: "بكرة", retryAfterSeconds: 36000 }));
    await order(hook);
    expect(hook.result.current.state).toMatchObject({ error: "بكرة", guestWaiting: false, retryAfterSeconds: 36000 });
  });
});
