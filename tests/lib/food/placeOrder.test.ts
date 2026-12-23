import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { placeOrder } from "@/lib/food/dorfsys";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

// Never the live DorfSys: every request below is answered by a mocked fetch.
const BASE = "https://api.dorfsys.test";
const KEY = "0f8fad5b-d9cb-469f-a165-70867728950e";
const body = {
  delivery_address: "شارع المدرسة",
  delivery_lat: 30.1,
  delivery_lng: 31.2,
  notes: "",
  items: [{ menu_item_id: 1, quantity: 2, variant_id: null, option_ids: [3, 1] }],
};

let fetchSpy: Mock<typeof fetch>;
let tokens = 0;
/** Our backend signs tokens t1, t2…; DorfSys answers with `orders` in turn. */
function serve(...orders: (Response | Error)[]) {
  fetchSpy.mockImplementation(async (url) => {
    if (String(url).includes("/dorfsys/token")) {
      return json(201, { data: { token: `t${++tokens}`, expires_at: new Date(Date.now() + 9e5).toISOString() } });
    }
    const next = orders.shift();
    if (!next) throw new Error("unexpected request");
    if (next instanceof Error) throw next;
    return next;
  });
}
const orderCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).startsWith(BASE)) as [string, RequestInit][];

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

describe("placeOrder", () => {
  it("posts the canonical body with the DorfSys token and the key", async () => {
    serve(json(201, { tracking_token: "trk", status_url: "x" }));
    expect(await placeOrder("pizza hawa", body, KEY)).toEqual({ kind: "placed", trackingToken: "trk" });
    const [[url, init]] = orderCalls();
    expect(url).toBe(`${BASE}/aghour/restaurants/pizza%20hawa/orders`);
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers).toEqual({
      Accept: "application/json",
      "Accept-Language": "ar",
      "Content-Type": "application/json",
      Authorization: "Bearer t1",
      "Idempotency-Key": KEY,
    });
    expect(JSON.parse(init.body as string).items[0].option_ids).toEqual([1, 3]);
  });

  it("takes a 200 replay as placed", async () => {
    serve(json(200, { tracking_token: "first", status_url: "x" }));
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "placed", trackingToken: "first" });
  });

  it("retries a 401 unauthorized once with a fresh token and the same key", async () => {
    serve(
      json(401, { error: { code: "unauthorized", message: "سجّل دخولك تاني وجرّب" } }),
      json(201, { tracking_token: "trk", status_url: "x" }),
    );
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "placed", trackingToken: "trk" });
    const calls = orderCalls();
    expect(calls).toHaveLength(2);
    const h = calls.map(([, init]) => init.headers as Record<string, string>);
    expect(h[0].Authorization).toBe("Bearer t1");
    expect(h[1].Authorization).toBe("Bearer t2");
    expect(h[1]["Idempotency-Key"]).toBe(KEY);
    expect(calls[1][1].body).toBe(calls[0][1].body);
  });

  it("gives up after a second 401", async () => {
    const refused = () => json(401, { error: { code: "unauthorized", message: "سجّل دخولك تاني وجرّب" } });
    serve(refused(), refused());
    expect(await placeOrder("pizza", body, KEY)).toMatchObject({ kind: "rejected", code: "unauthorized" });
    expect(orderCalls()).toHaveLength(2);
  });

  it("reads a refusal: items, fields and Retry-After", async () => {
    serve(
      json(422, {
        error: { code: "item_unavailable", message: "صنف مش متاح", details: { items: [1, "x", 4], fields: ["items"] } },
      }),
    );
    expect(await placeOrder("pizza", body, KEY)).toEqual({
      kind: "rejected",
      message: "صنف مش متاح",
      code: "item_unavailable",
      itemIds: [1, 4],
      fields: ["items"],
      retryAfterSeconds: null,
    });
    const limited = json(429, { error: { code: "rate_limited", message: "كتير" } });
    limited.headers.set("Retry-After", "120");
    serve(limited);
    expect(await placeOrder("pizza", body, KEY)).toMatchObject({ code: "rate_limited", retryAfterSeconds: 120 });
  });

  it("calls a network failure, a 5xx, a bare 4xx or an unreadable 2xx ambiguous", async () => {
    serve(new TypeError("Failed to fetch"));
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "ambiguous", message: S.foodOrderNetworkError });
    serve(json(502, { error: { code: "x", message: "y" } }));
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "ambiguous", message: S.foodOrderServerError });
    serve(new Response("<html>proxy</html>", { status: 403 }));
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "ambiguous", message: S.foodOrderServerError });
    serve(json(201, { status_url: "x" }));
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "ambiguous", message: S.foodOrderUnreadable });
    serve(new Response("not json", { status: 201 }));
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "ambiguous", message: S.foodOrderUnreadable });
  });

  it("is not sent without a DorfSys URL or a token", async () => {
    __setAppConfigForTest({ features: {}, dorfsys_api_url: null });
    expect(await placeOrder("pizza", body, KEY)).toEqual({ kind: "notSent", message: S.foodNotConfigured, code: null });
    __setAppConfigForTest({ features: {}, dorfsys_api_url: BASE });
    fetchSpy.mockResolvedValue(json(503, { error: { code: "ordering_unavailable", message: "الطلب واقف دلوقتي" } }));
    expect(await placeOrder("pizza", body, KEY)).toEqual({
      kind: "notSent",
      message: "الطلب واقف دلوقتي",
      code: "ordering_unavailable",
      fieldErrors: {},
    });
    expect(orderCalls()).toHaveLength(0);
  });

  it("carries the token's refused fields (a guest's phone, backend#372)", async () => {
    fetchSpy.mockResolvedValue(
      json(422, {
        error: { code: "validation_failed", message: "راجع البيانات", details: { phone: ["الرقم غلط"] } },
      }),
    );
    expect(await placeOrder("pizza", body, KEY)).toMatchObject({
      kind: "notSent",
      code: "validation_failed",
      fieldErrors: { phone: "الرقم غلط" },
    });
  });
});
