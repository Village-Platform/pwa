import type { FoodOrderRequest, FoodOrderSummary, FoodOrderType, FoodPaymentMethod } from "../../api/types";
import { onUserChange } from "../session";

/*
 * The last delivery address, the order in flight and the form being filled in (Android data/food/CheckoutStore.kt).
 *
 * The last address fills in the next checkout. The pending order is the Idempotency-Key and the exact
 * body of an order sent without a clear answer yet: written before the request goes out and removed
 * once DorfSys answers clearly, so a checkout opened later (after Back, after a reload) that sends the
 * same order reuses the key, and DorfSys answers with the first order instead of making a second.
 *
 * The draft is everything typed in a checkout not placed yet: paying by transfer means leaving for the
 * bank's app, and the page may be reloaded on the way back (pwa#65).
 *
 * All are personal data: saved with the user id, read back only for that user, and cleared when the
 * user signs out or another account signs in. A guest's are saved under GUEST_ID.
 *
 * A guest's name and phone (backend#372) are kept too, to fill in their next checkout and to ask for
 * the guest DorfSys token that reads their orders (./token.ts), and so are the orders they placed, which
 * DorfSys lists for accounts only (./orderHistory.ts).
 */

export interface DeliveryAddress {
  address: string;
  lat: number | null;
  lng: number | null;
}

export interface PendingOrder {
  userId: number;
  slug: string;
  idempotencyKey: string;
  body: FoodOrderRequest;
}

/** What is typed in a checkout of `slug`'s cart, not placed yet. */
export interface CheckoutDraft {
  userId: number;
  slug: string;
  address: string;
  lat: number | null;
  lng: number | null;
  notes: string;
  orderType: FoodOrderType | null;
  method: FoodPaymentMethod | null;
  guestName: string;
  guestPhone: string;
}

const K = {
  last: "aghour.food.lastAddress",
  type: "aghour.food.lastOrderType",
  pending: "aghour.food.pendingOrder",
  draft: "aghour.food.checkoutDraft",
  guest: "aghour.food.guestContact",
  guestOrders: "aghour.food.guestOrders",
  ratingLater: "aghour.food.ratingLater",
  rateBannerDismissed: "aghour.food.rateBannerDismissed",
};

/** The user id a guest's address, order type and pending order are saved under (no account has it). */
export const GUEST_ID = -1;

const MAX_RATING_LATER = 50;

/** What a guest typed at checkout, as sent (lib/food/guestContact.ts normalizes it). */
export interface GuestContact {
  name: string;
  phone: string;
}

function read<T extends { userId: number }>(key: string, userId: number): T | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null") as T | null;
    return v && v.userId === userId ? v : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: nothing is kept, and a retry from this screen still has its key in memory.
  }
}

export const checkoutStore = {
  lastAddress: (userId: number): DeliveryAddress | null =>
    read<{ userId: number; address: DeliveryAddress }>(K.last, userId)?.address ?? null,
  saveAddress: (userId: number, address: DeliveryAddress) => write(K.last, { userId, address }),
  /** Delivery or pickup, as the last order was. */
  lastType: (userId: number): FoodOrderType | null =>
    read<{ userId: number; type: FoodOrderType }>(K.type, userId)?.type ?? null,
  saveType: (userId: number, type: FoodOrderType) => write(K.type, { userId, type }),
  /** The order still waiting for a clear answer, if it is this user's. */
  pending: (userId: number): PendingOrder | null => read<PendingOrder>(K.pending, userId),
  savePending: (order: PendingOrder) => write(K.pending, order),
  clearPending: () => write(K.pending, null),
  /** What this user typed for this restaurant's cart. */
  draft(userId: number, slug: string): CheckoutDraft | null {
    const draft = read<CheckoutDraft>(K.draft, userId);
    return draft?.slug === slug ? draft : null;
  },
  saveDraft: (draft: CheckoutDraft) => write(K.draft, draft),
  clearDraft: () => write(K.draft, null),
  guestContact(): GuestContact | null {
    try {
      const v = JSON.parse(localStorage.getItem(K.guest) || "null");
      return v && typeof v.name === "string" && typeof v.phone === "string" ? { name: v.name, phone: v.phone } : null;
    } catch {
      return null;
    }
  },
  saveGuestContact: (contact: GuestContact) => write(K.guest, contact),
  /** The orders a guest placed on this device, newest first. */
  guestOrders(): FoodOrderSummary[] {
    try {
      const v = JSON.parse(localStorage.getItem(K.guestOrders) || "[]");
      return Array.isArray(v)
        ? v.filter((o) => typeof o?.tracking_token === "string" && typeof o.status === "string")
        : [];
    } catch {
      return [];
    }
  },
  saveGuestOrders: (orders: FoodOrderSummary[]) => write(K.guestOrders, orders.length ? orders : null),
  /** The orders whose rating card was put away with «مش دلوقتي», the newest first. */
  ratingLater(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(K.ratingLater) || "[]");
      return Array.isArray(v) ? v.filter((t) => typeof t === "string") : [];
    } catch {
      return [];
    }
  },
  saveRatingLater: (token: string, later: boolean) => {
    const others = checkoutStore.ratingLater().filter((t) => t !== token);
    const all = (later ? [token, ...others] : others).slice(0, MAX_RATING_LATER);
    write(K.ratingLater, all.length ? all : null);
  },
  /**
   * The delivered orders there were when `userId` closed the rating banner; null: never closed. Kept with
   * the id: a guest who signs in keeps this device's storage, and the account's older orders are new to it.
   */
  rateBannerDismissed(userId: number): string[] | null {
    try {
      const v = JSON.parse(localStorage.getItem(K.rateBannerDismissed) || "null");
      return v?.userId === userId && Array.isArray(v.tokens)
        ? v.tokens.filter((t: unknown) => typeof t === "string")
        : null;
    } catch {
      return null;
    }
  },
  dismissRateBanner: (userId: number, tokens: string[]) =>
    write(K.rateBannerDismissed, { userId, tokens: tokens.slice(0, 100) }),
  /**
   * The next person on this device starts clean. Signing in empties the guest's orders once DorfSys has moved
   * them (./orderHistory.ts), so any still here are unclaimed: this device is the only place that has them,
   * and the guest's name and phone are what opens them.
   */
  clearAll() {
    write(K.last, null);
    write(K.type, null);
    write(K.pending, null);
    write(K.draft, null);
    if (!checkoutStore.guestOrders().length) {
      write(K.guest, null);
      write(K.guestOrders, null);
    }
    write(K.ratingLater, null);
    write(K.rateBannerDismissed, null);
  },
};

// Signed out or another account: the address and the pending order were the previous user's.
onUserChange((previous) => {
  if (previous != null) checkoutStore.clearAll();
});
