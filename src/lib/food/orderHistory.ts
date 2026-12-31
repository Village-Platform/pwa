import type { FoodMyOrders, FoodOrder, FoodOrderSummary, FoodRating } from "../../api/types";
import { onUserChange, session } from "../session";
import { checkoutStore } from "./checkoutStore";
import { CODE_NOT_FOUND, claimOrders, myOrders, order as fetchOrder } from "./dorfsys";
import { DELIVERED, isFinal } from "./status";

/*
 * «طلباتي» for whoever uses this browser (Android data/food/FoodOrderHistory.kt, aghour#397). An
 * account's orders come from DorfSys. A guest has no list there (`me/orders` answers 403
 * `sign_in_required`: an install id is no secret), but may open an order by its tracking token. So this
 * device keeps the orders a guest placed, as last known, and asks by its token for each one that is
 * unfinished, or was placed in the last day: DorfSys can undo a delivery marked by mistake, and a guest
 * gets no push that says so (aghour#430).
 *
 * Signing in moves those orders to the account (aghour#434): DorfSys takes their tokens as proof. Until it
 * has answered they stay on this device, and are listed with the account's.
 */

/** Most orders kept for a guest, and the most DorfSys takes in one claim. */
export const MAX_GUEST_ORDERS = 20;
/** DorfSys shows an order for 90 days: an older one could not be opened. */
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
/** How long after it was placed a finished order is still asked for. */
const CAN_BE_UNDONE_MS = 24 * 60 * 60 * 1000;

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

const isRecent = (o: FoodOrderSummary) => Date.parse(o.created_at ?? "") >= Date.now() - CAN_BE_UNDONE_MS;

async function guestOrders(ratings: boolean, recent: boolean): Promise<FoodOrderSummary[]> {
  const saved = tidy(checkoutStore.guestOrders());
  /** The order as DorfSys has it now, or null when it no longer does. No answer: not in here. */
  const answers = new Map<string, FoodOrder | null>();
  await Promise.all(
    saved
      .filter((o) => !isFinal(o.status) || (recent && isRecent(o)) || (ratings && unrated(o)))
      .map(async ({ tracking_token: token, status }) => {
        try {
          answers.set(token, await fetchOrder(token));
        } catch (e) {
          // A finished order stays in the list, whatever DorfSys says to being asked again.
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
 * also find out which of a guest's delivered orders can be rated (one request each; «طلباتي» only). `recent`:
 * also ask about the finished ones of the last day.
 */
export async function orderHistory(
  before?: string | null,
  { ratings = false, recent = false }: { ratings?: boolean; recent?: boolean } = {},
): Promise<FoodMyOrders> {
  if (!session.get().user) return { orders: await guestOrders(ratings, ratings || recent), next_before: null };
  if (before) return myOrders(before);
  // Refused or offline: the orders stay here, and are listed below.
  await claimGuestOrders().catch(() => {});
  return withUnclaimed(await myOrders(before));
}

/** With the guest's orders still waiting to be moved, so they don't look lost. */
function withUnclaimed(page: FoodMyOrders): FoodMyOrders {
  const listed = new Set(page.orders.map((o) => o.tracking_token));
  const waiting = checkoutStore.guestOrders().filter((o) => !listed.has(o.tracking_token));
  if (!waiting.length) return page;
  const placed = (o: FoodOrderSummary) => Date.parse(o.created_at ?? "") || 0;
  return { ...page, orders: [...page.orders, ...waiting].sort((a, b) => placed(b) - placed(a)) };
}

/** One order. One placed here as a guest is moved to the account first: before that DorfSys says `not_found`. */
export async function openOrder(token: string): Promise<FoodOrder> {
  const savedHere = () => checkoutStore.guestOrders().some((o) => o.tracking_token === token);
  if (session.get().user && savedHere()) await claimGuestOrders();
  const now = await fetchOrder(token);
  // A guest's rows are only what this device keeps: the order just read is newer.
  if (!session.get().user && savedHere()) {
    checkoutStore.saveGuestOrders(
      checkoutStore.guestOrders().map((o) => (o.tracking_token === token ? updated(o, now) : o)),
    );
  }
  return now;
}

let claiming: Promise<void> | null = null;

/**
 * Moves the orders placed on this device as a guest to the signed-in account. Runs at sign-in and before the
 * orders are read, so one that failed is tried again. One at a time: whoever asks meanwhile gets the same
 * answer. Rejects with what went wrong.
 */
export function claimGuestOrders(): Promise<void> {
  if (claiming) return claiming;
  if (!session.get().user) return Promise.resolve();
  const sent = tidy(checkoutStore.guestOrders()).map((o) => o.tracking_token);
  if (!sent.length) return Promise.resolve();
  claiming = claimOrders(sent)
    .then(() => {
      // One DorfSys didn't give is another account's or too old: it could never be opened here.
      checkoutStore.saveGuestOrders(checkoutStore.guestOrders().filter((o) => !sent.includes(o.tracking_token)));
    })
    .finally(() => {
      claiming = null;
    });
  return claiming;
}

onUserChange(() => void claimGuestOrders().catch(() => {}));
