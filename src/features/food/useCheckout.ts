import { useEffect, useRef, useState } from "react";
import type { FoodOrderRequest, FoodOrderType } from "../../api/types";
import { cartStore, useCart, type Cart } from "../../lib/food/cart";
import { checkoutStore } from "../../lib/food/checkoutStore";
import { placeOrder as sendOrder, type PlaceOrderResult } from "../../lib/food/dorfsys";
import { canonicalBody, newIdempotencyKey, sameBody } from "../../lib/food/idempotency";
import { DELIVERY, pickType } from "../../lib/food/orderType";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";

/** DorfSys's MaxDeliveryAddressLen, checked here to save a round trip. */
export const MAX_ADDRESS_LENGTH = 500;
const IDEMPOTENCY_KEY_FIELD = "Idempotency-Key";
const PHONE_FIELD = "phone";
const TO_CART = ["item_unavailable", "invalid_options"];
/** The refused-phone error, kept while the user fixes the phone in the profile editor. */
const KEPT_ERROR = "aghour.food.checkoutError";

export interface CheckoutState {
  address: string;
  notes: string;
  /** The way the user picked; `orderType` in the result is the one in force here. */
  wantedType: FoodOrderType | null;
  lat: number | null;
  lng: number | null;
  addressError: string | null;
  placing: boolean;
  /** DorfSys's (or the backend's) message, shown as is. */
  error: string | null;
  /** "Try again in …", from `Retry-After`. */
  retryAfterSeconds: number | null;
  /**
   * The last attempt had no clear answer, so an order may exist: the form is read-only and the
   * button resends the same body under the same key.
   */
  locked: boolean;
  /** Placed: the screen is on its way out, so the emptied cart is not shown on it. */
  done: boolean;
}

export interface CheckoutEvents {
  onPlaced: (trackingToken: string, restaurantName: string) => void;
  /** DorfSys refused some items: back to the cart, where their lines are marked. */
  onBackToCart: () => void;
  /** DorfSys refused the account's phone: it comes from the profile, so the user fixes it there (#94). */
  onEditPhone: () => void;
}

// The cart screen leaves for the restaurants when it is opened right after a placement (Back from the
// order screen), as Android's order screen replaces cart and checkout in history.
let justPlaced = false;
export const wasJustPlaced = () => justPlaced;
export const forgetJustPlaced = () => {
  justPlaced = false;
};

function takeKeptError(userId: number | undefined): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEPT_ERROR) || "null");
    sessionStorage.removeItem(KEPT_ERROR);
    return kept && kept.userId === userId && typeof kept.error === "string" ? kept.error : null;
  } catch {
    return null;
  }
}

function keepError(userId: number, error: string) {
  try {
    sessionStorage.setItem(KEPT_ERROR, JSON.stringify({ userId, error }));
  } catch {}
}

const orderBody = (cart: Cart, s: CheckoutState, type: FoodOrderType, address: string): FoodOrderRequest =>
  canonicalBody({
    // A DorfSys that doesn't send `order_types` doesn't know the field.
    order_type: cart.orderTypes ? type : undefined,
    delivery_address: address,
    delivery_lat: s.lat,
    delivery_lng: s.lng,
    notes: s.notes.trim(),
    items: cart.lines.map((l) => ({
      menu_item_id: l.menuItemId,
      quantity: l.quantity,
      variant_id: l.variantId,
      option_ids: l.optionIds,
    })),
  });

/**
 * Checkout (Android CheckoutViewModel, #82 and #94): the address, an optional pin, notes, and placing
 * the order.
 *
 * **One order, however many taps or retries.** A checkout has one Idempotency-Key. Before a request
 * leaves, the key and the exact body are written to the checkout store (write-ahead), and removed once
 * DorfSys answers clearly:
 * - placed: the cart is emptied and the order screen opens;
 * - refused (a 4xx, so no order exists): a new key, and the user may change anything;
 * - no clear answer (network, 5xx): the same key, and the form is locked so the retry sends the same
 *   body. A checkout opened later with the same body (after Back, after a reload) finds the record and
 *   reuses the key; DorfSys then answers with the first order.
 */
