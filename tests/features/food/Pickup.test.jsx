import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { cartStore } from "@/lib/food/cart";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { item, openAt, restaurant, setFood } from "./fixtures.jsx";

// Delivery or pickup (pwa#43): what each screen shows for each kind of restaurant and order.
vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const BASE = "https://api.dorfsys.test";
const BOTH = ["delivery", "pickup"];
const line = {
  menuItemId: 1,
  name: "مارجريتا",
  variantId: null,
  variantName: null,
  optionIds: [],
  optionNames: [],
  unitPriceCents: 6000,
  quantity: 2,
};
const order = (over = {}) => ({
  status: "preparing",
  cancel_reason: null,
  restaurant_slug: "pizza",
  created_at: "2026-12-18T10:00:00Z",
  steps: {
    pending: "2026-12-18T10:00:00Z",
    received: null,
    preparing: null,
    ready: null,
    out_for_delivery: null,
    delivered: null,
    cancelled: null,
  },
  items: [],
  subtotal_cents: 12000,
  delivery_fee_cents: 0,
  service_fee_cents: 0,
  total_cents: 12000,
  restaurant_name: "بيتزا حوا",
  restaurant_phone: "+201001234567",
  delivery_address: null,
  order_type: "pickup",
  ...over,
});

function serve({ restaurants = [], orders = {}, mine = [] }) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes("/dorfsys/token"))
      return json(201, { data: { token: "jwt", expires_at: new Date(Date.now() + 9e5).toISOString() } });
    if (u === `${BASE}/aghour/restaurants`) return json(200, { restaurants });
    if (u.endsWith("/menu"))
      return json(200, { restaurant_slug: "pizza", categories: [{ id: 1, name: "بيتزا", items: [item()] }] });
    if (u.startsWith(`${BASE}/aghour/me/orders`)) return json(200, { orders: mine, next_before: null });
    const token = u.split("/aghour/orders/")[1];
    if (orders[token]) return json(200, orders[token]);
    return new Promise(() => {});
  });
}

beforeEach(() => {
  invalidateDorfsysToken();
  __clearDorfsysMemory();
  cartStore.clear();
  session.signIn({ token: "t", user: testUser() });
  setFood({ ordering: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  session.clear();
  __setAppConfigForTest(null);
});

describe("restaurants", () => {
  it("shows the ways each one offers, and ignores a way it doesn't know", async () => {
    serve({
      restaurants: [
        restaurant({ slug: "both", name: "الاتنين", order_types: [...BOTH, "eat_in"] }),
        restaurant({ slug: "pickup", name: "استلام بس", order_types: ["pickup"] }),
        restaurant({ slug: "old", name: "زي زمان" }),
      ],
    });
    openAt("/food");
    const row = async (name) => await screen.findByRole("button", { name: new RegExp(name) });
    expect(await row("الاتنين")).toHaveTextContent(`${S.foodDeliveryFee("10 ج.م")} · ${S.foodOrderType.pickup}`);
    expect(await row("استلام بس")).toHaveTextContent(S.foodOrderType.pickup);
    expect(await row("استلام بس")).not.toHaveTextContent("التوصيل");
    expect(await row("زي زمان")).toHaveTextContent(S.foodDeliveryFee("10 ج.م"));
    expect(await row("زي زمان")).not.toHaveTextContent(S.foodOrderType.pickup);
    expect(screen.getByText(S.foodSubtitlePickup)).toBeInTheDocument();
  });

  it("says nothing of pickup while no restaurant offers it", async () => {
    serve({ restaurants: [restaurant()] });
    openAt("/food");
    await screen.findByText("بيتزا حوا");
    expect(screen.getByText(S.foodSubtitle)).toBeInTheDocument();
  });

  it("can only be browsed when it offers no way this version knows", async () => {
    serve({ restaurants: [restaurant({ order_types: ["eat_in"] })] });
    openAt("/food/restaurants/pizza");
    expect(await screen.findByText(S.foodNoKnownType)).toBeInTheDocument();
    expect(screen.getByText("مارجريتا")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /مارجريتا/ })).toBeNull();
  });
});

describe("cart", () => {
  it("shows the delivery fee as an if, outside the total, while there is a choice", async () => {
    const r = restaurant({ order_types: BOTH });
    serve({ restaurants: [r] });
    cartStore.add(r, line);
    openAt("/food/cart");
    expect(screen.getByText(S.foodDeliveryIf("10 ج.م"))).toBeInTheDocument();
    expect(screen.queryByText("130 ج.م")).toBeNull();
  });

  it("learns that the restaurant now offers pickup, for a cart saved before", async () => {
    serve({ restaurants: [restaurant({ order_types: ["pickup"] })] });
    cartStore.add(restaurant(), line);
    openAt("/food/cart");
    expect(screen.getAllByText("130 ج.م").length).toBe(2);
    await waitFor(() => expect(screen.queryByText("130 ج.م")).toBeNull());
    expect(cartStore.get().orderTypes).toEqual(["pickup"]);
    expect(screen.queryByText(S.foodDelivery)).toBeNull();
  });
});

