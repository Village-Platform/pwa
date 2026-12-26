import type { FoodOrder, FoodPaymentMethod, FoodPaymentOption } from "../../api/types";

/*
 * How an order is paid (pwa#65, dorfsys/dorfsys#346): cash on delivery, or a transfer the customer sends
 * straight to the restaurant when ordering. Neither we nor DorfSys hold or check the money: the restaurant
 * says it arrived. The delivery fee is always the driver's, in cash.
 *
 * What a restaurant takes, and where the money goes, always comes from DorfSys; we never save it.
 * A restaurant that sends no `payment_methods` is paid as before, and the order says nothing of it.
 */

/** What this version can pay with, in the order it is shown. */
const KNOWN: readonly FoodPaymentMethod[] = ["cash", "instapay", "vodafone_cash"];

export const toPaymentMethod = (value: unknown): FoodPaymentMethod | null => KNOWN.find((m) => m === value) ?? null;

export const isTransfer = (method: string | null | undefined) => method === "instapay" || method === "vodafone_cash";

/**
 * `payment_methods` as DorfSys sent it, without the methods this version doesn't know and transfers with
 * nowhere to send them. Null when not sent.
 */
export const toPaymentMethods = (value: unknown): FoodPaymentOption[] | null => {
  if (!Array.isArray(value)) return null;
  return KNOWN.flatMap((method): FoodPaymentOption[] => {
    const sent = value.find((o) => o?.method === method);
    if (!sent) return [];
    const to = typeof sent.transfer_to === "string" ? sent.transfer_to.trim() : "";
    if (!isTransfer(method)) return [{ method, transfer_to: null }];
    return to ? [{ method, transfer_to: to }] : [];
  });
};

/** The method checkout is set to: `wanted` where it is offered, else the first one. */
export const pickPayment = (
  options: readonly FoodPaymentOption[] | null | undefined,
  wanted: FoodPaymentMethod | null | undefined,
): FoodPaymentOption | null => options?.find((o) => o.method === wanted) ?? options?.[0] ?? null;

/** A phone as people type it, 01…; an InstaPay address as it is. */
export const transferDestination = (to: string) => (to.startsWith("+20") ? `0${to.slice(3)}` : to);

/** The restaurant said the transfer arrived. */
export const transferArrived = (o: Pick<FoodOrder, "payment_method" | "payment_received_at">) =>
  isTransfer(o.payment_method) && !!o.payment_received_at;