export function useCheckout(events: CheckoutEvents) {
  const { user } = useSession();
  const liveCart = useCart();
  const [state, setState] = useState<CheckoutState>(() => {
    const last = user ? checkoutStore.lastAddress(user.id) : null;
    // An order of this cart still without an answer: start as it was, so sending it again is the same order.
    const pending = user ? checkoutStore.pending(user.id) : null;
    const pendingType = pending && pending.slug === liveCart?.restaurantSlug ? pending.body.order_type : null;
    return {
      address: last?.address ?? "",
      notes: "",
      wantedType: pendingType ?? (user ? checkoutStore.lastType(user.id) : null),
      lat: last?.lat ?? null,
      lng: last?.lng ?? null,
      addressError: null,
      placing: false,
      error: takeKeptError(user?.id),
      retryAfterSeconds: null,
      locked: false,
      done: false,
    };
  });
  // One key per checkout, for the screen's lifetime (a mutable box: it changes after a refusal).
  const [key] = useState(() => ({ current: newIdempotencyKey() }));
  const latest = useRef({ state, events, user, cart: liveCart });
  useEffect(() => {
    latest.current = { state, events, user, cart: liveCart };
  });
  const busy = useRef(false);
  const [placedCart, setPlacedCart] = useState<Cart | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const update = (change: Partial<CheckoutState>) => {
    latest.current.state = { ...latest.current.state, ...change };
    setState((s) => ({ ...s, ...change }));
  };
  /** Edits are ignored while the form is locked or an order is on its way. */
  const edit = (change: Partial<CheckoutState>) => {
    const s = latest.current.state;
    if (s.locked || s.placing) return;
    update(change);
  };

  const onResult = (
    result: PlaceOrderResult,
    cart: Cart,
    userId: number,
    type: FoodOrderType,
    address: string,
    s: CheckoutState,
  ) => {
    const ev = latest.current.events;
    switch (result.kind) {
      case "placed":
        update({ placing: false, locked: false, done: true });
        setPlacedCart(cart);
        checkoutStore.clearPending();
        // Pickup has no address: the last one stays for the next delivery.
        if (type === DELIVERY) checkoutStore.saveAddress(userId, { address, lat: s.lat, lng: s.lng });
        if (cart.orderTypes) checkoutStore.saveType(userId, type);
        cartStore.clear();
        justPlaced = true;
        if (alive.current) ev.onPlaced(result.trackingToken, cart.restaurantName);
        return;
      // Keeps the key and the lock as they were: an earlier attempt may still be out there.
      case "notSent":
        update({ placing: false, error: result.message });
        return;
      case "ambiguous":
        update({ placing: false, locked: true, error: result.message });
        return;
      case "rejected": {
        if (result.fields.includes(IDEMPOTENCY_KEY_FIELD)) {
          // DorfSys already holds an order under this key with another body: one exists. Keep the
          // key (a new one would place a second) and say what DorfSys says.
          update({ placing: false, locked: true, error: result.message });
          return;
        }
        // No order was made: the next attempt is a new one.
        checkoutStore.clearPending();
        key.current = newIdempotencyKey();
        const toCart = result.code != null && TO_CART.includes(result.code);
        const badPhone = result.code === "invalid_request" && result.fields.includes(PHONE_FIELD);
        if (toCart) cartStore.flag(result.itemIds);
        update({
          placing: false,
          locked: false,
          // Shown as is, a refused address or account phone included (DorfSys names the field).
          error: toCart ? null : result.message,
          retryAfterSeconds: result.code === "rate_limited" ? result.retryAfterSeconds : null,
        });
        if (!alive.current) return;
        if (toCart) ev.onBackToCart();
        else if (badPhone) {
          keepError(userId, result.message);
          ev.onEditPhone();
        }
      }
    }
  };

  async function placeOrder() {
    const { state: s, user: u, cart } = latest.current;
    if (busy.current || s.placing) return; // a second tap while the first is on its way
    if (!u || !cart || cart.lines.length === 0) return;
    const type = pickType(cart.orderTypes, s.wantedType);
    const address = s.address.trim();
    const addressError =
      type !== DELIVERY
        ? null
        : !address
          ? S.foodAddressRequired
          : address.length > MAX_ADDRESS_LENGTH
            ? S.foodAddressTooLong
            : null;
    if (addressError) {
      update({ addressError });
      return;
    }
    const body = orderBody(cart, s, type, address);
    busy.current = true;
    update({ placing: true, error: null, retryAfterSeconds: null });
    try {
      // The same order already sent without an answer: same key, so DorfSys can't make it twice.
      const pending = checkoutStore.pending(u.id);
      if (pending && pending.slug === cart.restaurantSlug && sameBody(pending.body, body)) {
        key.current = pending.idempotencyKey;
      }
      checkoutStore.savePending({ userId: u.id, slug: cart.restaurantSlug, idempotencyKey: key.current, body });
      const result = await sendOrder(cart.restaurantSlug, body, key.current);
      onResult(result, cart, u.id, type, address, s);
    } finally {
      busy.current = false;
    }
  }

  const cart = state.done ? placedCart : liveCart;
  return {
    state,
    user,
    cart,
    orderType: pickType(cart?.orderTypes, state.wantedType),
    setOrderType: (wantedType: FoodOrderType) => edit({ wantedType, addressError: null }),
    setAddress: (address: string) => edit({ address, addressError: null }),
    setNotes: (notes: string) => edit({ notes }),
    setPin: (lat: number, lng: number) => edit({ lat, lng }),
    clearPin: () => edit({ lat: null, lng: null }),
    placeOrder,
  };
}
