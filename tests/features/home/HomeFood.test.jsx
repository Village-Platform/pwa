import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { Api } from "@/api/endpoints";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { track } from "@/lib/analytics";
import { __reloadCartForTest } from "@/lib/food/cart";
import { myOrders, order } from "@/lib/food/dorfsys";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { testUser } from "../../helpers";
import { mockHomeFetch } from "./mockHome";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/food/dorfsys", async (importOriginal) => ({
  ...(await importOriginal()),
  myOrders: vi.fn(),
  order: vi.fn(),
}));

const URL = "https://api.dorfsys.test";
const SUPPORT = { instapay: "village@instapay", instapay_link: null, vodafone_cash: null, message: null };
const setConfig = (config) => act(() => __setAppConfigForTest(config));
const food = ({ ordering = false, support = null } = {}) =>
  setConfig({ features: { food_browsing: true, food_ordering: ordering }, dorfsys_api_url: URL, support });

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname}</p>;
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

const saveCart = (quantity) => {
  localStorage.setItem(
    "aghour.food.cart",
    JSON.stringify({
      restaurantSlug: "koshary",
      restaurantName: "كشري التحرير",
      deliveryFeeCents: 0,
      serviceFeeCents: 0,
      lines: [
        {
          menuItemId: 1,
          name: "كشري",
          variantId: null,
          variantName: null,
          optionIds: [],
          optionNames: [],
          unitPriceCents: 2000,
          quantity,
        },
      ],
    }),
  );
  __reloadCartForTest();
};

const ORDER = {
  tracking_token: "tok 1",
  restaurant_slug: "pizza",
  restaurant_name: "بيتزا حوا",
  status: "out_for_delivery",
  cancel_reason: null,
  total_cents: 5000,
  created_at: null,
};

beforeEach(() => {
  session.clear();
  localStorage.clear();
  __reloadCartForTest();
  vi.mocked(track).mockClear();
  vi.mocked(myOrders).mockReset().mockResolvedValue({ orders: [], next_before: null });
  vi.mocked(order).mockReset().mockRejectedValue(new Error("offline"));
  __resetEmergencyForTest();
  vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
  mockHomeFetch();
});
afterEach(() => {
  vi.restoreAllMocks();
  setConfig(null);
});

describe("Home food ordering", () => {
  it("is not on Home while food is off", async () => {
    setConfig({ features: {}, dorfsys_api_url: URL });
    open();
    await screen.findByText(S.heyGuest);
    expect(screen.queryByTestId("home-leading-slide")).toBeNull();
    expect(screen.queryByText(S.foodHomeSubtitle)).toBeNull();
  });

  it("is the carousel's first slide even with no banners, and opens the restaurants", async () => {
    food();
    open();
    const slide = await screen.findByTestId("home-leading-slide");
    expect(within(screen.getByRole("region", { name: S.homeBanners })).getAllByTestId(/home-/)[0]).toBe(slide);
    fireEvent.click(within(slide).getByRole("button"));
    expect(track).toHaveBeenCalledWith("food_opened", { entry: "home_card" });
    expect(screen.getByTestId("where")).toHaveTextContent("/food");
  });

  it("shows the cart under the carousel while ordering is on", async () => {
    saveCart(3);
    food({ ordering: true });
    open();
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(S.foodHomeCart("٣", "كشري التحرير")) }));
    expect(track).toHaveBeenCalledWith("food_opened", { entry: "home_cart" });
    expect(screen.getByTestId("where")).toHaveTextContent("/food/cart");
  });

  it("hides the cart strip while ordering is off", async () => {
    saveCart(3);
    food();
    open();
    await screen.findByTestId("home-leading-slide");
    expect(screen.queryByText(/في السلة/)).toBeNull();
  });

  it("shows a signed-in user's order on its way first, and opens it", async () => {
    session.signIn({ token: "t", user: testUser() });
    saveCart(2);
    vi.mocked(myOrders).mockResolvedValue({ orders: [ORDER], next_before: null });
    food({ ordering: true });
    open();
    const strip = await screen.findByRole("button", { name: new RegExp(S.foodDriverOnWayUnnamed) });
    expect(screen.queryByText(/في السلة/)).toBeNull();
    expect(strip).toHaveTextContent("بيتزا حوا");
    fireEvent.click(strip);
    expect(track).toHaveBeenCalledWith("food_opened", { entry: "home_order" });
    expect(screen.getByTestId("where")).toHaveTextContent("/food/orders/tok%201");
  });

  it("never loads orders for a guest", async () => {
    food({ ordering: true });
    open();
    await screen.findByTestId("home-leading-slide");
    expect(myOrders).not.toHaveBeenCalled();
  });
});

describe("Home header", () => {
  it("has the support button beside the bell only while support is on", async () => {
    food();
    const view = open();
    await screen.findByText(S.heyGuest);
    expect(screen.queryByRole("button", { name: S.supportMenu })).toBeNull();
    view.unmount();

    food({ support: SUPPORT });
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.supportMenu }));
    expect(screen.getByTestId("where")).toHaveTextContent("/support");
  });

  it("shows the village until the place is known", async () => {
    open();
    expect(await screen.findByRole("button", { name: S.appName })).toBeInTheDocument();
  });
});
