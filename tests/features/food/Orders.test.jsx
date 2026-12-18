import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, cleanup } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { openAt, setFood } from "./fixtures.jsx";

// The list's end: an observer the test can fire.
let seeEnd = () => {};
globalThis.IntersectionObserver = class {
  constructor(cb) {
    this.cb = cb;
  }
  observe() {
    seeEnd = () => {
      this.cb([{ isIntersecting: true }]);
    };
  }
  disconnect() {}
};

const BASE = "https://api.dorfsys.test";
const summary = (token, over = {}) => ({
  tracking_token: token,
  restaurant_slug: "pizza",
  restaurant_name: `مطعم ${token}`,
  status: "pending",
  total_cents: 12000,
  created_at: new Date().toISOString(),
  ...over,
});

/** DorfSys answers the order-list calls in turn; the requested URLs are kept. */
let pages;
let asked;
function serve(...answers) {
  pages = answers;
  asked = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes("/dorfsys/token"))
      return json(201, { data: { token: "jwt", expires_at: new Date(Date.now() + 9e5).toISOString() } });
    if (u.startsWith(`${BASE}/aghour/me/orders`)) {
      asked.push(new URL(u).searchParams.get("before"));
      const next = pages.shift();
      if (!next) throw new Error("unexpected request");
      return typeof next === "function" ? next() : next;
    }
    throw new TypeError("offline");
  });
}

beforeEach(() => {
  invalidateDorfsysToken();
  // Signed in first: the saved config belongs to the caller it was set for.
  session.signIn({ token: "t", user: testUser() });
  setFood({ ordering: true });
});
afterEach(() => {
  // Unmount before resetting the config: setup's cleanup() runs after this hook, and a screen still
  // mounted would react to the reset (e.g. start a fetch that lands in the next test).
  cleanup();
  vi.restoreAllMocks();
  session.clear();
  __setAppConfigForTest(null);
});

describe("My orders", () => {
  it("lists the first page with each status, and opens an order", async () => {
    serve(json(200, { orders: [summary("a"), summary("b", { status: "delivered" })], next_before: null }));
    openAt("/food/orders");
    expect(await screen.findByText("مطعم a")).toBeInTheDocument();
    expect(screen.getByText(S.foodStatus.pending)).toBeInTheDocument();
    expect(screen.getByText(S.foodStatus.delivered)).toBeInTheDocument();
    expect(screen.getAllByText("120 ج.م")).toHaveLength(2);
    fireEvent.click(screen.getByText("مطعم b"));
    expect(screen.getByTestId("where")).toHaveTextContent("/food/orders/b");
  });

  it("says when there are none", async () => {
    serve(json(200, { orders: [], next_before: null }));
    openAt("/food/orders");
    expect(await screen.findByText(S.foodOrdersEmpty)).toBeInTheDocument();
  });

  it("shows the error with a retry when nothing loaded", async () => {
    serve(json(500, { error: { code: "server", message: "عطل" } }), json(200, { orders: [summary("a")] }));
    openAt("/food/orders");
    expect(await screen.findByText("عطل")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByText("مطعم a")).toBeInTheDocument();
  });

  it("loads the next page by cursor and drops duplicates", async () => {
    serve(
      json(200, { orders: [summary("a"), summary("b")], next_before: "2026-12-01T10:00:00Z" }),
      json(200, { orders: [summary("b"), summary("c")], next_before: null }),
    );
    openAt("/food/orders");
    await screen.findByText("مطعم a");
    act(() => seeEnd());
    expect(await screen.findByText("مطعم c")).toBeInTheDocument();
    expect(asked).toEqual([null, "2026-12-01T10:00:00Z"]);
    expect(screen.getAllByText("مطعم b")).toHaveLength(1);
    act(() => seeEnd());
    expect(asked).toHaveLength(2);
  });

  it("does not loop after a failed page: it waits for the retry", async () => {
    serve(
      json(200, { orders: [summary("a")], next_before: "c1" }),
      json(500, { error: { code: "server", message: "عطل" } }),
      json(200, { orders: [summary("z")], next_before: null }),
    );
    openAt("/food/orders");
    await screen.findByText("مطعم a");
    act(() => seeEnd());
    expect(await screen.findByText("عطل")).toBeInTheDocument();
    act(() => seeEnd());
    act(() => seeEnd());
    expect(asked).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByText("مطعم z")).toBeInTheDocument();
    expect(asked).toEqual([null, "c1", "c1"]);
  });

  it("reloads the first page quietly when the page shows again, keeping older pages", async () => {
    serve(
      json(200, { orders: [summary("a")], next_before: "c1" }),
      json(200, { orders: [summary("b")], next_before: "c2" }),
      json(200, { orders: [summary("a", { status: "delivered" })], next_before: "c1" }),
    );
    openAt("/food/orders");
    await screen.findByText("مطعم a");
    act(() => seeEnd());
    await screen.findByText("مطعم b");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(screen.getByText(S.foodStatus.delivered)).toBeInTheDocument());
    expect(screen.getByText("مطعم b")).toBeInTheDocument();
    expect(asked).toEqual([null, "c1", null]);
  });

  it("is for signed-in users only", () => {
    session.clear();
    openAt("/food/orders");
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });
});
