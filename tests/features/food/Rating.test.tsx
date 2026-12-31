import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { checkoutStore } from "@/lib/food/checkoutStore";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { saveGuestOrder } from "@/lib/food/orderHistory";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { item, openAt, restaurant, setFood } from "./fixtures.jsx";

vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

const BASE = "https://api.dorfsys.test";

// jsdom has none; the orders list watches its end with it.
globalThis.IntersectionObserver = class {
  observe() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver;

const order = (over = {}) => ({
  status: "delivered",
  cancel_reason: null,
  restaurant_slug: "pizza",
  created_at: new Date(Date.now() - 3600_000).toISOString(),
  steps: {},
  items: [],
  subtotal_cents: 100,
  delivery_fee_cents: 0,
  service_fee_cents: 0,
  total_cents: 100,
  restaurant_name: "بيتزا حوا",
  order_type: "delivery",
  can_rate: true,
  rating: null,
  ...over,
});

const summary = (token: string, over = {}) => ({
  tracking_token: token,
  restaurant_slug: "pizza",
  restaurant_name: `مطعم ${token}`,
  status: "delivered",
  cancel_reason: null,
  total_cents: 100,
  created_at: new Date().toISOString(),
  ...over,
});

type Answer = (body: unknown) => Response | Promise<Response>;
/** `routes` maps "METHOD path" to its answers in turn; the last one repeats. */
let calls: { call: string; body: unknown; headers: Record<string, string> }[];
function serve(routes: Record<string, Answer[]>) {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.includes("/dorfsys/token"))
      return json(201, { data: { token: "jwt", expires_at: new Date(Date.now() + 9e5).toISOString() } });
    if (!u.startsWith(BASE)) throw new TypeError("offline");
    const call = `${init?.method ?? "GET"} ${u.slice(BASE.length + 1)}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ call, body, headers: (init?.headers ?? {}) as Record<string, string> });
    const answers = routes[call];
    if (!answers) throw new Error(`unexpected ${call}`);
    return (answers.length > 1 ? answers.shift()! : answers[0])(body);
  });
}
const puts = () => calls.filter((c) => c.call.startsWith("PUT"));

const GET = "GET aghour/orders/trk";
const PUT = "PUT aghour/orders/trk/rating";
/** An order DorfSys keeps the rating of, as the real one does. */
function rateable(over = {}) {
  let rating: unknown = (over as { rating?: unknown }).rating ?? null;
  return {
    [GET]: [() => json(200, order({ ...over, rating }))],
    [PUT]: [
      (body: unknown) => {
        rating = { delivery: null, ...(body as object) };
        return json(200, rating);
      },
    ],
  };
}

const group = (name: string) => within(screen.getByRole("group", { name }));
const rate = (question: string, n: number) =>
  fireEvent.click(group(question).getByRole("radio", { name: S.foodRateStar(n) }));
const button = (name: string) => screen.getByRole("button", { name });
const noCard = () => {
  expect(screen.queryByText(S.foodRateFood)).toBeNull();
  expect(screen.queryByRole("button", { name: S.foodRate })).toBeNull();
};
const loaded = () => screen.findByText(S.foodTrackDetailsShow);

async function openOrder(state?: object) {
  openAt(state ? { pathname: "/food/orders/trk", state } : "/food/orders/trk");
  await loaded();
}

beforeEach(() => {
  invalidateDorfsysToken();
  __clearDorfsysMemory();
  session.signIn({ token: "t", user: testUser() });
  setFood({ ordering: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  session.clear();
  __setAppConfigForTest(null);
});

describe("rating a delivered order", () => {
  it("asks about the food and the delivery, and sends once the food has stars", async () => {
    serve(rateable());
    await openOrder();
    expect(group(S.foodRateFood).getAllByRole("radio")).toHaveLength(5);
    expect(button(S.foodRateSend)).toBeDisabled();
    expect(screen.queryByText(S.foodRateNote)).toBeNull();
    // Delivery alone is not enough.
    rate(S.foodRateDelivery, 5);
    expect(button(S.foodRateSend)).toBeDisabled();

    rate(S.foodRateFood, 2);
    expect(screen.getByText(S.foodRateNote)).toBeInTheDocument();
    fireEvent.click(button(S.foodRatingTag.food_cold));
    expect(button(S.foodRatingTag.food_cold)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button(S.foodRatingTag.delivery_fast));
    fireEvent.change(screen.getByLabelText(S.foodRateComment), { target: { value: "وصل بارد" } });
    fireEvent.click(button(S.foodRateSend));

    const thanks = await screen.findByText(S.foodRateThanks);
    expect(thanks).toHaveFocus();
    expect(screen.getByRole("img", { name: `${S.foodRateFood} ${S.foodRateStar(2)}` })).toBeInTheDocument();
    expect(button(S.foodRateEdit)).toBeInTheDocument();
    expect(puts()).toHaveLength(1);
    expect(puts()[0].body).toEqual({
      food: 2,
      delivery: 5,
      tags: ["food_cold", "delivery_fast"],
      comment: "وصل بارد",
    });
    expect(puts()[0].headers).toMatchObject({ Authorization: "Bearer jwt", "Content-Type": "application/json" });
  });

  it("swaps the reasons with the score, and drops the old ones", async () => {
    serve(rateable({ rating: { food: 3, delivery: null, tags: ["food_cold", "from_the_future"], comment: "" } }));
    await openOrder();
    fireEvent.click(button(S.foodRateEdit));
    expect(group(S.foodRateFood).getByRole("radio", { name: S.foodRateStar(3) })).toBeChecked();
    expect(button(S.foodRatingTag.food_cold)).toHaveAttribute("aria-pressed", "true");
    rate(S.foodRateFood, 4);
    expect(screen.queryByRole("button", { name: S.foodRatingTag.food_cold })).toBeNull();
    fireEvent.click(button(S.foodRatingTag.food_tasty));
    fireEvent.click(button(S.foodRateSend));
    await screen.findByText(S.foodRateThanks);
    expect(puts()[0].body).toEqual({ food: 4, tags: ["food_tasty"], comment: "" });
  });

  it("asks only about the food for a pickup", async () => {
    serve(rateable({ order_type: "pickup" }));
    await openOrder();
    expect(screen.getByText(S.foodRateFood)).toBeInTheDocument();
    expect(screen.queryByText(S.foodRateDelivery)).toBeNull();
    rate(S.foodRateFood, 5);
    fireEvent.click(button(S.foodRateSend));
    await screen.findByText(S.foodRateThanks);
    expect(puts()[0].body).toEqual({ food: 5, tags: [], comment: "" });
  });

  it("keeps the choices when sending fails, and sends again", async () => {
    const saved = { food: 5, delivery: null, tags: ["food_hot"], comment: "تمام" };
    serve({
      [GET]: [() => json(200, order())],
      [PUT]: [
        () => {
          throw new TypeError("offline");
        },
        () => json(200, saved),
      ],
    });
    await openOrder();
    rate(S.foodRateFood, 5);
    fireEvent.click(button(S.foodRatingTag.food_hot));
    fireEvent.change(screen.getByLabelText(S.foodRateComment), { target: { value: "تمام" } });
    fireEvent.click(button(S.foodRateSend));
    expect(await screen.findByRole("alert")).toHaveTextContent(S.foodRateFailed);
    expect(group(S.foodRateFood).getByRole("radio", { name: S.foodRateStar(5) })).toBeChecked();
    expect(button(S.foodRatingTag.food_hot)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText(S.foodRateComment)).toHaveValue("تمام");
    fireEvent.click(button(S.foodRateRetry));
    await waitFor(() => expect(puts()).toHaveLength(2));
    expect(puts()[1].body).toEqual(puts()[0].body);
  });

  it("removes the card when rating has closed", async () => {
    serve({
      [GET]: [() => json(200, order()), () => json(200, order({ can_rate: false }))],
      [PUT]: [() => json(409, { error: { code: "rating_closed", message: "قفل" } })],
    });
    await openOrder();
    rate(S.foodRateFood, 5);
    fireEvent.click(button(S.foodRateSend));
    await waitFor(noCard);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("takes the card away when the order is gone, and keeps the page", async () => {
    const gone = () => json(404, { error: { code: "not_found", message: "مش موجود" } });
    serve({ [GET]: [() => json(200, order()), gone], [PUT]: [gone] });
    await openOrder();
    rate(S.foodRateFood, 5);
    fireEvent.click(button(S.foodRateSend));
    await waitFor(noCard);
    expect(screen.getByText(S.foodTrackDetailsShow)).toBeInTheDocument();
  });

  it("folds to one line with «مش دلوقتي», and stays folded on this device", async () => {
    serve(rateable());
    await openOrder();
    fireEvent.click(button(S.foodRateLater));
    expect(screen.queryByText(S.foodRateFood)).toBeNull();
    expect(button(S.foodRate)).toHaveFocus();
    expect(checkoutStore.ratingLater()).toEqual(["trk"]);
    fireEvent.click(button(S.foodRate));
    expect(screen.getByText(S.foodRateFood)).toBeInTheDocument();
    expect(checkoutStore.ratingLater()).toEqual([]);
  });

  it("opens a folded card for whoever came with «قيّم الطلب»", async () => {
    checkoutStore.saveRatingLater("trk", true);
    serve(rateable());
    await openOrder();
    expect(screen.queryByText(S.foodRateFood)).toBeNull();
    cleanupAndReopen();
    expect(await screen.findByText(S.foodRateFood)).toBeInTheDocument();
    expect(checkoutStore.ratingLater()).toEqual([]);
  });

  it.each([
    ["an older DorfSys", { can_rate: undefined, rating: undefined }],
    ["rating closed or off", { can_rate: false }],
    ["an order not delivered yet", { can_rate: false, status: "preparing" }],
  ])("shows no card: %s", async (_name, over) => {
    serve(rateable(over));
    await openOrder();
    noCard();
  });

  it("keeps a rating on screen after it can no longer change", async () => {
    serve(rateable({ can_rate: false, rating: { food: 4, delivery: 5, tags: [], comment: "" } }));
    await openOrder();
    expect(screen.getByText(S.foodRateThanks)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.foodRateEdit })).toBeNull();
  });

  it("works for a guest", async () => {
    session.clear();
    checkoutStore.saveGuestContact({ name: "سيد", phone: "+201000000000" });
    setFood({ ordering: true, guests: true });
    serve(rateable());
    await openOrder();
    rate(S.foodRateFood, 4);
    fireEvent.click(button(S.foodRateSend));
    expect(await screen.findByText(S.foodRateThanks)).toBeInTheDocument();
  });
});

function cleanupAndReopen() {
  cleanup();
  openAt({ pathname: "/food/orders/trk", state: { rate: true } });
}

describe("«قيّم الطلب» in my orders", () => {
  it("is on the orders that can still be rated and weren't", async () => {
    serve({
      "GET aghour/me/orders": [
        () =>
          json(200, {
            orders: [
              summary("a", { can_rate: true, rating: null }),
              summary("b", { can_rate: true, rating: { food: 5, tags: [] } }),
              summary("c", { can_rate: false, rating: null }),
              summary("d"),
            ],
            next_before: null,
          }),
      ],
      "GET aghour/orders/a": [() => json(200, order())],
    });
    openAt("/food/orders");
    await screen.findByText("مطعم d");
    const rateButtons = screen.getAllByRole("button", { name: S.foodRate });
    expect(rateButtons).toHaveLength(1);
    fireEvent.click(rateButtons[0]);
    expect(screen.getByTestId("where")).toHaveTextContent("/food/orders/a");
    expect(await screen.findByText(S.foodRateFood)).toBeInTheDocument();
  });

  it("finds out for a guest's delivered orders, saved before rating existed", async () => {
    session.clear();
    checkoutStore.saveGuestContact({ name: "سيد", phone: "+201000000000" });
    setFood({ ordering: true, guests: true });
    saveGuestOrder({ ...summary("gone"), order_type: "delivery" });
    saveGuestOrder({ ...summary("trk"), order_type: "delivery" });
    serve({
      [GET]: [() => json(200, order({ restaurant_name: "مطعم trk" }))],
      "GET aghour/orders/gone": [() => json(404, { error: { code: "not_found", message: "مش موجود" } })],
    });
    openAt("/food/orders");
    expect(await screen.findByRole("button", { name: S.foodRate })).toBeInTheDocument();
    // A finished order DorfSys no longer answers for stays listed, as before.
    expect(screen.getByText("مطعم gone")).toBeInTheDocument();
  });
});

describe("a guest's «طلباتي»", () => {
  it("lists the orders without waiting to learn which can be rated", async () => {
    session.clear();
    checkoutStore.saveGuestContact({ name: "سيد", phone: "+201000000000" });
    setFood({ ordering: true, guests: true });
    saveGuestOrder({ ...summary("slow"), order_type: "delivery" });
    serve({ "GET aghour/orders/slow": [() => new Promise<Response>(() => {})] });
    openAt("/food/orders");
    expect(await screen.findByText("مطعم slow")).toBeInTheDocument();
    await waitFor(() => expect(calls.map((c) => c.call)).toContain("GET aghour/orders/slow"));
  });
});

describe("restaurant ratings", () => {
  const list = [
    restaurant({ slug: "pizza", name: "بيتزا", rating: { average: 4.6, count: 23 } }),
    restaurant({ slug: "new", name: "جديد هنا", rating: null }),
    restaurant({ slug: "old", name: "من غير" }),
  ];
  const spoken = S.foodRatingSpoken("٤٫٦", "٢٣ تقييم");

  it("shows the average, «جديد», or nothing", async () => {
    serve({ "GET aghour/restaurants": [() => json(200, { restaurants: list })] });
    openAt("/food");
    const rated = await screen.findByRole("img", { name: spoken });
    expect(rated).toHaveTextContent("٤٫٦ (٢٣ تقييم)");
    expect(screen.getByText(S.foodRatingNew)).toBeInTheDocument();
    const silent = screen.getByText("من غير").closest("button")!;
    expect(within(silent).queryByRole("img", { name: /التقييم/ })).toBeNull();
    expect(within(silent).queryByText(S.foodRatingNew)).toBeNull();
  });

  it("heads the menu with the menu's rating", async () => {
    serve({
      "GET aghour/restaurants": [() => json(200, { restaurants: list })],
      "GET aghour/restaurants/pizza/menu": [
        () =>
          json(200, {
            restaurant_slug: "pizza",
            rating: { average: 4, count: 8 },
            categories: [{ id: 1, name: "بيتزا", items: [item()] }],
          }),
      ],
    });
    openAt("/food/restaurants/pizza");
    expect(await screen.findByRole("img", { name: S.foodRatingSpoken("٤٫٠", "٨ تقييمات") })).toBeInTheDocument();
  });
});
