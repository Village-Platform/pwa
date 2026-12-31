import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { FoodOrder, FoodOrderSummary, FoodTracking } from "@/api/types";
import { ACTIVE_POLL_MS, useActiveFoodOrder } from "@/features/home/homeFood";
import { emitFoodOrderUpdate } from "@/lib/food/orderUpdates";

const api = vi.hoisted(() => ({ orderHistory: vi.fn(), openOrder: vi.fn(), tracking: vi.fn() }));
vi.mock("@/lib/food/orderHistory", () => ({ orderHistory: api.orderHistory, openOrder: api.openOrder }));
vi.mock("@/lib/food/dorfsys", async (orig) => ({ ...(await orig<object>()), tracking: api.tracking }));

const row = (token: string, status: string) =>
  ({ tracking_token: token, status, restaurant_name: `مطعم ${token}`, total_cents: 1 }) as FoodOrderSummary;
const listed = (...orders: FoodOrderSummary[]) => api.orderHistory.mockResolvedValue({ orders, next_before: null });
const opened = (status: string) => api.openOrder.mockResolvedValue({ status, order_type: null } as FoodOrder);
const flush = () => act(async () => {});
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  Object.values(api).forEach((f) => f.mockReset());
});
afterEach(() => vi.useRealTimers());

describe("useActiveFoodOrder", () => {
  it("is the newest order still on its way, with where its driver is", async () => {
    listed(row("a", "delivered"), row("b", "out_for_delivery"), row("c", "pending"));
    opened("out_for_delivery");
    const where = { route: [], distance_m: 5 } as unknown as FoodTracking;
    api.tracking.mockResolvedValue(where);
    const { result } = renderHook(() => useActiveFoodOrder(true, 1));
    await flush();
    expect(result.current).toMatchObject({ token: "b", tracking: where });
    expect(api.openOrder.mock.calls).toEqual([["b"]]);
  });

  it("asks again every 30 s while there is one, and goes once it is finished", async () => {
    listed(row("a", "preparing"));
    opened("preparing");
    const { result } = renderHook(() => useActiveFoodOrder(true, 1));
    await flush();
    expect(api.tracking).not.toHaveBeenCalled();
    // Finished since it was listed.
    opened("delivered");
    await advance(ACTIVE_POLL_MS);
    expect(result.current).toBeNull();
    await advance(ACTIVE_POLL_MS * 3);
    expect(api.orderHistory).toHaveBeenCalledTimes(2);
    // Until a push names an order.
    opened("preparing");
    await act(async () => emitFoodOrderUpdate("a"));
    expect(result.current?.token).toBe("a");
  });

  it("keeps what it showed when an answer fails, and stands the list's row in for an order never read", async () => {
    listed(row("a", "preparing"));
    api.openOrder.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useActiveFoodOrder(true, 1));
    await flush();
    expect(result.current?.order).toMatchObject({ status: "preparing", restaurant_name: "مطعم a" });
    api.orderHistory.mockRejectedValue(new Error("offline"));
    await advance(ACTIVE_POLL_MS);
    expect(result.current?.token).toBe("a");
  });

  it("forgets the last person's order at once", async () => {
    listed(row("a", "preparing"));
    opened("preparing");
    const { result, rerender } = renderHook(({ owner }) => useActiveFoodOrder(true, owner), {
      initialProps: { owner: 1 },
    });
    await flush();
    api.orderHistory.mockReturnValue(new Promise(() => {}));
    rerender({ owner: 2 });
    expect(result.current).toBeNull();
  });
});
