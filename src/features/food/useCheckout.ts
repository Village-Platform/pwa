import { useEffect, useRef, useState } from "react";
import type { FoodOrderRequest, FoodOrderType, FoodPaymentMethod, FoodPaymentOption } from "../../api/types";
import { orderValue, track } from "../../lib/analytics";
import { useAppConfig } from "../../lib/appConfig";
import { cartStore, totalCents, useCart, type Cart } from "../../lib/food/cart";
import { GUEST_ID, checkoutStore } from "../../lib/food/checkoutStore";
import { useFoodFlags } from "../../lib/food/flags";
import { findProblems, type CheckoutField, type CheckoutForm, type SectionMark } from "../../lib/food/checkoutProblems";
import { normalizedGuest } from "../../lib/food/guestContact";
import { placeOrder as sendOrder, restaurant, type PlaceOrderResult } from "../../lib/food/dorfsys";
import { canonicalBody, newIdempotencyKey, sameBody } from "../../lib/food/idempotency";
import { saveGuestOrder } from "../../lib/food/orderHistory";
import { DELIVERY, pickType } from "../../lib/food/orderType";
import { isTransfer, pickPayment } from "../../lib/food/payment";
import { PENDING } from "../../lib/food/status";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";

const IDEMPOTENCY_KEY_FIELD = "Idempotency-Key";
const PHONE_FIELD = "phone";
/** The restaurant stopped taking the chosen method: show what it takes now. */
const PAYMENT_UNAVAILABLE = "payment_method_unavailable";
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
  /**
   * The ways to pay, asked from DorfSys at each checkout and never saved. Undefined until it answers,
   * null when it sends none (the order then says nothing of payment).
   */
  payments: FoodPaymentOption[] | null | undefined;
  /** The method the user picked; `payment` in the result is the one in force here. */
  wantedMethod: FoodPaymentMethod | null;
  /** The ways to pay came only after the user tapped: ask them to choose. */
  choosePayment: boolean;
  restaurantPhone: string | null;
  /** A transfer order was refused: say what to do if the money was already sent. */
  moneyHelp: boolean;
  /** Refused items of a transfer order: the user goes back to the cart after reading that. */
  reviewCart: boolean;
  lat: number | null;
  lng: number | null;
  /** The user has tapped "order": from then on what is wrong shows, as it is typed. */
  attempted: boolean;
  /** Where the screen goes after a refused tap. `turn` makes each tap a new jump, even to the same field. */
  jump: { field: CheckoutField; turn: number } | null;
  /** A guest already has an order waiting for the restaurant: theirs to follow in «طلباتي». */
  guestWaiting: boolean;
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
  /** The backend's words for a name or phone it refused. */
  nameRefused: string | null;
  phoneRefused: string | null;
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

const formOf = (s: CheckoutState, type: FoodOrderType, guest: boolean): CheckoutForm => ({
  type,
  address: s.address,
  guest,
  guestName: s.guestName,
  guestPhone: s.guestPhone,
  payments: s.payments,
});

/** `food_order_failed`'s reasons, as Android sends them. */
const FAILURE = { notSent: "not_sent", ambiguous: "unclear", rejected: "rejected" } as const;

