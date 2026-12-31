import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodOrder, FoodOrderSummary } from "@/api/types";
import { checkoutStore } from "@/lib/food/checkoutStore";
import { DorfsysError, claimOrders, myOrders, order as fetchOrder } from "@/lib/food/dorfsys";
import { MAX_GUEST_ORDERS, openOrder, orderHistory, saveGuestOrder } from "@/lib/food/orderHistory";
import { session } from "@/lib/session";
import { testUser } from "../../helpers";

vi.mock("@/lib/food/dorfsys", async (original) => ({
  ...(await original<typeof import("@/lib/food/dorfsys")>()),
  claimOrders: vi.fn(),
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
  vi.mocked(claimOrders).mockReset().mockRejectedValue(new DorfsysError("offline"));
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
      checkoutStore.saveGuestOrders([]);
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

  it("asks again about a finished order of the last day when told to: DorfSys can undo a delivery", async () => {
    saveGuestOrder(summary("old", { status: "delivered", created_at: new Date(Date.now() - 25 * HOUR).toISOString() }));
    saveGuestOrder(summary("undone", { status: "delivered" }));
    vi.mocked(fetchOrder).mockResolvedValue(answer({ status: "ready" }));
    const { orders } = await orderHistory(null, { recent: true });
    expect(vi.mocked(fetchOrder).mock.calls).toEqual([["undone"]]);
    expect(orders.map((o) => o.status)).toEqual(["ready", "delivered"]);
  });

  it("is an empty list when storage is unreadable", () => {
    for (const bad of ["{bad", "{}", '[null, {"status": 1}]']) {
      localStorage.setItem("aghour.food.guestOrders", bad);
      expect(storedTokens()).toEqual([]);
    }
  });
});

describe("signing in with orders placed as a guest (aghour#434)", () => {
  const signIn = () => session.signIn({ token: "t", user: testUser() });
  const accountHas = (...orders: FoodOrderSummary[]) =>
    vi.mocked(myOrders).mockResolvedValue({ orders, next_before: null });

  it("moves them to the account at once, and forgets every one sent", async () => {
    saveGuestOrder(summary("a"));
    saveGuestOrder(summary("b"));
    vi.mocked(claimOrders).mockResolvedValue(["a"]);
    signIn();
    await vi.waitFor(() => expect(storedTokens()).toEqual([]));
    expect(vi.mocked(claimOrders).mock.calls).toEqual([[["b", "a"]]]);
  });

  it("keeps and lists them, newest first, until DorfSys answers, and asks again next time", async () => {
    saveGuestOrder(summary("guest", { created_at: new Date(Date.now() - 2 * HOUR).toISOString() }));
    accountHas(summary("new"), summary("old", { created_at: new Date(Date.now() - 3 * HOUR).toISOString() }));
    signIn();
    expect(await tokens()).toEqual(["new", "guest", "old"]);
    expect(storedTokens()).toEqual(["guest"]);
    vi.mocked(claimOrders).mockResolvedValue(["guest"]);
    accountHas(summary("guest"));
    expect(await tokens()).toEqual(["guest"]);
    expect(storedTokens()).toEqual([]);
  });

  it("claims once for everyone who asks meanwhile", async () => {
    saveGuestOrder(summary("a"));
    let answerClaim = (_: string[]) => {};
    vi.mocked(claimOrders).mockImplementation(() => new Promise((r) => (answerClaim = r)));
    accountHas(summary("a"));
    signIn();
    const listed = tokens();
    vi.mocked(fetchOrder).mockResolvedValue(answer({ status: "ready" }));
    const opened = openOrder("a");
    expect(fetchOrder).not.toHaveBeenCalled();
    answerClaim(["a"]);
    expect(await listed).toEqual(["a"]);
    expect((await opened).status).toBe("ready");
    expect(claimOrders).toHaveBeenCalledTimes(1);
  });

  it("keeps the unclaimed ones, and the contact that opens them, over a sign-out", async () => {
    checkoutStore.saveGuestContact({ name: "منى", phone: "01001112223" });
    saveGuestOrder(summary("a"));
    signIn();
    session.clear();
    expect(storedTokens()).toEqual(["a"]);
    expect(checkoutStore.guestContact()).not.toBeNull();
  });
});

it("keeps a guest's row as new as the order just opened", async () => {
  saveGuestOrder(summary("a"));
  vi.mocked(fetchOrder).mockResolvedValue(answer({ status: "preparing" }));
  await openOrder("a");
  expect(checkoutStore.guestOrders()[0].status).toBe("preparing");
});

it("reads an account's later pages from DorfSys only", async () => {
  saveGuestOrder(summary("guest"));
  session.signIn({ token: "t", user: testUser() });
  const page = { orders: [summary("account")], next_before: "cursor" };
  vi.mocked(myOrders).mockResolvedValue(page);
  expect(await orderHistory("before")).toEqual(page);
  expect(myOrders).toHaveBeenCalledWith("before");
  expect(fetchOrder).not.toHaveBeenCalled();
});