describe("checkout", () => {
  const openCheckout = (order_types) => {
    cartStore.add(restaurant({ order_types }), line);
    serve({});
    openAt("/food/checkout");
  };

  it("lets the user choose when both are offered: pickup drops the address, the pin and the fee", () => {
    openCheckout(BOTH);
    const [delivery, pickup] = screen.getAllByRole("radio");
    expect(delivery).toBeChecked();
    expect(screen.getByLabelText(S.foodAddress)).toBeInTheDocument();
    expect(screen.getAllByText("130 ج.م").length).toBe(2);
    expect(screen.getByRole("button", { name: S.foodConfirmType.delivery })).toBeInTheDocument();

    fireEvent.click(pickup);
    expect(screen.queryByLabelText(S.foodAddress)).toBeNull();
    expect(screen.queryByText(S.foodPin)).toBeNull();
    expect(screen.queryByText(S.foodDelivery)).toBeNull();
    expect(screen.queryByText("130 ج.م")).toBeNull();
    expect(screen.getByText("أجهور الكبرى")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.foodConfirmType.pickup })).toBeInTheDocument();
  });

  it("shows pickup as chosen where it is the only way", () => {
    openCheckout(["pickup"]);
    const only = screen.getByRole("radio", { name: S.foodOrderType.pickup });
    expect(only).toBeChecked();
    expect(only).toBeDisabled();
    expect(screen.queryByLabelText(S.foodAddress)).toBeNull();
  });

  it.each([[null], [["delivery"]]])("is as before where only delivery is offered (%s)", (types) => {
    openCheckout(types);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByLabelText(S.foodAddress)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.foodConfirmOrder })).toBeInTheDocument();
    expect(screen.getAllByText("130 ج.م").length).toBe(2);
  });
});

describe("a pickup order", () => {
  const restaurants = [restaurant({ order_types: BOTH })];

  it("when ready: where to collect it, a call button, and no delivery step", async () => {
    serve({ restaurants, orders: { trk: order({ status: "ready" }) } });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodHintPickup.ready)).toBeInTheDocument();
    expect(await screen.findByText("أجهور الكبرى")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: S.foodOrderCall })).toHaveAttribute("href", "tel:+201001234567");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(S.foodTrackDetailsShow) }));
    const steps = within(screen.getByRole("list"))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(steps.at(-1)).toBe("اتستلم");
    expect(steps.at(-2)).toContain("جاهز للاستلام");
    expect(screen.queryByText(S.foodStatus.out_for_delivery)).toBeNull();
    expect(screen.queryByText(S.foodDelivery)).toBeNull();
  });

  it("while preparing: when it should be ready, or any minute once that time has passed", async () => {
    const later = new Date(Date.now() + 20 * 60_000).toISOString();
    serve({
      restaurants,
      orders: {
        soon: order({ estimated_ready_at: later }),
        late: order({ estimated_ready_at: "2026-12-18T10:20:00Z" }),
        delivery: order({ order_type: "delivery", estimated_ready_at: later }),
      },
    });
    const { unmount } = openAt("/food/orders/soon");
    expect(await screen.findByText(/^هيجهز حوالي /)).toBeInTheDocument();
    unmount();
    const late = openAt("/food/orders/late");
    expect(await screen.findByText(S.foodReadyAnyMinute)).toBeInTheDocument();
    late.unmount();
    openAt("/food/orders/delivery");
    await screen.findByText(S.foodTrackPreparing);
    expect(screen.queryByText(/^هيجهز حوالي /)).toBeNull();
  });

  it("is told apart from delivery in my orders", async () => {
    const row = (over) => ({
      restaurant_slug: "pizza",
      cancel_reason: null,
      total_cents: 5000,
      created_at: null,
      ...over,
    });
    serve({
      mine: [
        row({ tracking_token: "a", restaurant_name: "أول", status: "ready", order_type: "pickup" }),
        row({ tracking_token: "b", restaurant_name: "تاني", status: "ready", order_type: "delivery" }),
        row({ tracking_token: "c", restaurant_name: "تالت", status: "ready" }),
      ],
    });
    openAt("/food/orders");
    const first = await screen.findByRole("button", { name: /أول/ });
    expect(first).toHaveTextContent(S.foodOrderType.pickup);
    expect(first).toHaveTextContent("جاهز للاستلام");
    expect(screen.getByRole("button", { name: /تاني/ })).toHaveTextContent(S.foodOrderType.delivery);
    expect(screen.getByRole("button", { name: /تالت/ })).not.toHaveTextContent(S.foodOrderType.delivery);
  });
});
