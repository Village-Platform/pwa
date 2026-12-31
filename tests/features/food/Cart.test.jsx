import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { cartStore } from "@/lib/food/cart";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { openAt, restaurant, setFood } from "./fixtures.jsx";

const line = (over = {}) => ({
  menuItemId: 1,
  name: "مارجريتا",
  variantId: 20,
  variantName: "كبير",
  optionIds: [70],
  optionNames: ["جبنة زيادة"],
  unitPriceCents: 6000,
  quantity: 2,
  ...over,
});

beforeEach(() => {
  setFood({ ordering: true });
  cartStore.clear();
  session.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  session.clear();
  __setAppConfigForTest(null);
});

describe("Cart", () => {
  it("says when it is empty", () => {
    openAt("/food/cart");
    expect(screen.getByText(S.foodCartEmpty)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.foodClearCart })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: S.foodBrowseRestaurants }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/food$/);
  });

  it("shows how a line's total is made and goes back to the menu for more", () => {
    cartStore.add(restaurant(), line());
    openAt("/food/cart");
    expect(screen.getByText(S.foodUnitTimes("60 ج.م", "٢"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.foodAddMore }));
    expect(screen.getByTestId("where")).toHaveTextContent("/food/restaurants/pizza");
  });

  it("is closed when ordering is off for this user", () => {
    setFood({ ordering: false });
    openAt("/food/cart");
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/food$/);
  });

  it("lists the lines and totals, and sends a guest to sign in, then to checkout", () => {
    cartStore.add(restaurant(), line());
    openAt("/food/cart");
    expect(screen.getByText(S.foodCartFrom("بيتزا حوا"))).toBeInTheDocument();
    expect(screen.getByText("كبير، جبنة زيادة")).toBeInTheDocument();
    expect(screen.getAllByText("120 ج.م").length).toBeGreaterThan(0);
    expect(screen.getAllByText("130 ج.م").length).toBe(2); // + 10 delivery, in the totals and beside the button
    fireEvent.click(screen.getByRole("button", { name: S.foodSignInToOrder }));
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });

  it("goes to checkout when signed in", () => {
    session.signIn({ token: "t", user: testUser() });
    cartStore.add(restaurant(), line());
    openAt("/food/cart");
    fireEvent.click(screen.getByRole("button", { name: S.foodGoToCheckout }));
    expect(screen.getByTestId("where")).toHaveTextContent("/food/checkout");
  });

  it("takes a guest to checkout while guests may order (backend#372)", () => {
    setFood({ guests: true });
    cartStore.add(restaurant(), line());
    openAt("/food/cart");
    fireEvent.click(screen.getByRole("button", { name: S.foodGoToCheckout }));
    expect(screen.getByTestId("where")).toHaveTextContent("/food/checkout");
    expect(screen.getByLabelText(S.foodGuestName)).toBeInTheDocument();
    expect(screen.getByLabelText(S.foodGuestPhone)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.foodGuestSignIn }));
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });

  it("marks refused lines and waits until they are removed", () => {
    session.signIn({ token: "t", user: testUser() });
    cartStore.add(restaurant(), line());
    cartStore.add(restaurant(), line({ menuItemId: 2, name: "كنافة", variantId: null, optionIds: [] }));
    cartStore.flag([1]);
    openAt("/food/cart");
    expect(screen.getByRole("alert")).toHaveTextContent(S.foodItemsRefused);
    expect(screen.getByText(S.foodLineUnavailable)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.foodGoToCheckout })).toBeDisabled();
    const decrease = screen.getAllByRole("button", { name: S.foodDecrease })[0];
    fireEvent.click(decrease);
    fireEvent.click(decrease);
    expect(screen.queryByText(S.foodLineUnavailable)).toBeNull();
    expect(screen.getByRole("button", { name: S.foodGoToCheckout })).toBeEnabled();
  });

  it("empties the cart after asking", () => {
    cartStore.add(restaurant(), line());
    openAt("/food/cart");
    fireEvent.click(screen.getByRole("button", { name: S.foodClearCart }));
    const dialog = screen.getByRole("dialog", { name: S.foodClearCart });
    fireEvent.click(within(dialog).getByRole("button", { name: S.foodClearCart }));
    expect(cartStore.get()).toBeNull();
    expect(screen.getByText(S.foodCartEmpty)).toBeInTheDocument();
  });
});

