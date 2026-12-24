import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodOrder, FoodOrderSummary } from "@/api/types";
import { checkoutStore } from "@/lib/food/checkoutStore";
import { DorfsysError, myOrders, order as fetchOrder } from "@/lib/food/dorfsys";
import { MAX_GUEST_ORDERS, orderHistory, saveGuestOrder } from "@/lib/food/orderHistory";
import { session } from "@/lib/session";
import { testUser } from "../../helpers";

vi.mock("@/lib/food/dorfsys", async (original) => ({
  ...(await original<typeof import("@/lib/food/dorfsys")>()),
  myOrders: vi.fn(),
  order: vi.fn(),
}));

const HOUR = 3_600_000;
const summary = (token: string, over: Partial<FoodOrderSummary> = {}): FoodOrderSummary => ({
  tracking_token: token,
  restaurant_slug: "pizza",
  restaurant_name: "بيتزا",
  status: "pending",
  cancel_reason: null,
  total_cents: 9000,
  created_at: new Date(Date.now() - HOUR).toISOString(),
  order_type: null,
  ...over,
});
const answer = (over: Partial<FoodOrder>) => ({ ...summary("x"), ...over }) as unknown as FoodOrder;
const gone = () => new DorfsysError("مش موجود", { status: 404, code: "not_found" });
const tokens = async () => (await orderHistory()).orders.map((o) => o.tracking_token);
const storedTokens = () => checkoutStore.guestOrders().map((o) => o.tracking_token);

beforeEach(() => {
  session.clear();
  localStorage.clear();
  vi.mocked(myOrders).mockReset();
  vi.mocked(fetchOrder).mockReset().mockRejectedValue(new DorfsysError("offline"));
});
afterEach(() => session.clear());

describe("a guest's order history", () => {
  it("keeps the orders placed on this device, newest first, offline too", async () => {
    saveGuestOrder(summary("a"));
    saveGuestOrder(summary("b"));
    saveGuestOrder(summary("b"));
    expect(await tokens()).toEqual(["b", "a"]);
    expect(myOrders).not.toHaveBeenCalled();
  });

  it("asks DorfSys for the unfinished ones only, and keeps what it says", async () => {
    saveGuestOrder(summary("done", { status: "delivered" }));
    saveGuestOrder(summary("a"));
    vi.mocked(fetchOrder).mockResolvedValue(
      answer({ status: "cancelled", cancel_reason: "rejected", total_cents: 9500, restaurant_name: "بيتزا حوا" }),
    );
    const page = await orderHistory();
    expect(vi.mocked(fetchOrder).mock.calls).toEqual([["a"]]);
    expect(page.next_before).toBeNull();
    expect(page.orders[0]).toMatchObject({
      tracking_token: "a",
      status: "cancelled",
      cancel_reason: "rejected",
      total_cents: 9500,
      restaurant_name: "بيتزا حوا",
    });
    expect(checkoutStore.guestOrders()).toEqual(page.orders);
  });

  it("drops an order DorfSys no longer has", async () => {
    saveGuestOrder(summary("gone"));
    saveGuestOrder(summary("kept"));
    vi.mocked(fetchOrder).mockImplementation(async (t) => {
      throw t === "gone" ? gone() : new DorfsysError("offline");
    });
    expect(await tokens()).toEqual(["kept"]);
  });

  it("forgets orders older than DorfSys keeps, and caps the list", async () => {
    saveGuestOrder(
      summary("old", { status: "delivered", created_at: new Date(Date.now() - 91 * 24 * HOUR).toISOString() }),
    );
    expect(await tokens()).toEqual([]);
    for (let i = 0; i < MAX_GUEST_ORDERS + 5; i++) saveGuestOrder(summary(`n${i}`, { status: "delivered" }));
    const listed = await tokens();
    expect(listed).toHaveLength(MAX_GUEST_ORDERS);
    expect(listed[0]).toBe(`n${MAX_GUEST_ORDERS + 4}`);
  });

  it("does not bring back orders cleared while it asked", async () => {
    saveGuestOrder(summary("a"));
    vi.mocked(fetchOrder).mockImplementation(async () => {
      checkoutStore.clearAll();
      return answer({ status: "preparing" });
    });
    expect(await tokens()).toEqual([]);
  });

  // The token then speaks for the account, which has no such order: that is not "gone".
  it("drops nothing when the guest signs in while it asked", async () => {
    saveGuestOrder(summary("a"));
    vi.mocked(fetchOrder).mockImplementation(async () => {
      session.signIn({ token: "t", user: testUser() });
      throw gone();
    });
    await orderHistory();
    expect(storedTokens()).toEqual(["a"]);
  });

  it("is cleared on sign-out, and unreadable storage is an empty list", () => {
    saveGuestOrder(summary("a"));
    session.signIn({ token: "t", user: testUser() });
    session.clear();
    expect(storedTokens()).toEqual([]);
    for (const bad of ["{bad", "{}", '[null, {"status": 1}]']) {
      localStorage.setItem("aghour.food.guestOrders", bad);
      expect(storedTokens()).toEqual([]);
    }
  });
});

it("gives an account its own orders from DorfSys only", async () => {
  saveGuestOrder(summary("guest"));
  session.signIn({ token: "t", user: testUser() });
  const page = { orders: [summary("account")], next_before: "cursor" };
  vi.mocked(myOrders).mockResolvedValue(page);
  expect(await orderHistory("before")).toEqual(page);
  expect(myOrders).toHaveBeenCalledWith("before");
  expect(fetchOrder).not.toHaveBeenCalled();
});
