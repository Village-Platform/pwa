import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ApiError } from "@/api/client";
import type { FoodOrder, FoodTracking } from "@/api/types";
import { emitFoodOrderUpdate } from "@/lib/food/orderUpdates";
import { POLL_MS, TRACK_MS, useOrderWatch } from "@/features/food/useOrderWatch";

const api = vi.hoisted(() => ({ order: vi.fn(), tracking: vi.fn(), cancelOrder: vi.fn() }));
vi.mock("@/lib/food/dorfsys", async (orig) => ({ ...(await orig<object>()), ...api }));

const anOrder = (status: string, over: Partial<FoodOrder> = {}): FoodOrder => ({
  status,
  cancel_reason: null,
  restaurant_slug: "pizza",
  created_at: null,
  steps: {},
  items: [],
  subtotal_cents: 0,
  delivery_fee_cents: 0,
  service_fee_cents: 0,
  total_cents: 0,
  restaurant_name: "بيتزا",
  restaurant_phone: null,
  delivery_address: null,
  delivery_lat: null,
  delivery_lng: null,
  order_type: null,
  estimated_ready_at: null,
  payment_method: null,
  transfer_to: null,
  transfer_cents: 0,
  payment_received_at: null,
  cash_due_cents: 0,
  restaurant: null,
  estimated_arrival: null,
  ...over,
});
const fix = (lat: number): FoodTracking => ({
  status: "out_for_delivery",
  driver: { first_name: "محمود" },
  position: { lat, lng: 31, recorded_at: null },
  distance_m: 300,
  route: [],
  route_distance_m: null,
  estimated_arrival: null,
});
const notFound = () => new ApiError("مش موجود", { status: 404, code: "not_found" });

let visibility: DocumentVisibilityState = "visible";
const setVisible = (v: boolean) =>
  act(() => {
    visibility = v ? "visible" : "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
  });
