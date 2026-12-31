import { useEffect, useState } from "react";
import type { FoodArrival, FoodOrder, FoodPosition, FoodTracking } from "../../api/types";
import { distanceText } from "../../lib/food/format";
import { PICKUP } from "../../lib/food/orderType";
import {
  CANCELLED,
  DELIVERED,
  OUT_FOR_DELIVERY,
  PENDING,
  PREPARING,
  cancelReasonText,
  reachedAt,
  statusHint,
  statusLabel,
} from "../../lib/food/status";
import { arrivalOf } from "../../lib/food/tracking";
import { arabicDigits, clockTime } from "../../lib/format";
import { S } from "../../lib/strings";

// What an order's own screen and Home say about it (Android FoodOrderScreen.kt).

/** `clockTime` in Arabic digits, as these sentences write it. */
export const arabicClock = (iso: string | null | undefined) => arabicDigits(clockTime(iso));

/** Renders again just after `at` (epoch ms), so what depends on the time is right between two answers. */
function useRenderAt(at: number | null) {
  const [, setPassed] = useState(0);
  useEffect(() => {
    if (at == null || Number.isNaN(at)) return;
    const wait = at - Date.now();
    // setTimeout can't hold more than about 24 days; nothing here is that far.
    if (wait < 0 || wait > 2 ** 31 - 1000) return;
    const timer = setTimeout(() => setPassed(at), wait + 500);
    return () => clearTimeout(timer);
  }, [at]);
}

/** The arrival time while there is one; asked again when its window ends, not only when an answer comes. */
export function useArrival(order: FoodOrder, tracking: FoodTracking | null): FoodArrival | null {
  const arrival = arrivalOf(order, tracking);
  useRenderAt(arrival ? Date.parse(arrival.to) : null);
  return arrival;
}

/** When a pickup order being prepared should be ready, as the restaurant last said; null when unknown. */
export function useReadyEstimate(order: FoodOrder): string | null {
  const said = order.order_type === PICKUP && order.status === PREPARING ? order.estimated_ready_at : null;
  const at = said ? Date.parse(said) : NaN;
  useRenderAt(Number.isNaN(at) ? null : at);
  if (Number.isNaN(at)) return null;
  return at > Date.now() ? S.foodReadyAt(arabicClock(said)) : S.foodReadyAnyMinute;
}

/** What is happening now, in a few words. */
export function statusTitle(order: FoodOrder, tracking: FoodTracking | null): string {
  switch (order.status) {
    case PENDING:
      return S.foodTrackPending;
    case PREPARING:
      return S.foodTrackPreparing;
    case "ready":
      return S.foodTrackReady;
    case OUT_FOR_DELIVERY: {
      const driver = tracking?.driver?.first_name?.trim();
      return driver ? S.foodDriverOnWay(driver) : S.foodDriverOnWayUnnamed;
    }
    case DELIVERED:
      return S.foodTrackDelivered;
    default:
      return statusLabel(order.status, order.order_type);
  }
}

interface Watched {
  tracking: FoodTracking | null;
  driverPosition: FoodPosition | null;
  stale: boolean;
}

/** One line under the title; null when something else on the screen already says it. */
export function statusLine(order: FoodOrder, { tracking, driverPosition, stale }: Watched): string | null {
  const pickup = order.order_type === PICKUP;
  switch (order.status) {
    case PENDING:
      return null; // the countdown says it
    case CANCELLED:
      return cancelReasonText(order.cancel_reason);
    case DELIVERED: {
      const at = reachedAt(order, DELIVERED);
      return at ? (pickup ? S.foodTrackCollectedAt : S.foodTrackDeliveredAt)(arabicClock(at)) : null;
    }
    case PREPARING:
      return pickup ? statusHint(order.status, order.order_type) : S.foodTrackPreparingHint;
    case OUT_FOR_DELIVERY: {
      if (!driverPosition) return statusHint(order.status, order.order_type);
      if (stale) return null; // the notice says it
      // Along the streets when DorfSys knows the way: the straight line sounds nearer than it is.
      const meters = tracking?.route_distance_m ?? tracking?.distance_m;
      return meters == null ? null : distanceText(meters);
    }
    default:
      return statusHint(order.status, order.order_type);
  }
}
