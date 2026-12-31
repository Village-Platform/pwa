import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { DorfsysError, cancelOrder, claimOrders, myOrders, order, tracking } from "@/lib/food/dorfsys";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, sent, testUser } from "../../helpers";

// Never the live DorfSys: every request below is answered by a mocked fetch.
const BASE = "https://api.dorfsys.test";
let fetchSpy: Mock<typeof fetch>;
let tokens = 0;
function serve(...answers: (Response | Error)[]) {
  fetchSpy.mockImplementation(async (url) => {
    if (String(url).includes("/dorfsys/token")) {
      return json(201, { data: { token: `t${++tokens}`, expires_at: new Date(Date.now() + 9e5).toISOString() } });
    }
    const next = answers.shift();
    if (!next) throw new Error("unexpected request");
    if (next instanceof Error) throw next;
    return next;
  });
}
const dorfsysCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).startsWith(BASE));
const lastDorfsys = () => sent({ mock: { calls: dorfsysCalls() } });

beforeEach(() => {
  tokens = 0;
  invalidateDorfsysToken();
  __setAppConfigForTest({ features: { food_ordering: true }, dorfsys_api_url: BASE });
  session.signIn({ token: "user-token", user: testUser() });
  fetchSpy = vi.spyOn(globalThis, "fetch") as unknown as Mock<typeof fetch>;
});
afterEach(() => {
  vi.restoreAllMocks();
  session.clear();
});

const rawOrder = {
  status: "out_for_delivery",
  restaurant_slug: "pizza",
  created_at: "2026-12-18T10:00:00Z",
  steps: { pending: "2026-12-18T10:00:00Z", received: null },
  items: [
    { name: "مارجريتا", quantity: 2, unit_price_cents: 5500, variant: { name: "L", name_ar: "كبير" }, options: [] },
  ],
  subtotal_cents: 11000,
  total_cents: 12000,
  restaurant_name: "بيتزا حوا",
  delivery_address: "شارع المدرسة",
  delivery_lat: 30.1,
  delivery_lng: 31.2,
};

describe("my orders", () => {
  it("asks for the first page with the DorfSys token, never cached", async () => {
    serve(
      json(200, {
        orders: [{ tracking_token: "a", status: "pending", total_cents: 100 }],
        next_before: "2026-12-01T10:00:00+02:00",
      }),
    );
    const page = await myOrders();
    expect(page.next_before).toBe("2026-12-01T10:00:00+02:00");
    expect(page.orders[0]).toEqual({
      tracking_token: "a",
      restaurant_slug: "",
      restaurant_name: "",
      status: "pending",
      cancel_reason: null,
      total_cents: 100,
      created_at: null,
      order_type: null,
      // An older DorfSys says nothing about rating.
      can_rate: false,
      rating: null,
    });
    const { url, init } = lastDorfsys();
    expect(url.href).toBe(`${BASE}/aghour/me/orders`);
    expect(init.headers).toEqual({ Accept: "application/json", "Accept-Language": "ar", Authorization: "Bearer t1" });
    expect(init.cache).toBe("no-store");
  });

  it("sends the cursor encoded", async () => {
    serve(json(200, { orders: [], next_before: null }));
    expect(await myOrders("2026-12-01T10:00:00+02:00")).toEqual({ orders: [], next_before: null });
    expect(String(dorfsysCalls()[0][0])).toBe(`${BASE}/aghour/me/orders?before=2026-12-01T10%3A00%3A00%2B02%3A00`);
  });

  it("gets a fresh token once after a 401 unauthorized", async () => {
    serve(json(401, { error: { code: "unauthorized", message: "سجّل دخولك تاني وجرّب" } }), json(200, { orders: [] }));
    await myOrders();
    expect(lastDorfsys().init.headers.Authorization).toBe("Bearer t2");
  });

  it("gives up after a second 401", async () => {
    const e401 = () => json(401, { error: { code: "unauthorized", message: "سجّل دخولك تاني وجرّب" } });
    serve(e401(), e401());
    await expect(myOrders()).rejects.toMatchObject({ code: "unauthorized", status: 401 });
    expect(dorfsysCalls()).toHaveLength(2);
  });

  it("says a network failure is one", async () => {
    serve(new TypeError("offline"));
    const err = await myOrders().catch((e) => e);
    expect(err).toBeInstanceOf(DorfsysError);
    expect(err).toMatchObject({ status: 0, message: S.networkError });
  });
});

