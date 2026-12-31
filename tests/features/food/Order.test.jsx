import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { cartStore } from "@/lib/food/cart";
import { checkoutStore } from "@/lib/food/checkoutStore";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { arabicClock } from "@/features/food/orderWords";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { item, openAt, restaurant, setFood } from "./fixtures.jsx";

// No WebGL in jsdom: the driver map shows its placeholder.
vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

const BASE = "https://api.dorfsys.test";
const order = (over = {}) => ({
  status: "pending",
  cancel_reason: null,
  restaurant_slug: "pizza",
  created_at: "2026-12-18T10:00:00Z",
  steps: { pending: "2026-12-18T10:00:00Z" },
  items: [
    {
      name: "مارجريتا",
      quantity: 2,
      unit_price_cents: 6000,
      variant: { name: "L", name_ar: "كبير" },
      options: [{ group_name: "إضافات", name: "جبنة زيادة", price_delta_cents: 500 }],
    },
  ],
  subtotal_cents: 12000,
  delivery_fee_cents: 1000,
  service_fee_cents: 0,
  total_cents: 13000,
  restaurant_name: "بيتزا حوا",
  restaurant_phone: "+201001234567",
  delivery_address: "شارع المدرسة، الدور التاني",
  delivery_lat: 30.1,
  delivery_lng: 31.2,
  ...over,
});

/** `routes` maps a DorfSys path (after the base) to its answers in turn; the last one repeats. */
let calls;
function serve(routes) {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.includes("/dorfsys/token"))
      return json(201, { data: { token: "jwt", expires_at: new Date(Date.now() + 9e5).toISOString() } });
    if (u.includes("auth/login")) return json(200, { data: { token: "user-token", user: testUser() } });
    if (u.includes("app_config")) return new Promise(() => {});
    if (u.startsWith(BASE)) {
      const path = u.slice(BASE.length + 1);
      calls.push(`${init?.method ?? "GET"} ${path}`);
      const answers = routes[path];
      if (!answers) throw new Error(`unexpected ${path}`);
      const next = answers.length > 1 ? answers.shift() : answers[0];
      return next();
    }
    throw new TypeError("offline");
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

const openDetails = () => fireEvent.click(screen.getByRole("button", { name: new RegExp(S.foodTrackDetailsShow) }));
const inMinutes = (n) => new Date(Date.now() + n * 60_000).toISOString();

