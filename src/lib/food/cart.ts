import { useSyncExternalStore } from "react";
import type { FoodOrderType, FoodRestaurant } from "../../api/types";
import type { ChoiceLine } from "./itemChoice";
import { restaurantName } from "./model";
import { DELIVERY, offered } from "./orderType";

/*
 * The food cart (Android data/food/CartStore.kt), kept in localStorage so it is still there after the
 * app is closed. It is not tied to the signed-in user: a guest fills it, signs in to order, and finds it
 * still there (so sign-out does not clear it). One restaurant at a time. Names and prices are a copy
 * of the menu when the line was added, for showing the cart; DorfSys prices the order itself, so the
 * totals here are an estimate.
 */

/** One line: an item with the size and extras picked. The ids are what an order sends. */
export type CartLine = ChoiceLine;

export interface Cart {
  restaurantSlug: string;
  restaurantName: string;
  deliveryFeeCents: number;
  serviceFeeCents: number;
  /** The restaurant's `order_types`; null or missing (an older saved cart): delivery only. */
  orderTypes?: FoodOrderType[] | null;
  restaurantAddress?: string | null;
  lines: CartLine[];
}

export type AddResult = "added" | "full" | { otherRestaurant: string };

/** Most items in one order (DorfSys MaxOnlineOrderItems). */
export const MAX_ITEMS = 30;
const KEY = "aghour.food.cart";

/** The same item with the same choices is one line: adding it again raises the quantity. */
export const lineKey = (l: Pick<CartLine, "menuItemId" | "variantId" | "optionIds">) =>
  `${l.menuItemId}:${l.variantId ?? ""}:${[...l.optionIds].sort((a, b) => a - b).join(",")}`;

export const lineTotalCents = (l: CartLine) => l.unitPriceCents * l.quantity;
export const itemCount = (c: Cart | null) => c?.lines.reduce((n, l) => n + l.quantity, 0) ?? 0;
export const subtotalCents = (c: Cart) => c.lines.reduce((n, l) => n + lineTotalCents(l), 0);
/** The way the order will go, before checkout asks: the only one offered, or null while there is a choice. */
export const onlyType = (c: Cart): FoodOrderType | null => {
  const ways = offered(c.orderTypes);
  return ways.length === 1 ? ways[0] : null;
};
/** With the delivery fee only when the order is for delivery. */
export const totalCents = (c: Cart, type = onlyType(c)) =>
  subtotalCents(c) + (type === DELIVERY ? c.deliveryFeeCents : 0) + c.serviceFeeCents;
/** The size and extras, as one line of text. */
export const lineDetails = (l: CartLine) => [l.variantName, ...l.optionNames].filter(Boolean).join("، ");

const isInt = (v: unknown): v is number => Number.isInteger(v);
const validLine = (l: CartLine) =>
  l &&
  isInt(l.menuItemId) &&
  typeof l.name === "string" &&
  (l.variantId == null || isInt(l.variantId)) &&
  Array.isArray(l.optionIds) &&
  l.optionIds.every(isInt) &&
  Array.isArray(l.optionNames) &&
  isInt(l.unitPriceCents) &&
  isInt(l.quantity) &&
  l.quantity > 0;

/** The saved cart, or null when there is none or it can't be read. */
function read(): Cart | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || "null") as Cart | null;
    if (!c || typeof c.restaurantSlug !== "string" || !Array.isArray(c.lines) || !c.lines.every(validLine)) return null;
    return c.lines.length > 0 ? c : null;
  } catch {
    return null;
  }
}

let cart = read();
/** Menu items DorfSys refused at checkout. In memory only: after a reload, the next attempt says again. */
let flagged: ReadonlySet<number> = new Set();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function write(next: Cart | null) {
  cart = next && next.lines.length > 0 ? next : null;
  try {
    if (cart) localStorage.setItem(KEY, JSON.stringify(cart));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage full or blocked: the cart still works until the page closes.
  }
  emit();
}