/** Mocked servers: our backend (app config, the DorfSys token) and DorfSys's answer to the order. */
const serve = (order) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes("/app_config"))
      return json(200, {
        data: { features: { food_browsing: true, food_ordering: true }, dorfsys_api_url: "https://api.dorfsys.test" },
      });
    if (u.includes("/dorfsys/token"))
      return json(201, { data: { token: "jwt", expires_at: new Date(Date.now() + 9e5).toISOString() } });
    if (u.startsWith("https://api.dorfsys.test/aghour/restaurants/pizza/orders")) return order();
    if (u === "https://api.dorfsys.test/aghour/restaurants") return json(200, { restaurants: [restaurant()] });
    throw new TypeError("offline");
  });

describe("Checkout", () => {
  beforeEach(() => invalidateDorfsysToken());

  it("sends a guest to sign in", () => {
    cartStore.add(restaurant(), line());
    openAt("/food/checkout");
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });

  it("goes back to the cart when the user signs out on it", () => {
    session.signIn({ token: "t", user: testUser() });
    cartStore.add(restaurant(), line());
    openAt("/food/checkout");
    act(() => session.clear());
    expect(screen.getByTestId("where")).toHaveTextContent("/food/cart");
  });

  it("shows the account and places the order, then opens the order screen", async () => {
    session.signIn({ token: "t", user: testUser({ name: "علي", phone: "01012345678" }) });
    cartStore.add(restaurant(), line());
    serve(() => json(201, { tracking_token: "trk", status_url: "x" }));
    const { unmount } = openAt("/food/checkout");
    expect(screen.getByText("علي")).toBeInTheDocument();
    expect(screen.getByText("01012345678")).toBeInTheDocument();
    const place = screen.getByRole("button", { name: S.foodConfirmOrder });
    fireEvent.click(place);
    expect(screen.getByText(S.foodAddressRequired)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(S.foodAddressHint), { target: { value: "شارع المدرسة" } });
    fireEvent.click(place);
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/food/orders/trk"));
    // The order screen is titled with the restaurant until the order loads.
    expect(screen.getByRole("heading", { name: "بيتزا حوا" })).toBeInTheDocument();
    expect(cartStore.get()).toBeNull();
    unmount();
    // Back from the order screen lands on the emptied cart once: it leaves for the restaurants.
    const back = openAt("/food/cart");
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/food$/);
    back.unmount();
    openAt("/food/cart");
    expect(screen.getByText(S.foodCartEmpty)).toBeInTheDocument();
  });

  it("shows DorfSys's refusal with Retry-After in words", async () => {
    session.signIn({ token: "t", user: testUser() });
    cartStore.add(restaurant(), line());
    serve(() => {
      const res = json(429, { error: { code: "rate_limited", message: "طلبات كتير." } });
      res.headers.set("Retry-After", "120");
      return res;
    });
    openAt("/food/checkout");
    fireEvent.change(screen.getByPlaceholderText(S.foodAddressHint), { target: { value: "شارع المدرسة" } });
    fireEvent.click(screen.getByRole("button", { name: S.foodConfirmOrder }));
    expect(await screen.findByRole("alert")).toHaveTextContent(`طلبات كتير. ${S.foodRetryAfterMinutes(2)}`);
  });

  it("says the cart is gone", () => {
    session.signIn({ token: "t", user: testUser() });
    openAt("/food/checkout");
    expect(screen.getByText(S.foodCartGone)).toBeInTheDocument();
  });
});
