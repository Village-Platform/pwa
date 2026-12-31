import { useEffect, useState } from "react";
import { myOrders, order as fetchOrder } from "../../lib/food/dorfsys";
import { orderHistory } from "../../lib/food/orderHistory";
import { awaitsRating } from "../../lib/food/rating";
import { DELIVERED } from "../../lib/food/status";

/**
 * Whether «طلباتي» gets a dot: an order is waiting for its rating. An account's first page counts all of
 * them; a guest's saved orders are looked at, and DorfSys is asked about one (the newest), so the dot
 * goes when rating is off. Quiet: no answer, no dot.
 */
async function somethingToRate(guest: boolean): Promise<boolean> {
  if (!guest) return ((await myOrders()).to_rate_count ?? 0) > 0;
  const { orders } = await orderHistory();
  const unrated = orders.filter((o) => o.status === DELIVERED && !o.rating);
  const candidate = unrated.find(awaitsRating) ?? unrated[0];
  return candidate != null && awaitsRating(await fetchOrder(candidate.tracking_token));
}

/** `userId` null is a guest. `enabled`: «طلباتي» is offered at all. */
export function useToRateDot(enabled: boolean, userId: number | null) {
  const [dot, setDot] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    somethingToRate(userId == null).then(
      (found) => alive && setDot(found),
      () => {},
    );
    return () => {
      alive = false;
      setDot(false);
    };
  }, [enabled, userId]);
  return dot;
}
