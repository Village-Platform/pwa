import type { Tone } from "../format";
import { S } from "../strings";

// How an order status reads and looks (Android ui/food/FoodOrderStatusUi.kt and FoodOrderStatus).
// Statuses stay strings: one DorfSys adds later reads as a neutral "order status", never a crash.

export const PENDING = "pending";
export const OUT_FOR_DELIVERY = "out_for_delivery";
export const DELIVERED = "delivered";
export const CANCELLED = "cancelled";

/** The happy path in timeline order; `cancelled` is a branch off it, not a step. */
export const STEPS: readonly string[] = [PENDING, "received", "preparing", "ready", OUT_FOR_DELIVERY, DELIVERED];

/** DorfSys cancels a `pending` order the restaurant has not answered after this long (`expired`). */
export const PENDING_EXPIRY_SECONDS = 10 * 60;

/**
 * Seconds the restaurant still has to answer a pending order, by this device's clock: an estimate,
 * kept inside the window so a wrong clock shows at most all of it, or zero. Null without a start time.
 */
export function pendingSecondsLeft(createdAt: string | null | undefined, now = Date.now()): number | null {
  const start = createdAt ? Date.parse(createdAt) : NaN;
  if (Number.isNaN(start)) return null;
  const left = Math.ceil((start + PENDING_EXPIRY_SECONDS * 1000 - now) / 1000);
  return Math.max(0, Math.min(left, PENDING_EXPIRY_SECONDS));
}

/** Nothing changes after these two, so polling stops. */
export const isFinal = (status: string) => status === DELIVERED || status === CANCELLED;

export const statusLabel = (status: string) =>
  Object.hasOwn(S.foodStatus, status) ? S.foodStatus[status] : S.foodStatusUnknown;

/** Gold = waiting on the restaurant, green = on its way, brand = done. Cancelled is grey, not red: it is not an error. */
export function statusTone(status: string): Tone {
  if (status === PENDING) return "gold";
  if (["received", "preparing", "ready", OUT_FOR_DELIVERY].includes(status)) return "green";
  if (status === DELIVERED) return "brand";
  return "gray";
}

/** One line under the status. Cancelled and unknown statuses have none: cancelled uses cancelReasonText. */
export const statusHint = (status: string): string | null =>
  Object.hasOwn(S.foodHint, status) ? S.foodHint[status] : null;

/** Why an order was cancelled; a reason DorfSys adds later falls back to the generic sentence. */
export const cancelReasonText = (reason: string | null | undefined) =>
  reason && Object.hasOwn(S.foodCancelReason, reason) ? S.foodCancelReason[reason] : S.foodCancelGeneric;

/** The status card's hint: the cancel reason for a cancelled order, else the status's own line. */
export const orderHint = (order: { status: string; cancel_reason: string | null }) =>
  order.status === CANCELLED ? cancelReasonText(order.cancel_reason) : statusHint(order.status);

/**
 * The status card's icon and its colour class: gold while waiting on the restaurant, brand on its way,
 * ok when delivered, muted when cancelled (never red).
 */
export function statusIcon(status: string): { icon: string; className: string } {
  switch (status) {
    case PENDING:
      return { icon: "hourglass", className: "text-gold" };
    case OUT_FOR_DELIVERY:
      return { icon: "delivery", className: "text-brand" };
    case DELIVERED:
      return { icon: "checkCircleOutline", className: "text-ok" };
    case CANCELLED:
      return { icon: "cancel", className: "text-muted" };
    default:
      return { icon: "restaurant", className: "text-brand" };
  }
}
