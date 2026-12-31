import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { cartStore } from "@/lib/food/cart";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { item, openAt, restaurant, setFood } from "./fixtures.jsx";

// Cash, InstaPay or Vodafone Cash (pwa#65): what checkout, the order and the menu show.
vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const BASE = "https://api.dorfsys.test";
const CASH = { method: "cash", transfer_to: null };
const INSTAPAY = { method: "instapay", transfer_to: "abuali@instapay" };
const VODAFONE = { method: "vodafone_cash", transfer_to: "+201000000001" };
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

function serve({ shop = restaurant(), order = null }) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes("/dorfsys/token"))
      return json(201, { data: { token: "jwt", expires_at: new Date(Date.now() + 9e5).toISOString() } });
    if (u === `${BASE}/aghour/restaurants`) return json(200, { restaurants: [shop] });
    if (u.endsWith("/menu"))
      return json(200, { restaurant_slug: "pizza", categories: [{ id: 1, name: "بيتزا", items: [item()] }] });
    if (order && u === `${BASE}/aghour/orders/trk`) return json(200, order);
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
  delete navigator.clipboard;
});

describe("checkout", () => {
  const openCheckout = (over) => {
    const shop = restaurant(over);
    cartStore.add(shop, line);
    serve({ shop });
    openAt("/food/checkout");
  };

  it("shows both amounts and where to send the money once a transfer is picked", async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openCheckout({ payment_methods: [CASH, INSTAPAY, VODAFONE, { method: "card" }] });
    expect(await screen.findByRole("radio", { name: S.foodPayment.cash })).toBeChecked();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.queryByText(S.foodTransferAmount)).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: S.foodPayment.instapay }));
    expect(screen.getByText("abuali@instapay")).toBeInTheDocument();
    expect(screen.getByText(S.foodTransferAmount).parentElement).toHaveTextContent("120 ج.م");
    expect(screen.getByText(S.foodTransferDriverCash).parentElement).toHaveTextContent("10 ج.م");

    fireEvent.click(screen.getByRole("radio", { name: S.foodPayment.vodafone_cash }));
    fireEvent.click(screen.getByRole("button", { name: S.supportCopyAccount }));
    expect(writeText).toHaveBeenCalledWith("01000000001");
    expect(await screen.findByText(S.supportCopied)).toBeInTheDocument();
  });

  it("doesn't claim a copy the browser blocked", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("blocked"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openCheckout({ payment_methods: [INSTAPAY] });
    const only = await screen.findByRole("radio", { name: S.foodPayment.instapay });
    expect(only).toBeChecked();
    expect(only).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: S.supportCopyAccount }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(screen.queryByText(S.supportCopied)).toBeNull();
    expect(screen.getByText("abuali@instapay")).toHaveClass("select-all");
  });

  it("is as before for a restaurant that sends no methods", async () => {
    openCheckout({});
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(screen.queryByText(S.foodPaymentTitle)).toBeNull();
  });
});

describe("menu", () => {
  it("can only be browsed when no method is known", async () => {
    serve({ shop: restaurant({ payment_methods: [{ method: "card" }] }) });
    openAt("/food/restaurants/pizza");
    expect(await screen.findByText(S.foodNoKnownType)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /مارجريتا/ })).toBeNull();
  });
});

describe("order", () => {
  const show = async (over) => {
    serve({
      order: {
        status: "preparing",
        cancel_reason: null,
        restaurant_slug: "pizza",
        created_at: "2026-12-18T10:00:00Z",
        steps: {},
        items: [],
        subtotal_cents: 12000,
        delivery_fee_cents: 1000,
        service_fee_cents: 0,
        total_cents: 13000,
        restaurant_name: "بيتزا حوا",
        restaurant_phone: "+201001234567",
        payment_method: "instapay",
        transfer_to: "abuali@instapay",
        transfer_cents: 12000,
        payment_received_at: null,
        cash_due_cents: 13000,
        ...over,
      },
    });
    openAt("/food/orders/trk");
    await screen.findByText(S.foodTrackDetailsShow);
  };
  const ARRIVED = { payment_received_at: "2026-12-18T10:05:00Z", cash_due_cents: 1000 };

  it("waits for the transfer, and says what happens if it is never confirmed", async () => {
    await show({});
    expect(screen.getByText(S.foodTransferWaiting)).toBeInTheDocument();
    expect(screen.getByText("abuali@instapay")).toBeInTheDocument();
    expect(screen.getByText(S.foodTransferUnconfirmed("130 ج.م"))).toBeInTheDocument();
  });

  it("says so in a pickup's own words", async () => {
    await show({ order_type: "pickup", delivery_fee_cents: 0, cash_due_cents: 12000 });
    expect(screen.getByText(S.foodTransferUnconfirmedPickup("120 ج.م"))).toBeInTheDocument();
  });

  it("says the transfer arrived and what is left for the driver", async () => {
    await show(ARRIVED);
    expect(screen.getByText(S.foodTransferReceived)).toBeInTheDocument();
    expect(screen.getByText(S.foodTransferCashLeft("10 ج.م"))).toBeInTheDocument();
    expect(screen.queryByText("abuali@instapay")).toBeNull();
  });

  it("says nothing is left where nothing is", async () => {
    await show({ ...ARRIVED, cash_due_cents: 0 });
    expect(screen.getByText(S.foodTransferNothingLeft)).toBeInTheDocument();
  });

  it("says a delivered order whose transfer was never confirmed was paid in cash", async () => {
    await show({ status: "delivered" });
    expect(screen.getByText(S.foodTransferPaidCash("130 ج.م"))).toBeInTheDocument();
  });

  it("says the restaurant should return the money of a cancelled order, with its number", async () => {
    await show({ status: "cancelled", cancel_reason: "rejected" });
    expect(screen.getByText(S.foodTransferReturn("120 ج.م"))).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: S.foodOrderCall })[0]).toHaveAttribute("href", "tel:+201001234567");
  });

  it("says how much cash to have ready, and names the method once it is paid", async () => {
    await show({ payment_method: "cash", transfer_to: null, transfer_cents: 0 });
    expect(screen.getByText(S.foodTrackCashDriver)).toBeInTheDocument();
    expect(screen.queryByText(S.foodOrderPayment)).toBeNull();
    cleanup();
    await show({ status: "delivered", payment_method: "cash", transfer_to: null, transfer_cents: 0 });
    expect(screen.getByText(S.foodPayment.cash)).toBeInTheDocument();
    expect(screen.queryByText(S.foodTransferWaiting)).toBeNull();
  });

  it("shows no payment for a DorfSys without methods", async () => {
    await show({ payment_method: undefined });
    expect(screen.queryByText(S.foodOrderPayment)).toBeNull();
  });
});