describe("one order", () => {
  it("reads the order with the defaults Android's DTO has", async () => {
    serve(json(200, rawOrder));
    const o = await order("trk/1");
    expect(String(dorfsysCalls()[0][0])).toBe(`${BASE}/aghour/orders/trk%2F1`);
    expect(o).toMatchObject({
      status: "out_for_delivery",
      cancel_reason: null,
      steps: { pending: "2026-12-18T10:00:00Z", received: null },
      delivery_fee_cents: 0,
      service_fee_cents: 0,
      restaurant_phone: null,
      delivery_address: "شارع المدرسة",
      delivery_lat: 30.1,
      delivery_lng: 31.2,
    });
    expect(o.items[0]).toEqual({
      menu_item_id: null,
      name: "مارجريتا",
      quantity: 2,
      unit_price_cents: 5500,
      variant: { id: null, name: "L", name_ar: "كبير" },
      options: [],
    });
  });

  it("passes DorfSys's not_found on", async () => {
    serve(json(404, { error: { code: "not_found", message: "مش موجود" } }));
    await expect(order("x")).rejects.toMatchObject({ code: "not_found", status: 404 });
  });

  it("reads tracking from its data envelope", async () => {
    serve(
      json(200, {
        data: {
          status: "out_for_delivery",
          driver: { first_name: "محمود" },
          position: { lat: 30, lng: 31 },
          distance_m: 420,
        },
      }),
    );
    expect(await tracking("trk")).toEqual({
      status: "out_for_delivery",
      driver: { first_name: "محمود" },
      position: { lat: 30, lng: 31, recorded_at: null },
      distance_m: 420,
      route: [],
      route_distance_m: null,
      estimated_arrival: null,
    });
    expect(String(dorfsysCalls()[0][0])).toBe(`${BASE}/aghour/orders/trk/tracking`);
  });

  it("reads the route and the arrival, and drops either when a part of it can't be read", async () => {
    const at = "2026-12-18T10:20:00Z";
    const arrival = { at, from: at, to: at };
    const answer = (over: object) =>
      json(200, { data: { status: "out_for_delivery", driver: null, position: null, ...over } });
    const route = [
      [30.1, 31.1],
      [30.2, 31.2],
    ];
    serve(
      answer({ route, route_distance_m: 900, estimated_arrival: arrival }),
      answer({ route: [...route, [30.3]], estimated_arrival: { ...arrival, to: "soon" } }),
      answer({ route: route.slice(1) }),
    );
    expect(await tracking("trk")).toMatchObject({
      route: [
        { lat: 30.1, lng: 31.1 },
        { lat: 30.2, lng: 31.2 },
      ],
      route_distance_m: 900,
      estimated_arrival: arrival,
    });
    // Never a line with a gap: it would cut over the houses.
    expect(await tracking("trk")).toMatchObject({ route: [], estimated_arrival: null });
    expect(await tracking("trk")).toMatchObject({ route: [] });
  });

  it("reads a tracking answer with no fix as no position", async () => {
    serve(json(200, { data: { status: "out_for_delivery", driver: null, position: null } }));
    expect(await tracking("trk")).toMatchObject({ position: null, driver: null, distance_m: null });
  });
});

describe("claimOrders", () => {
  it("sends the guest's tokens and answers the ones the account now has", async () => {
    serve(json(200, { claimed: ["a", 7] }));
    expect(await claimOrders(["a", "b"])).toEqual(["a"]);
    const { url, init } = lastDorfsys();
    expect(url.href).toBe(`${BASE}/aghour/me/orders/claim`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ tracking_tokens: ["a", "b"] });
  });
});

describe("cancelOrder", () => {
  it("posts to the aghour route with the DorfSys token and no body", async () => {
    serve(json(200, { ...rawOrder, status: "cancelled", cancel_reason: "customer_cancelled" }));
    const o = await cancelOrder("trk");
    expect(o.status).toBe("cancelled");
    const { url, init } = lastDorfsys();
    expect(url.href).toBe(`${BASE}/aghour/orders/trk/cancel`);
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual({ Accept: "application/json", "Accept-Language": "ar", Authorization: "Bearer t1" });
  });

  it("gets a fresh token once after a 401 unauthorized", async () => {
    serve(
      json(401, { error: { code: "unauthorized", message: "x" } }),
      json(200, { ...rawOrder, status: "cancelled" }),
    );
    expect((await cancelOrder("trk")).status).toBe("cancelled");
    expect(lastDorfsys().init.headers).toMatchObject({ Authorization: "Bearer t2" });
  });

  it("passes not_cancellable on", async () => {
    serve(json(409, { error: { code: "not_cancellable", message: "x" } }));
    await expect(cancelOrder("trk")).rejects.toMatchObject({ code: "not_cancellable", status: 409 });
  });
});
