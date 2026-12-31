import type { FoodMyOrders, FoodOrder, FoodOrderSummary, FoodRating } from "../../api/types";
import { session } from "../session";
import { checkoutStore } from "./checkoutStore";
import { CODE_NOT_FOUND, myOrders, order as fetchOrder } from "./dorfsys";
import { DELIVERED, isFinal } from "./status";

/*
 * «طلباتي» for whoever uses this browser (Android data/food/FoodOrderHistory.kt, aghour#397). An
 * account's orders come from DorfSys. A guest has no list there (`me/orders` answers 403
 * `sign_in_required`: an install id is no secret), but may open an order by its tracking token. So this
 * device keeps the orders a guest placed, as last known, and asks for each unfinished one by its token.
 */

/** Most orders kept for a guest. */
export const MAX_GUEST_ORDERS = 20;
/** DorfSys shows an order for 90 days: an older one could not be opened. */
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

function tidy(orders: FoodOrderSummary[]): FoodOrderSummary[] {
  const oldest = Date.now() - RETENTION_MS;
  // A date that can't be read (NaN) is kept.
  return orders.filter((o) => !(Date.parse(o.created_at ?? "") < oldest)).slice(0, MAX_GUEST_ORDERS);
}

/** Keeps the order a guest just placed. The same order answered twice (a retry) stays one. */
export function saveGuestOrder(placed: FoodOrderSummary) {
  const others = checkoutStore.guestOrders().filter((o) => o.tracking_token !== placed.tracking_token);
  checkoutStore.saveGuestOrders(tidy([placed, ...others]));
}

/** A rating just sent, kept with the guest's order (nothing to do for an account's). */
export function saveGuestRating(token: string, rating: FoodRating) {
  const saved = checkoutStore.guestOrders();
  if (!saved.some((o) => o.tracking_token === token)) return;
  checkoutStore.saveGuestOrders(saved.map((o) => (o.tracking_token === token ? { ...o, rating } : o)));
}

const updated = (saved: FoodOrderSummary, now: FoodOrder): FoodOrderSummary => ({
  tracking_token: saved.tracking_token,
  restaurant_slug: now.restaurant_slug || saved.restaurant_slug,
  restaurant_name: now.restaurant_name || saved.restaurant_name,
  status: now.status,
  cancel_reason: now.cancel_reason,
  total_cents: now.total_cents,
  created_at: now.created_at ?? saved.created_at,
  order_type: now.order_type ?? null,
  can_rate: now.can_rate,
  // An answer asked for before the rating was sent must not take it away.
  rating: now.rating ?? saved.rating,
});

/**
 * A finished order that may still be rated: what was saved can't say (a rating switched on since, or
 * an order saved before this version), so it is asked for again while it has no rating.
 */
const unrated = (o: FoodOrderSummary) => o.status === DELIVERED && !o.rating;

async function guestOrders(ratings: boolean): Promise<FoodOrderSummary[]> {
  const saved = tidy(checkoutStore.guestOrders());
  /** The order as DorfSys has it now, or null when it no longer does. No answer: not in here. */
  const answers = new Map<string, FoodOrder | null>();
  await Promise.all(
    saved
      .filter((o) => !isFinal(o.status) || (ratings && unrated(o)))
      .map(async ({ tracking_token: token, status }) => {
        try {
          answers.set(token, await fetchOrder(token));
        } catch (e) {
          // A finished order stays in the list, whatever DorfSys says to the ask about its rating.
          if ((e as { code?: string | null }).code === CODE_NOT_FOUND && !isFinal(status)) answers.set(token, null);
        }
      }),
  );
  // Signed in meanwhile: the answers may be the account's, to whom a guest's order is `not_found`.
  if (session.get().user) return saved;
  // Onto what is stored now, so an order placed or cleared meanwhile stays so.
  const current = tidy(checkoutStore.guestOrders()).flatMap((o) => {
    const now = answers.get(o.tracking_token);
    return now === undefined ? [o] : now === null ? [] : [updated(o, now)];
  });
  checkoutStore.saveGuestOrders(current);
  return current;
}

/**
 * Newest first. A guest's come in one page, and with no network as they were last seen. `ratings`:
 * also find out which of a guest's delivered orders can be rated (one request each; «طلباتي» only).
 */
export async function orderHistory(before?: string | null, { ratings = false } = {}): Promise<FoodMyOrders> {
  if (session.get().user) return myOrders(before);
  return { orders: await guestOrders(ratings), next_before: null };
}