/** Keeps the flags of items still in the cart: removing a line is how the user fixes it. */
function pruneFlags(lines: CartLine[]) {
  const left = new Set(lines.map((l) => l.menuItemId));
  flagged = new Set([...flagged].filter((id) => left.has(id)));
}

const withRestaurant = (r: FoodRestaurant, lines: CartLine[]): Cart => ({
  restaurantSlug: r.slug,
  restaurantName: restaurantName(r),
  deliveryFeeCents: r.delivery_fee_cents,
  serviceFeeCents: r.service_fee_cents,
  orderTypes: r.order_types,
  restaurantAddress: r.address,
  lines,
});

export const cartStore = {
  get: () => cart,
  flagged: () => flagged,
  subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),

  /**
   * Adds `line` for `restaurant`. Another restaurant's cart is kept and `{ otherRestaurant }` returned,
   * unless `replace` says the user agreed to empty it.
   */
  add(restaurant: FoodRestaurant, line: CartLine, replace = false): AddResult {
    if (cart && cart.restaurantSlug !== restaurant.slug && !replace) {
      return { otherRestaurant: cart.restaurantName };
    }
    const base = cart?.restaurantSlug === restaurant.slug ? cart.lines : [];
    if (base.length === 0) flagged = new Set();
    if (base.reduce((n, l) => n + l.quantity, 0) + line.quantity > MAX_ITEMS) {
      emit();
      return "full";
    }
    const key = lineKey(line);
    const existing = base.find((l) => lineKey(l) === key);
    const lines = existing
      ? base.map((l) =>
          lineKey(l) === key ? { ...l, quantity: l.quantity + line.quantity, unitPriceCents: line.unitPriceCents } : l,
        )
      : [...base, line];
    write(withRestaurant(restaurant, lines));
    return "added";
  },

  /** The cart becomes exactly `lines` from `restaurant` (ordering a past order again), whatever it held. */
  replace(restaurant: FoodRestaurant, lines: CartLine[]) {
    flagged = new Set();
    write(withRestaurant(restaurant, lines));
  },

  /** New fees or name from the restaurant just opened, if it is the cart's. */
  updateRestaurant(restaurant: FoodRestaurant) {
    if (!cart || cart.restaurantSlug !== restaurant.slug) return;
    const next = withRestaurant(restaurant, cart.lines);
    if (JSON.stringify(next) !== JSON.stringify(cart)) write(next);
  },

  /** Sets a line's quantity (capped so the cart stays at MAX_ITEMS); 0 removes it. */
  setQuantity(key: string, quantity: number) {
    if (!cart) return;
    const others = cart.lines.filter((l) => lineKey(l) !== key).reduce((n, l) => n + l.quantity, 0);
    const capped = Math.max(0, Math.min(quantity, MAX_ITEMS - others));
    const lines = cart.lines.flatMap((l) =>
      lineKey(l) !== key ? [l] : capped === 0 ? [] : [{ ...l, quantity: capped }],
    );
    pruneFlags(lines);
    write({ ...cart, lines });
  },

  clear() {
    flagged = new Set();
    write(null);
  },

  /** Marks the lines of these menu items as refused (`item_unavailable` / `invalid_options`). */
  flag(menuItemIds: number[]) {
    flagged = new Set(menuItemIds);
    emit();
  },
};

// Another tab changed the cart: follow it.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY && e.key !== null) return;
  cart = read();
  if (!cart) flagged = new Set();
  else pruneFlags(cart.lines);
  emit();
});

/** Test helper: start from what is in localStorage now, with no flags. */
export function __reloadCartForTest() {
  cart = read();
  flagged = new Set();
  emit();
}

export const useCart = () => useSyncExternalStore(cartStore.subscribe, cartStore.get);
export const useFlagged = () => useSyncExternalStore(cartStore.subscribe, cartStore.flagged);