const flush = () => act(async () => {});
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  api.order.mockReset();
  api.tracking.mockReset();
  api.cancelOrder.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useOrderWatch", () => {
  it("fetches at once, then every 20 s, and stops once delivered", async () => {
    api.order.mockResolvedValueOnce(anOrder("preparing")).mockResolvedValue(anOrder("delivered"));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    expect(result.current.order?.status).toBe("preparing");
    expect(api.order).toHaveBeenCalledTimes(1);
    await advance(POLL_MS - 1);
    expect(api.order).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(result.current.order?.status).toBe("delivered");
    await advance(POLL_MS * 3);
    expect(api.order).toHaveBeenCalledTimes(2);
  });

  it("polls again when a delivery marked by mistake is undone (aghour#430)", async () => {
    api.order.mockResolvedValueOnce(anOrder("delivered")).mockResolvedValue(anOrder("ready"));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    await advance(POLL_MS * 2);
    expect(api.order).toHaveBeenCalledTimes(1);
    await act(() => result.current.refresh());
    expect(result.current.order?.status).toBe("ready");
    await advance(POLL_MS);
    expect(api.order).toHaveBeenCalledTimes(3);
  });

  it("does not poll while hidden, and fetches at once when shown again", async () => {
    api.order.mockResolvedValue(anOrder("pending"));
    renderHook(() => useOrderWatch("trk"));
    await flush();
    setVisible(false);
    await advance(POLL_MS * 3);
    expect(api.order).toHaveBeenCalledTimes(1);
    setVisible(true);
    await flush();
    expect(api.order).toHaveBeenCalledTimes(2);
  });

  it("refreshes on a push for this order, even when final", async () => {
    api.order.mockResolvedValue(anOrder("delivered"));
    renderHook(() => useOrderWatch("trk"));
    await flush();
    act(() => emitFoodOrderUpdate("other"));
    await flush();
    expect(api.order).toHaveBeenCalledTimes(1);
    act(() => emitFoodOrderUpdate("trk"));
    await flush();
    expect(api.order).toHaveBeenCalledTimes(2);
  });

  it("lets a push wait for a request in flight, then asks again", async () => {
    let answer!: (o: FoodOrder) => void;
    api.order.mockReturnValueOnce(new Promise((r) => (answer = r))).mockResolvedValue(anOrder("received"));
    const { result } = renderHook(() => useOrderWatch("trk"));
    act(() => emitFoodOrderUpdate("trk"));
    expect(api.order).toHaveBeenCalledTimes(1);
    await act(async () => answer(anOrder("pending")));
    await flush();
    expect(api.order).toHaveBeenCalledTimes(2);
    expect(result.current.order?.status).toBe("received");
  });

  it("keeps the order on screen when a poll fails", async () => {
    api.order.mockResolvedValueOnce(anOrder("pending")).mockRejectedValue(new ApiError("النت", { status: 0 }));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    await advance(POLL_MS);
    expect(result.current.order?.status).toBe("pending");
    expect(result.current.error).toBeNull();
  });

  it("shows the error when nothing has loaded, and retries", async () => {
    const err = new ApiError("النت", { status: 0 });
    api.order.mockRejectedValueOnce(err).mockResolvedValue(anOrder("pending"));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    expect(result.current.error).toBe(err);
    act(() => result.current.retry());
    await flush();
    expect(result.current.order?.status).toBe("pending");
  });

  it("stops at not found", async () => {
    api.order.mockRejectedValue(notFound());
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    expect(result.current.notFound).toBe(true);
    await advance(POLL_MS * 2);
    expect(api.order).toHaveBeenCalledTimes(1);
  });

  it("tracks the driver every 15 s only while out for delivery, greying a lost fix", async () => {
    api.order.mockResolvedValue(anOrder("out_for_delivery"));
    api.tracking
      .mockResolvedValueOnce(fix(30))
      .mockResolvedValueOnce({ ...fix(0), position: null })
      .mockResolvedValue(fix(30.5));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    await flush();
    expect(api.tracking).toHaveBeenCalledTimes(1);
    expect(result.current.driverPosition?.lat).toBe(30);
    expect(result.current.stale).toBe(false);
    await advance(TRACK_MS);
    expect(api.tracking).toHaveBeenCalledTimes(2);
    expect(result.current.driverPosition?.lat).toBe(30);
    expect(result.current.stale).toBe(true);
    await advance(TRACK_MS);
    expect(result.current.driverPosition?.lat).toBe(30.5);
    expect(result.current.stale).toBe(false);
  });

  it("refetches the order on a tracking 404, and forgets the driver once delivered", async () => {
    api.order.mockResolvedValueOnce(anOrder("out_for_delivery")).mockResolvedValue(anOrder("delivered"));
    api.tracking.mockResolvedValueOnce(fix(30)).mockRejectedValue(notFound());
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    await flush();
    expect(result.current.tracking).not.toBeNull();
    await advance(TRACK_MS);
    expect(api.order).toHaveBeenCalledTimes(2);
    expect(result.current.order?.status).toBe("delivered");
    expect(result.current.tracking).toBeNull();
    expect(result.current.driverPosition).toBeNull();
    await advance(TRACK_MS * 3);
    expect(api.tracking).toHaveBeenCalledTimes(2);
  });

  it("never tracks an order that is not out for delivery", async () => {
    api.order.mockResolvedValue(anOrder("ready"));
    renderHook(() => useOrderWatch("trk"));
    await flush();
    await advance(TRACK_MS * 2);
    expect(api.tracking).not.toHaveBeenCalled();
  });

  it("cancels, showing the returned order", async () => {
    api.order.mockResolvedValue(anOrder("pending"));
    api.cancelOrder.mockResolvedValue(anOrder("cancelled", { cancel_reason: "customer_cancelled" }));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    await act(() => result.current.cancel());
    expect(result.current.order?.status).toBe("cancelled");
    expect(result.current.cancelling).toBe(false);
  });

  it("says when the restaurant got there first, and refetches", async () => {
    api.order.mockResolvedValueOnce(anOrder("pending")).mockResolvedValue(anOrder("received"));
    api.cancelOrder.mockRejectedValue(new ApiError("x", { status: 409, code: "not_cancellable" }));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    await act(() => result.current.cancel());
    await flush();
    expect(result.current.message).toBe("المطعم أكد الطلب خلاص، فمينفعش يتلغي من هنا. اتصل بالمطعم.");
    expect(result.current.order?.status).toBe("received");
  });

  it("shows DorfSys's message for another cancel failure", async () => {
    api.order.mockResolvedValue(anOrder("pending"));
    api.cancelOrder.mockRejectedValue(new ApiError("المطعم مش متاح", { status: 503 }));
    const { result } = renderHook(() => useOrderWatch("trk"));
    await flush();
    await act(() => result.current.cancel());
    expect(result.current.message).toBe("المطعم مش متاح");
    expect(api.order).toHaveBeenCalledTimes(1);
  });
});
