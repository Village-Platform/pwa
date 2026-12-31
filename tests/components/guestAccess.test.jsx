import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { cartStore } from "@/lib/food/cart";
import { checkoutStore } from "@/lib/food/checkoutStore";
import { saveGuestOrder } from "@/lib/food/orderHistory";
import { session } from "@/lib/session";
import { __setStoriesForTest } from "@/lib/stories/store";
import { S } from "@/lib/strings";
import { openAt, restaurant, setFood } from "../features/food/fixtures.jsx";
import { feedOf, group, story } from "../features/stories/fixtures";

// Guests view everything and may order food; every other action asks them to sign in (backend#372).
// The backend sends them food_ordering: false, which is for accounts, with food_guest_ordering: true.

let fetchSpy;
beforeEach(() => {
  session.clear();
  cartStore.clear();
  checkoutStore.clearAll();
  __setStoriesForTest(null);
  // Nothing answers: an open screen only starts loading.
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
  // News pages by scrolling; jsdom has no IntersectionObserver.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  session.clear();
  __setAppConfigForTest(null);
});

const where = () => screen.getByTestId("where");

const VIEWS = [
  "/",
  "/explore",
  "/news",
  "/news/1",
  "/market",
  "/market/1",
  "/market/wanted",
  "/firms/1",
  "/users/1",
  "/emergency",
  "/notifications",
  "/support",
  "/guide",
  "/account",
  "/stories/1",
  "/food",
  "/food/restaurants/pizza",
  "/food/cart",
  "/food/orders",
];
/** Closed to guests who may not order. */
const ORDERING = ["/food/cart", "/food/orders"];
const ACTIONS = [
  "/firms/new",
  "/firms/1/edit",
  "/articles/new",
  "/articles/1/edit",
  "/market/new",
  "/market/1/edit",
  "/market/wanted/new",
  "/stories/new",
  "/favorites",
  "/my-firms",
  "/my-articles",
  "/my-listings",
  "/settings",
  "/edit-profile",
];

describe.each([true, false])("guest access, guest ordering %s", (guests) => {
  // Without guest ordering the cart and the orders are closed, as before.
  it.each(VIEWS.filter((p) => guests || !ORDERING.includes(p)))("lets a guest view %s", (path) => {
    setFood({ guests });
    openAt(path);
    expect(where()).toHaveTextContent(new RegExp(`^${path}$`));
  });

  it.each(ACTIONS)("asks a guest to sign in on %s", (path) => {
    setFood({ guests });
    openAt(path);
    expect(where()).toHaveTextContent(/^\/login$/);
  });
});

describe("a guest who may order", () => {
  it("gets the whole Home, with their cart on it", async () => {
    setFood({ guests: true });
    session.setGuestToken("guest");
    cartStore.add(restaurant(), {
      menuItemId: 1,
      name: "مارجريتا",
      variantId: null,
      variantName: null,
      optionIds: [],
      optionNames: [],
      unitPriceCents: 5500,
      quantity: 2,
    });
    openAt("/");
    const called = () => fetchSpy.mock.calls.map(([url]) => new URL(String(url)).pathname.split("/").pop());
    await waitFor(() => expect(called()).toEqual(expect.arrayContaining(["home", "home_banners"])));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(S.foodHomeOpenCart) }));
    expect(where()).toHaveTextContent(/^\/food\/cart$/);
  });

  const placed = (over = {}) =>
    saveGuestOrder({
      tracking_token: "trk",
      restaurant_slug: "pizza",
      restaurant_name: "بيتزا حوا",
      status: "pending",
      cancel_reason: null,
      total_cents: 12000,
      created_at: new Date().toISOString(),
      order_type: null,
      ...over,
    });

  it("gets back to their order from Home", async () => {
    fetchSpy.mockRejectedValue(new TypeError("offline"));
    placed();
    setFood({ guests: true });
    openAt("/");
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(S.foodTrackPending) }));
    expect(where()).toHaveTextContent("/food/orders/trk");
  });

  it("gets back to their order from حسابي, and signs in to order it again", async () => {
    fetchSpy.mockRejectedValue(new TypeError("offline"));
    placed({ status: "delivered" });
    setFood({ guests: true });
    openAt("/account");
    fireEvent.click(screen.getByRole("button", { name: S.foodMyOrders }));
    expect(where()).toHaveTextContent(/^\/food\/orders$/);
    expect(await screen.findByText("بيتزا حوا")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.foodReorder }));
    expect(where()).toHaveTextContent(/^\/login$/);
  });

  it("loses «طلباتي» in حسابي when guests may not order", () => {
    setFood();
    openAt("/account");
    expect(screen.queryByRole("button", { name: S.foodMyOrders })).toBeNull();
  });

  it("opens a story from Home", async () => {
    const feed = feedOf([group(12, "منى", [story(1)])]);
    session.setGuestToken("guest");
    fetchSpy.mockImplementation((url) =>
      String(url).includes("/stories") ? Promise.resolve(Response.json(feed)) : new Promise(() => {}),
    );
    setFood({ guests: true });
    openAt("/");
    fireEvent.click(await screen.findByRole("button", { name: S.storyOfNew("منى") }));
    expect(where()).toHaveTextContent("/stories/12");
  });

  it("reaches the cart from the restaurants", () => {
    setFood({ guests: true });
    openAt("/food");
    fireEvent.click(screen.getByRole("button", { name: S.foodCartDescription(0) }));
    expect(where()).toHaveTextContent("/food/cart");
  });

  it("is told in حسابي that browsing needs no account", () => {
    setFood({ guests: true });
    openAt("/account");
    expect(screen.getByText(S.benefitFree)).toBeInTheDocument();
  });
});
