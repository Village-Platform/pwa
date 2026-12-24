import { useEffect, useRef, useState } from "react";
import type { FoodOrderRequest, FoodOrderType } from "../../api/types";
import { cartStore, totalCents, useCart, type Cart } from "../../lib/food/cart";
import { GUEST_ID, checkoutStore } from "../../lib/food/checkoutStore";
import { useFoodFlags } from "../../lib/food/flags";
import { guestNameProblem, guestPhoneProblem, normalizedGuest } from "../../lib/food/guestContact";
import { placeOrder as sendOrder, type PlaceOrderResult } from "../../lib/food/dorfsys";
import { canonicalBody, newIdempotencyKey, sameBody } from "../../lib/food/idempotency";
import { saveGuestOrder } from "../../lib/food/orderHistory";
import { DELIVERY, pickType } from "../../lib/food/orderType";
import { PENDING } from "../../lib/food/status";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";

/** DorfSys's MaxDeliveryAddressLen, checked here to save a round trip. */
export const MAX_ADDRESS_LENGTH = 500;
const IDEMPOTENCY_KEY_FIELD = "Idempotency-Key";
const PHONE_FIELD = "phone";
const TO_CART = ["item_unavailable", "invalid_options"];
/** A guest's pending-order wait (DorfSys's rate_limited with a short Retry-After, backend#372). */
const GUEST_WAIT_MAX_SECONDS = 60;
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
  /** A guest's name and phone (backend#372), filled in from their last order. */
  guestName: string;
  guestPhone: string;
  guestNameError: string | null;
  guestPhoneError: string | null;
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
 * the order. A guest, while guests may order (backend#372), also types a name and phone: saved on this
 * device before the order goes (the guest DorfSys token is asked for them), and refused ones are shown
 * on their field. `guest` is true then; signed out with guest ordering off, nothing can be placed.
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
  const guestOrdering = useFoodFlags().guestOrdering === true;
  const guest = !user && guestOrdering;
  const liveCart = useCart();
  const [state, setState] = useState<CheckoutState>(() => {
    const ownerId = user ? user.id : GUEST_ID;
    const last = checkoutStore.lastAddress(ownerId);
    const contact = user ? null : checkoutStore.guestContact();
    // An order of this cart still without an answer: start as it was, so sending it again is the same order.
    const pending = checkoutStore.pending(ownerId);
    const pendingType = pending && pending.slug === liveCart?.restaurantSlug ? pending.body.order_type : null;
    return {
      address: last?.address ?? "",
      notes: "",
      wantedType: pendingType ?? checkoutStore.lastType(ownerId),
      lat: last?.lat ?? null,
      lng: last?.lng ?? null,
      addressError: null,
      placing: false,
      error: takeKeptError(user?.id),
      retryAfterSeconds: null,
      locked: false,
      done: false,
      guestName: contact?.name ?? "",
      guestPhone: contact?.phone ?? "",
      guestNameError: null,
      guestPhoneError: null,
    };
  });
  // One key per checkout, for the screen's lifetime (a mutable box: it changes after a refusal).
  const [key] = useState(() => ({ current: newIdempotencyKey() }));
  const latest = useRef({ state, events, user, guest, cart: liveCart });
  useEffect(() => {
    latest.current = { state, events, user, guest, cart: liveCart };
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
        // This device is the only place a guest can find the order again (aghour#397).
        if (userId === GUEST_ID) {
          saveGuestOrder({
            tracking_token: result.trackingToken,
            restaurant_slug: cart.restaurantSlug,
            restaurant_name: cart.restaurantName,
            status: PENDING,
            cancel_reason: null,
            total_cents: totalCents(cart, type),
            created_at: new Date().toISOString(),
            order_type: cart.orderTypes ? type : null,
          });
        }
        checkoutStore.clearPending();
        // Pickup has no address: the last one stays for the next delivery.
        if (type === DELIVERY) checkoutStore.saveAddress(userId, { address, lat: s.lat, lng: s.lng });
        if (cart.orderTypes) checkoutStore.saveType(userId, type);
        cartStore.clear();
        justPlaced = true;
        if (alive.current) ev.onPlaced(result.trackingToken, cart.restaurantName);
        return;
      // Keeps the key and the lock as they were: an earlier attempt may still be out there.
      case "notSent": {
        // The guest token's refusal of a name or phone goes on its field.
        const fields = result.fieldErrors ?? {};
        if (userId === GUEST_ID && (fields.name || fields.phone)) {
          update({
            placing: false,
            guestNameError: fields.name ?? null,
            guestPhoneError: fields.phone ?? null,
          });
          return;
        }
        update({ placing: false, error: result.message });
        return;
      }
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
        const isGuest = userId === GUEST_ID;
        // A guest's one pending order: DorfSys asks them to wait a minute, again and again until the
        // restaurant answers, so say that instead of a countdown.
        const waiting =
          isGuest &&
          result.code === "rate_limited" &&
          result.retryAfterSeconds != null &&
          result.retryAfterSeconds <= GUEST_WAIT_MAX_SECONDS;
        if (toCart) cartStore.flag(result.itemIds);
        if (isGuest && badPhone) {
          // A guest's phone is typed here, not in a profile: shown on the field.
          update({ placing: false, locked: false, guestPhoneError: result.message });
          return;
        }
        update({
          placing: false,
          locked: false,
          // Shown as is, a refused address or account phone included (DorfSys names the field).
          error: toCart ? null : waiting ? S.foodGuestWaiting : result.message,
          retryAfterSeconds: result.code === "rate_limited" && !waiting ? result.retryAfterSeconds : null,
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
    const { state: s, user: u, guest: g, cart } = latest.current;
    if (busy.current || s.placing) return; // a second tap while the first is on its way
    if ((!u && !g) || !cart || cart.lines.length === 0) return;
    const ownerId = u ? u.id : GUEST_ID;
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
    const contact = u ? null : normalizedGuest({ name: s.guestName, phone: s.guestPhone });
    const nameProblem = u ? null : guestNameProblem(s.guestName);
    const guestNameError =
      nameProblem === "nameMissing"
        ? S.errorNameRequired
        : nameProblem === "nameTooLong"
          ? S.foodGuestNameTooLong
          : null;
    const guestPhoneError = !u && guestPhoneProblem(s.guestPhone) ? S.errorPhoneInvalid : null;
    if (addressError || guestNameError || guestPhoneError) {
      update({ addressError, guestNameError, guestPhoneError });
      return;
    }
    // The guest DorfSys token is asked for what is saved here (lib/food/token.ts).
    if (contact) checkoutStore.saveGuestContact(contact);
    const body = orderBody(cart, s, type, address);
    busy.current = true;
    update({ placing: true, error: null, retryAfterSeconds: null });
    try {
      // The same order already sent without an answer: same key, so DorfSys can't make it twice.
      const pending = checkoutStore.pending(ownerId);
      if (pending && pending.slug === cart.restaurantSlug && sameBody(pending.body, body)) {
        key.current = pending.idempotencyKey;
      }
      checkoutStore.savePending({ userId: ownerId, slug: cart.restaurantSlug, idempotencyKey: key.current, body });
      const result = await sendOrder(cart.restaurantSlug, body, key.current);
      onResult(result, cart, ownerId, type, address, s);
    } finally {
      busy.current = false;
    }
  }

  const cart = state.done ? placedCart : liveCart;
  return {
    state,
    user,
    guest,
    cart,
    orderType: pickType(cart?.orderTypes, state.wantedType),
    setOrderType: (wantedType: FoodOrderType) => edit({ wantedType, addressError: null }),
    setAddress: (address: string) => edit({ address, addressError: null }),
    setNotes: (notes: string) => edit({ notes }),
    setGuestName: (guestName: string) => edit({ guestName, guestNameError: null }),
    setGuestPhone: (guestPhone: string) => edit({ guestPhone, guestPhoneError: null }),
    setPin: (lat: number, lng: number) => edit({ lat, lng }),
    clearPin: () => edit({ lat: null, lng: null }),
    placeOrder,
  };
}