const orderBody = (
  cart: Cart,
  s: CheckoutState,
  type: FoodOrderType,
  address: string,
  method: FoodPaymentMethod | undefined,
): FoodOrderRequest =>
  canonicalBody({
    // A DorfSys that doesn't send `order_types` doesn't know the field.
    order_type: cart.orderTypes ? type : undefined,
    delivery_address: address,
    delivery_lat: s.lat,
    delivery_lng: s.lng,
    notes: s.notes.trim(),
    payment_method: method,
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
 *
 * **Paying by transfer (pwa#65)** means leaving for the bank's app before tapping: what is typed is saved
 * as it is typed, and a refusal says what to do about money already sent.
 */
export function useCheckout(events: CheckoutEvents) {
  const { user } = useSession();
  const guestOrdering = useFoodFlags().guestOrdering === true;
  const guest = !user && guestOrdering;
  const liveCart = useCart();
  const configured = useAppConfig() != null;
  const [state, setState] = useState<CheckoutState>(() => {
    const ownerId = user ? user.id : GUEST_ID;
    const last = checkoutStore.lastAddress(ownerId);
    const contact = user ? null : checkoutStore.guestContact();
    const draft = liveCart ? checkoutStore.draft(ownerId, liveCart.restaurantSlug) : null;
    // An order of this cart still without an answer: start as it was, so sending it again is the same order.
    const saved = checkoutStore.pending(ownerId);
    const pending = saved && saved.slug === liveCart?.restaurantSlug ? saved.body : null;
    const place = draft ?? last;
    return {
      address: place?.address ?? "",
      notes: draft?.notes ?? "",
      wantedType: pending?.order_type ?? draft?.orderType ?? checkoutStore.lastType(ownerId),
      payments: undefined,
      wantedMethod: pending?.payment_method ?? draft?.method ?? null,
      choosePayment: false,
      restaurantPhone: null,
      moneyHelp: false,
      reviewCart: false,
      lat: place?.lat ?? null,
      lng: place?.lng ?? null,
      attempted: false,
      jump: null,
      guestWaiting: false,
      placing: false,
      error: takeKeptError(user?.id),
      retryAfterSeconds: null,
      locked: false,
      done: false,
      guestName: draft?.guestName || contact?.name || "",
      guestPhone: draft?.guestPhone || contact?.phone || "",
      nameRefused: null,
      phoneRefused: null,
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
  const jumpTo = (field: CheckoutField) => ({
    jump: { field, turn: (latest.current.state.jump?.turn ?? 0) + 1 },
  });
  /** Edits are ignored while the form is locked or an order is on its way. */
  const edit = (change: Partial<CheckoutState>) => {
    const s = latest.current.state;
    if (s.locked || s.placing) return;
    update(change);
    saveDraft();
  };
  const saveDraft = () => {
    const { state: s, user: u, cart } = latest.current;
    if (!cart || s.done) return;
    checkoutStore.saveDraft({
      userId: u ? u.id : GUEST_ID,
      slug: cart.restaurantSlug,
      address: s.address,
      lat: s.lat,
      lng: s.lng,
      notes: s.notes,
      orderType: s.wantedType,
      method: s.wantedMethod,
      guestName: s.guestName,
      guestPhone: s.guestPhone,
    });
  };

  /**
   * What the restaurant takes, and where the money goes: DorfSys's answer now, past every cache, because
   * money goes there. The fees too: the amount to transfer is worked out from them. Resolves to null once
   * it answered, else to why it didn't.
   */
  const loadPayments = async (slug: string): Promise<string | null> => {
    try {
      const loaded = await restaurant(slug, true);
      if (loaded.offline) return S.networkError;
      // A retry must send the same order, whatever the restaurant changed since.
      if (!alive.current || latest.current.state.locked) return null;
      cartStore.updateRestaurant(loaded.data);
      update({ payments: loaded.data.payment_methods, restaurantPhone: loaded.data.contact_phone });
      return null;
    } catch (e) {
      return (e instanceof Error && e.message) || S.genericError;
    }
  };
  const slug = liveCart?.restaurantSlug;
  useEffect(() => {
    // A failure is said when the user places the order, which asks again.
    if (slug && configured) loadPayments(slug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, configured]);
  // Once per checkout, for whoever may place the order.
  const begun = useRef(false);
  const mayPlace = !!user || guest;
  useEffect(() => {
    if (begun.current || !mayPlace || !liveCart) return;
    begun.current = true;
    const total = totalCents(liveCart, pickType(liveCart.orderTypes, latest.current.state.wantedType));
    track("begin_checkout", { ...orderValue(liveCart.restaurantSlug, total), guest: !user });
  }, [mayPlace, liveCart, user]);

  const onResult = (
    result: PlaceOrderResult,
    cart: Cart,
    userId: number,
    type: FoodOrderType,
    address: string,
    s: CheckoutState,
    method: FoodPaymentMethod | undefined,
  ) => {
    const ev = latest.current.events;
    // The money may be on its way already.
    const transfer = isTransfer(method);
    if (result.kind !== "placed") {
      track("food_order_failed", {
        restaurant_slug: cart.restaurantSlug,
        reason: FAILURE[result.kind],
        code: (result.kind !== "ambiguous" && result.code) || undefined,
      });
    }
    switch (result.kind) {
      case "placed":
        // Never the tracking token: it opens the order. The money is the restaurant's: this is order value.
        track("purchase", {
          ...orderValue(cart.restaurantSlug, totalCents(cart, type)),
          order_type: type,
          guest: userId === GUEST_ID,
        });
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
        checkoutStore.clearDraft();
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
            nameRefused: fields.name ?? null,
            phoneRefused: fields.phone ?? null,
            ...jumpTo(fields.name ? "name" : "phone"),
          });
          return;
        }
        // With a code, our backend said no (ordering was switched off, say).
        update({ placing: false, error: result.message, moneyHelp: transfer && result.code != null });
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
        if (result.code === PAYMENT_UNAVAILABLE) loadPayments(cart.restaurantSlug);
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
          update({
            placing: false,
            locked: false,
            phoneRefused: result.message,
            moneyHelp: transfer,
            ...jumpTo("phone"),
          });
          return;
        }
        update({
          placing: false,
          locked: false,
          // Shown as is, a refused address or account phone included (DorfSys names the field).
          error: toCart && !transfer ? null : waiting ? S.foodGuestWaiting : result.message,
          guestWaiting: waiting,
          retryAfterSeconds: result.code === "rate_limited" && !waiting ? result.retryAfterSeconds : null,
          moneyHelp: transfer,
          reviewCart: toCart && transfer,
        });
        if (!alive.current) return;
        if (toCart) {
          // A transfer order stays here, to say what to do about the money first.
          if (!transfer) ev.onBackToCart();
        } else if (badPhone) {
          keepError(userId, transfer ? `${result.message} ${S.foodTransferRefused}` : result.message);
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
    // Checked here, before anything is sent: show what is missing and go to it.
    const [first] = findProblems(formOf(s, type, !u));
    if (first) {
      update({ attempted: true, error: null, guestWaiting: false, ...jumpTo(first.field) });
      return;
    }
    const contact = u ? null : normalizedGuest({ name: s.guestName, phone: s.guestPhone });
    // The guest DorfSys token is asked for what is saved here (lib/food/token.ts).
    if (contact) checkoutStore.saveGuestContact(contact);
    busy.current = true;
    update({
      placing: true,
      error: null,
      retryAfterSeconds: null,
      choosePayment: false,
      guestWaiting: false,
      moneyHelp: false,
      reviewCart: false,
    });
    try {
      if (s.payments === undefined) {
        const error = await loadPayments(cart.restaurantSlug);
        // Methods the user hasn't seen: they choose first, and tap again.
        const loaded = latest.current.state.payments;
        if (error || loaded) {
          update({
            placing: false,
            attempted: true,
            error,
            choosePayment: !error && !!loaded?.length,
            ...(error ? null : jumpTo("payment")),
          });
          return;
        }
      }
      const { payments, wantedMethod } = latest.current.state;
      const method = pickPayment(payments, wantedMethod)?.method;
      const body = orderBody(cart, s, type, address, method);
      // The same order already sent without an answer: same key, so DorfSys can't make it twice.
      const pending = checkoutStore.pending(ownerId);
      if (pending && pending.slug === cart.restaurantSlug && sameBody(pending.body, body)) {
        key.current = pending.idempotencyKey;
      }
      checkoutStore.savePending({ userId: ownerId, slug: cart.restaurantSlug, idempotencyKey: key.current, body });
      const result = await sendOrder(cart.restaurantSlug, body, key.current);
      onResult(result, cart, ownerId, type, address, s, method);
    } finally {
      busy.current = false;
    }
  }

  const cart = state.done ? placedCart : liveCart;
  const orderType = pickType(cart?.orderTypes, state.wantedType);
  // The driver takes the delivery fee in cash, so the transfer is the total without it.
  const deliveryCashCents = cart && orderType === DELIVERY ? cart.deliveryFeeCents : 0;
  const form = formOf(state, orderType, !user);
  const missing = findProblems(form);
  const problems = state.attempted ? missing : [];
  const messageOf = (field: CheckoutField) => problems.find((p) => p.field === field)?.message ?? null;
  const errors: Record<CheckoutField, string | null> = {
    address: messageOf("address"),
    name: messageOf("name") ?? state.nameRefused,
    phone: messageOf("phone") ?? state.phoneRefused,
    payment: messageOf("payment"),
  };
  return {
    state,
    errors,
    /** What still stops the order, once it was tried. */
    problems,
    showFirstProblem: () => problems[0] && update(jumpTo(problems[0].field)),
    /** The state of a section holding `fields`: wrong only after a try, done as soon as it is right. */
    mark: (...fields: CheckoutField[]): SectionMark =>
      fields.some((f) => errors[f] != null)
        ? "wrong"
        : missing.some((p) => fields.includes(p.field))
          ? "plain"
          : "done",
    user,
    guest,
    cart,
    orderType,
    payment: pickPayment(state.payments, state.wantedMethod),
    transferCents: cart ? totalCents(cart, orderType) - deliveryCashCents : 0,
    deliveryCashCents,
    setPaymentMethod: (wantedMethod: FoodPaymentMethod) => edit({ wantedMethod, choosePayment: false }),
    reviewCart: () => latest.current.events.onBackToCart(),
    setOrderType: (wantedType: FoodOrderType) => edit({ wantedType }),
    setAddress: (address: string) => edit({ address }),
    setNotes: (notes: string) => edit({ notes }),
    setGuestName: (guestName: string) => edit({ guestName, nameRefused: null }),
    setGuestPhone: (guestPhone: string) => edit({ guestPhone, phoneRefused: null }),
    setPin: (lat: number, lng: number) => edit({ lat, lng }),
    clearPin: () => edit({ lat: null, lng: null }),
    placeOrder,
  };
}