describe("Order screen", () => {
  it("shows the status, timeline, address, items and totals, with call and cancel while pending", async () => {
    serve({ "aghour/orders/trk": [() => json(200, order())] });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodTrackPending)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "بيتزا حوا" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: S.foodTrackStep("١", "٤", S.foodStatus.pending) })).toBeInTheDocument();
    expect(screen.getByText("شارع المدرسة، الدور التاني")).toBeInTheDocument();
    expect(screen.getByText(S.foodTrackCash("130 ج.م"))).toBeInTheDocument();
    // Folded until asked for.
    expect(screen.queryByText("2× مارجريتا")).toBeNull();
    openDetails();
    expect(screen.getAllByText(S.foodStatus.pending).length).toBeGreaterThan(0);
    expect(screen.getByText("2× مارجريتا")).toBeInTheDocument();
    expect(screen.getByText("كبير، جبنة زيادة")).toBeInTheDocument();
    expect(screen.getByText("130 ج.م")).toBeInTheDocument();
    expect(screen.queryByText(S.foodService)).toBeNull();
    expect(screen.getByRole("link", { name: S.foodOrderCall })).toHaveAttribute("href", "tel:+201001234567");
    expect(screen.getByRole("button", { name: S.foodOrderCancel })).toBeInTheDocument();
  });

  it("counts down the restaurant's ten minutes while pending", async () => {
    const created = new Date(Date.now() - 4 * 60_000).toISOString();
    serve({ "aghour/orders/trk": [() => json(200, order({ created_at: created, steps: { pending: created } }))] });
    openAt("/food/orders/trk");
    await screen.findByText(S.foodTrackPending);
    // About six minutes left: the clock for the eye, minutes for a screen reader.
    expect(screen.getByText(/^المطعم قدامه (٦:٠٠|٥:٥[٠-٩]) /)).toBeInTheDocument();
    expect(screen.getByText(S.foodPendingTimeLeftSpoken(6))).toBeInTheDocument();
  });

  describe("order again", () => {
    const delivered = (items) =>
      order({
        status: "delivered",
        steps: { pending: "2026-12-18T10:00:00Z", delivered: "2026-12-18T10:40:00Z" },
        items,
      });
    const line = (over = {}) => ({
      menu_item_id: 1,
      name: "مارجريتا",
      quantity: 2,
      unit_price_cents: 5500,
      variant: null,
      options: [],
      ...over,
    });
    const shop = (r, items) => ({
      "aghour/restaurants": [() => json(200, { restaurants: [r] })],
      "aghour/restaurants/pizza/menu": [
        () => json(200, { restaurant_slug: "pizza", categories: [{ id: 1, name: "بيتزا", items }] }),
      ],
    });

    it("is not offered while the order is still on its way", async () => {
      serve({ "aghour/orders/trk": [() => json(200, order())] });
      openAt("/food/orders/trk");
      await screen.findByText(S.foodTrackPending);
      expect(screen.queryByRole("button", { name: S.foodReorder })).toBeNull();
    });

    it("fills the cart from today's menu and opens it", async () => {
      serve({ "aghour/orders/trk": [() => json(200, delivered([line()]))], ...shop(restaurant(), [item()]) });
      openAt("/food/orders/trk");
      fireEvent.click(await screen.findByRole("button", { name: S.foodReorder }));
      await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/food/cart"));
      const cart = cartStore.get();
      expect(cart.restaurantSlug).toBe("pizza");
      expect(cart.lines).toHaveLength(1);
      expect(cart.lines[0].quantity).toBe(2);
    });

    it("asks a guest to sign in instead (backend#372)", async () => {
      session.clear();
      setFood({ guests: true });
      checkoutStore.saveGuestContact({ name: "منى", phone: "01001112223" });
      serve({ "aghour/orders/trk": [() => json(200, delivered([line()]))] });
      openAt("/food/orders/trk");
      fireEvent.click(await screen.findByRole("button", { name: S.foodReorder }));
      expect(screen.getByTestId("where")).toHaveTextContent("/login");
      expect(cartStore.get()).toBeNull();
    });

    it("says what was left out, then opens the cart", async () => {
      const gone = line({ menu_item_id: 99, name: "كنافة" });
      serve({ "aghour/orders/trk": [() => json(200, delivered([line(), gone]))], ...shop(restaurant(), [item()]) });
      openAt("/food/orders/trk");
      fireEvent.click(await screen.findByRole("button", { name: S.foodReorder }));
      expect(await screen.findByText(S.foodReorderChanged)).toBeInTheDocument();
      expect(screen.getByTestId("where")).toHaveTextContent("/food/orders/trk");
      fireEvent.click(screen.getByRole("button", { name: S.ok }));
      expect(screen.getByTestId("where")).toHaveTextContent("/food/cart");
      expect(cartStore.get().lines).toHaveLength(1);
    });

    it("leaves the cart alone when the restaurant is closed", async () => {
      serve({
        "aghour/orders/trk": [() => json(200, delivered([line()]))],
        ...shop(restaurant({ open_now: false }), [item()]),
      });
      openAt("/food/orders/trk");
      fireEvent.click(await screen.findByRole("button", { name: S.foodReorder }));
      expect(await screen.findByText(S.foodReorderClosed)).toBeInTheDocument();
      expect(cartStore.get()).toBeNull();
    });

    it("asks before replacing a cart that has items", async () => {
      const koshary = {
        menuItemId: 50,
        variantId: null,
        optionIds: [],
        name: "كشري",
        unitPriceCents: 3000,
        quantity: 1,
      };
      cartStore.replace(restaurant({ slug: "koshary", name: "كشري التحرير" }), [koshary]);
      serve({ "aghour/orders/trk": [() => json(200, delivered([line()]))], ...shop(restaurant(), [item()]) });
      openAt("/food/orders/trk");
      fireEvent.click(await screen.findByRole("button", { name: S.foodReorder }));
      expect(await screen.findByText(S.foodReorderReplaceBody("كشري التحرير"))).toBeInTheDocument();
      expect(cartStore.get().restaurantSlug).toBe("koshary");
      fireEvent.click(screen.getByRole("button", { name: S.foodReorderReplaceConfirm }));
      await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/food/cart"));
      expect(cartStore.get().restaurantSlug).toBe("pizza");
    });
  });

  it("hides the address, the call button and cancel when there is nothing for them", async () => {
    serve({
      "aghour/orders/trk": [
        () => json(200, order({ status: "preparing", delivery_address: " ", restaurant_phone: null })),
      ],
    });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodTrackPreparing)).toBeInTheDocument();
    expect(screen.queryByText(S.foodAddress)).toBeNull();
    expect(screen.queryByRole("link", { name: S.foodOrderCall })).toBeNull();
    expect(screen.queryByRole("button", { name: S.foodOrderCancel })).toBeNull();
  });

  it("titles the screen from the list until the order loads", () => {
    serve({ "aghour/orders/trk": [() => new Promise(() => {})] });
    openAt({ pathname: "/food/orders/trk", state: { restaurantName: "كشري التحرير" } });
    expect(screen.getByRole("heading", { name: "كشري التحرير" })).toBeInTheDocument();
  });

  it("shows a cancelled order's reached steps, then cancelled, and the reason", async () => {
    serve({
      "aghour/orders/trk": [
        () =>
          json(
            200,
            order({
              status: "cancelled",
              cancel_reason: "rejected",
              steps: { pending: "2026-12-18T10:00:00Z", received: "2026-12-18T10:02:00Z", preparing: null },
            }),
          ),
      ],
    });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodCancelReason.rejected)).toBeInTheDocument();
    openDetails();
    const steps = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(steps.map((li) => li.textContent.split(/\d/)[0])).toEqual([
      S.foodStatus.pending,
      S.foodStatus.received,
      S.foodStatus.cancelled,
    ]);
  });

  it("cancels after confirming", async () => {
    serve({
      "aghour/orders/trk": [() => json(200, order())],
      "aghour/orders/trk/cancel": [
        () => json(200, order({ status: "cancelled", cancel_reason: "customer_cancelled" })),
      ],
    });
    openAt("/food/orders/trk");
    fireEvent.click(await screen.findByRole("button", { name: S.foodOrderCancel }));
    const dialog = screen.getByRole("dialog", { name: S.foodOrderCancelTitle });
    expect(within(dialog).getByText(S.foodOrderCancelBody)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: S.foodOrderCancelYes }));
    expect(await screen.findByText(S.foodCancelReason.customer_cancelled)).toBeInTheDocument();
    expect(calls).toContain("POST aghour/orders/trk/cancel");
  });

  it("keeps the order when the dialog says no", async () => {
    serve({ "aghour/orders/trk": [() => json(200, order())] });
    openAt("/food/orders/trk");
    fireEvent.click(await screen.findByRole("button", { name: S.foodOrderCancel }));
    fireEvent.click(screen.getByRole("button", { name: S.foodOrderCancelNo }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("says the restaurant got there first, and shows where the order is", async () => {
    serve({
      "aghour/orders/trk": [() => json(200, order()), () => json(200, order({ status: "received" }))],
      "aghour/orders/trk/cancel": [() => json(409, { error: { code: "not_cancellable", message: "x" } })],
    });
    openAt("/food/orders/trk");
    fireEvent.click(await screen.findByRole("button", { name: S.foodOrderCancel }));
    fireEvent.click(screen.getByRole("button", { name: S.foodOrderCancelYes }));
    expect(await screen.findByText(S.foodOrderNotCancellable)).toBeInTheDocument();
    expect(await screen.findByText(S.foodHint.received)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.foodOrderCancel })).toBeNull();
  });

  it("shows the driver while out for delivery", async () => {
    serve({
      "aghour/orders/trk": [() => json(200, order({ status: "out_for_delivery" }))],
      "aghour/orders/trk/tracking": [
        () =>
          json(200, {
            data: {
              status: "out_for_delivery",
              driver: { first_name: "محمود" },
              position: { lat: 30, lng: 31 },
              distance_m: 1250,
            },
          }),
      ],
    });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodDriverOnWay("محمود"))).toBeInTheDocument();
    expect(await screen.findByText("على بعد ١٫٣ كيلو")).toBeInTheDocument();
  });

  it("waits for the driver's first fix", async () => {
    serve({
      "aghour/orders/trk": [() => json(200, order({ status: "out_for_delivery" }))],
      "aghour/orders/trk/tracking": [() => new Promise(() => {})],
    });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodDriverOnWayUnnamed)).toBeInTheDocument();
    expect(screen.getByText(S.foodHint.out_for_delivery)).toBeInTheDocument();
  });

  it("leads with when it arrives, and moves what is happening now under it", async () => {
    const estimated_arrival = { at: inMinutes(20), from: inMinutes(15), to: inMinutes(30) };
    serve({ "aghour/orders/trk": [() => json(200, order({ status: "preparing", estimated_arrival }))] });
    openAt("/food/orders/trk");
    const headline = await screen.findByRole("heading", { level: 2 });
    expect(headline).toHaveTextContent(S.foodTrackArrival(arabicClock(estimated_arrival.at)));
    expect(
      screen.getByText(S.foodTrackWindow(arabicClock(estimated_arrival.from), arabicClock(estimated_arrival.to))),
    ).toBeInTheDocument();
    expect(screen.getByText(S.foodTrackPreparing)).toBeInTheDocument();
  });

  it("prefers the distance along the streets", async () => {
    serve({
      "aghour/orders/trk": [() => json(200, order({ status: "out_for_delivery" }))],
      "aghour/orders/trk/tracking": [
        () =>
          json(200, {
            data: {
              status: "out_for_delivery",
              driver: null,
              position: { lat: 30, lng: 31 },
              distance_m: 1250,
              route_distance_m: 2000,
            },
          }),
      ],
    });
    openAt("/food/orders/trk");
    expect(await screen.findByText("على بعد ٢ كيلو")).toBeInTheDocument();
  });

  it("is a plain page once delivered, with no later step after an undone delivery", async () => {
    const steps = { pending: "2026-12-18T10:00:00Z", delivered: "2026-12-18T10:40:00Z" };
    serve({ "aghour/orders/trk": [() => json(200, order({ status: "delivered", steps }))] });
    const view = openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodTrackDelivered)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.back })).toBeInTheDocument();
    expect(screen.queryByText(S.foodTrackCashDriver)).toBeNull();
    view.unmount();

    serve({ "aghour/orders/trk": [() => json(200, order({ status: "ready", steps }))] });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodTrackReady)).toBeInTheDocument();
    openDetails();
    expect(within(screen.getByRole("list")).getByText(S.foodStatus.delivered)).toHaveClass("text-muted");
  });

  it("says when the order is not the user's or does not exist", async () => {
    serve({ "aghour/orders/nope": [() => json(404, { error: { code: "not_found", message: "مش موجود" } })] });
    openAt("/food/orders/nope");
    expect(await screen.findByText(S.foodOrderNotFound)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: S.foodOrderTitle })).toBeInTheDocument();
  });

  it("is closed when ordering is off", () => {
    setFood({ ordering: false });
    openAt("/food/orders/trk");
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/food$/);
  });

  it("opens a pushed order after a signed-out user signs in (#91)", async () => {
    session.clear();
    setFood({ ordering: true });
    serve({ "aghour/orders/trk": [() => json(200, order())] });
    openAt("/food/orders/trk");
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
    fireEvent.change(screen.getByLabelText(S.phoneNumber), { target: { value: "01012345678" } });
    fireEvent.change(screen.getByLabelText(S.password), { target: { value: "test-password" } });
    fireEvent.click(screen.getByRole("button", { name: S.login }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/food/orders/trk"));
    expect(await screen.findByText(S.foodTrackPending)).toBeInTheDocument();
  });
});

describe("Order for a guest (backend#372)", () => {
  it("shows the order a guest just placed while guests may order", async () => {
    session.clear();
    setFood({ guests: true });
    checkoutStore.saveGuestContact({ name: "منى", phone: "01001112223" });
    serve({ "aghour/orders/trk": [() => json(200, order())] });
    openAt("/food/orders/trk");
    expect(await screen.findByText(S.foodTrackPending)).toBeInTheDocument();
  });

  it("sends a guest to sign in while guests may not order", () => {
    session.clear();
    serve({});
    openAt("/food/orders/trk");
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });
});
