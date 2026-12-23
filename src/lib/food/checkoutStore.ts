import type { FoodOrderRequest, FoodOrderType } from "../../api/types";
import { onUserChange } from "../session";

/*
 * The last delivery address and the order in flight (Android data/food/CheckoutStore.kt).
 *
 * The last address fills in the next checkout. The pending order is the Idempotency-Key and the exact
 * body of an order sent without a clear answer yet: written before the request goes out and removed
 * once DorfSys answers clearly, so a checkout opened later (after Back, after a reload) that sends the
 * same order reuses the key, and DorfSys answers with the first order instead of making a second.
 *
 * Both are personal data: saved with the user id, read back only for that user, and cleared when the
 * user signs out or another account signs in.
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

const K = {
  last: "aghour.food.lastAddress",
  type: "aghour.food.lastOrderType",
  pending: "aghour.food.pendingOrder",
};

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
  clearAll() {
    write(K.last, null);
    write(K.type, null);
    write(K.pending, null);
  },
};

// Signed out or another account: the address and the pending order were the previous user's.
onUserChange((previous) => {
  if (previous != null) checkoutStore.clearAll();
});
