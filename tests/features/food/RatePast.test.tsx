import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { render } from "@testing-library/react";
import Account from "@/features/account/Account.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { checkoutStore, GUEST_ID } from "@/lib/food/checkoutStore";
import { saveGuestOrder } from "@/lib/food/orderHistory";
import { invalidateDorfsysToken } from "@/lib/food/token";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { openAt, setFood } from "./fixtures.jsx";

vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

globalThis.IntersectionObserver = class {
  observe() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver;

const BASE = "https://api.dorfsys.test";
const summary = (token: string, over = {}) => ({
  tracking_token: token,
  restaurant_slug: "pizza",
  restaurant_name: `مطعم ${token}`,
  status: "delivered",
  cancel_reason: null,
  order_type: "delivery" as const,
  total_cents: 100,
  created_at: new Date().toISOString(),
  can_rate: false,
  rating: null,
  ...over,
});
const due = (token: string, over = {}) => summary(token, { can_rate: true, ...over });
const page = (orders: unknown[], over = {}) => json(200, { orders, next_before: null, ...over });

type Answer = () => Response | Promise<Response>;
let calls: string[];
/** "METHOD path" to its answers in turn; the last one repeats. */
function serve(routes: Record<string, Answer[]>) {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.includes("/dorfsys/token"))
      return json(201, { data: { token: "jwt", expires_at: new Date(Date.now() + 9e5).toISOString() } });
    if (!u.startsWith(BASE)) throw new TypeError("offline");
    const call = `${init?.method ?? "GET"} ${u.slice(BASE.length + 1)}`;
    calls.push(call);
    const answers = routes[call];
    if (!answers) throw new Error(`unexpected ${call}`);
    return (answers.length > 1 ? answers.shift()! : answers[0])();
  });
}

const LIST = "GET aghour/me/orders";
const put = (token: string) => `PUT aghour/orders/${token}/rating`;
const saved: Answer = () => json(200, { food: 5, delivery: null, tags: [], comment: "" });

const signIn = () => {
  session.signIn({ token: "t", user: testUser() });
  setFood({ ordering: true });
};
const banner = () => screen.queryByRole("button", { name: new RegExp(S.foodRatePast) });
const rateButtons = () => screen.queryAllByRole("button", { name: S.foodRate });
const sendFive = () => {
  const sheet = within(screen.getByRole("dialog"));
  const food = within(sheet.getByRole("group", { name: S.foodRateFood }));
  fireEvent.click(food.getByRole("radio", { name: S.foodRateStar(5) }));
  fireEvent.click(sheet.getByRole("button", { name: S.foodRateSend }));
};

beforeEach(() => invalidateDorfsysToken());
afterEach(() => {
  vi.restoreAllMocks();
  session.clear();
  localStorage.clear();
  __setAppConfigForTest(null);
});

describe("Rating past orders", () => {
  it("shows nothing new without a count, or with none left", async () => {
    signIn();
    serve({ [LIST]: [() => page([summary("a")])] });
    openAt("/food/orders");
    await screen.findByText("مطعم a");
    expect(banner()).not.toBeInTheDocument();
  });

  it("shows no banner at zero", async () => {
    signIn();
    serve({ [LIST]: [() => page([summary("a")], { to_rate_count: 0 })] });
    openAt("/food/orders");
    await screen.findByText("مطعم a");
    expect(banner()).not.toBeInTheDocument();
  });

  it("ignores ?rate=1 while there is no count", async () => {
    signIn();
    serve({ [LIST]: [() => page([summary("a")])] });
    openAt("/food/orders?rate=1");
    expect(await screen.findByText("مطعم a")).toBeInTheDocument();
    expect(screen.queryByText(S.foodRatePastDone)).not.toBeInTheDocument();
  });

  it("finds unrated orders on later pages, rates them in a sheet one after another", async () => {
    signIn();
    serve({
      [LIST]: [() => page([summary("a")], { next_before: "c1", to_rate_count: 2 })],
      [`${LIST}?before=c1`]: [() => page([summary("b")], { next_before: "c2", to_rate_count: 2 })],
      [`${LIST}?before=c2`]: [() => page([due("c"), due("d")], { next_before: "c3", to_rate_count: 2 })],
      [put("c")]: [saved],
      [put("d")]: [saved],
    });
    openAt("/food/orders");
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`${S.foodRatePast}\\s*٢`) }));
    expect(await screen.findByText("مطعم c")).toBeInTheDocument();
    expect(screen.queryByText("مطعم a")).not.toBeInTheDocument();
    expect(rateButtons()).toHaveLength(2);
    await waitFor(() => expect(rateButtons()[0]).toHaveFocus());
    // All of them are there: the page after is not asked for.
    expect(calls).not.toContain(`${LIST}?before=c3`);

    fireEvent.click(rateButtons()[0]);
    expect(screen.getByRole("dialog", { name: "مطعم c" })).toBeInTheDocument();
    sendFive();
    await waitFor(() => expect(screen.queryByText("مطعم c")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(S.foodRateThanks)).toBeInTheDocument();
    expect(rateButtons()[0]).toHaveFocus();

    fireEvent.click(rateButtons()[0]);
    sendFive();
    const done = await screen.findByText(S.foodRatePastDone);
    await waitFor(() => expect(done).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: S.foodAllOrders }));
    expect(await screen.findByText("مطعم a")).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
  });

  it("closes the sheet on «مش دلوقتي» and Escape, keeping the row", async () => {
    signIn();
    serve({ [LIST]: [() => page([due("a")], { to_rate_count: 1 })] });
    openAt("/food/orders");
    fireEvent.click(await screen.findByRole("button", { name: S.foodRate }));
    fireEvent.click(screen.getByRole("button", { name: S.foodRateLater }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Put away before, it still opens as the form.
    fireEvent.click(screen.getByRole("button", { name: S.foodRate }));
    expect(screen.getByRole("button", { name: S.foodRateSend })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(rateButtons()).toHaveLength(1);
  });

  it("is not undone by a reload asked for before the rating was sent", async () => {
    signIn();
    let release = (_: Response) => {};
    serve({
      [LIST]: [
        () => page([due("a")], { to_rate_count: 1 }),
        () => new Promise<Response>((resolve) => (release = resolve)),
      ],
      [put("a")]: [saved],
    });
    openAt("/food/orders");
    fireEvent.click(await screen.findByRole("button", { name: S.foodRate }));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(calls.filter((c) => c === LIST)).toHaveLength(2));
    sendFive();
    await waitFor(() => expect(rateButtons()).toHaveLength(0));
    await act(async () => release(page([due("a")], { to_rate_count: 1 })));
    expect(rateButtons()).toHaveLength(0);
    expect(banner()).not.toBeInTheDocument();
  });

  it("drops an order whose rating DorfSys refuses", async () => {
    signIn();
    serve({
      [LIST]: [() => page([due("a")], { to_rate_count: 1 }), () => page([summary("a")])],
      [put("a")]: [() => json(409, { error: { code: "rating_closed", message: "x" } })],
    });
    openAt("/food/orders");
    fireEvent.click(await screen.findByRole("button", { name: S.foodRate }));
    sendFive();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(rateButtons()).toHaveLength(0);
    expect(banner()).not.toBeInTheDocument();
  });

  it("stays put away until a newer order is delivered", async () => {
    signIn();
    serve({
      [LIST]: [
        () => page([due("a"), summary("b", { status: "preparing" })], { to_rate_count: 1 }),
        () => page([due("b"), due("a")], { to_rate_count: 2 }),
      ],
    });
    openAt("/food/orders");
    fireEvent.click(await screen.findByRole("button", { name: S.foodRatePastHide }));
    expect(banner()).not.toBeInTheDocument();
    expect(rateButtons()[0]).toHaveFocus();
    expect(checkoutStore.rateBannerDismissed(testUser().id)).toEqual(["a"]);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(banner()).toBeInTheDocument());
  });

  it("asks again after a guest who closed the banner signs in", async () => {
    checkoutStore.dismissRateBanner(GUEST_ID, ["g"]);
    signIn();
    serve({
      [LIST]: [() => page([summary("a")], { next_before: "c1", to_rate_count: 1 })],
      [`${LIST}?before=c1`]: [() => page([due("old")])],
    });
    openAt("/food/orders");
    await screen.findByText("مطعم a");
    expect(banner()).toBeInTheDocument();
  });

  it("thanks nobody when the only order is refused", async () => {
    signIn();
    serve({
      [LIST]: [() => page([due("a")], { to_rate_count: 1 }), () => page([summary("a")])],
      [put("a")]: [() => json(409, { error: { code: "rating_closed", message: "x" } })],
    });
    openAt("/food/orders?rate=1");
    fireEvent.click(await screen.findByRole("button", { name: S.foodRate }));
    sendFive();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("مطعم a")).toBeInTheDocument();
    expect(screen.queryByText(S.foodRatePastDone)).not.toBeInTheDocument();
  });

  it("shows a guest the whole list on ?rate=1 while rating is off", async () => {
    checkoutStore.saveGuestContact({ name: "سيد", phone: "+201000000000" });
    setFood({ ordering: true, guests: true });
    saveGuestOrder(summary("g"));
    serve({
      "GET aghour/orders/g": [() => json(200, { ...summary("g"), steps: {}, items: [] })],
    });
    openAt("/food/orders?rate=1");
    await waitFor(() => expect(screen.getByRole("heading", { name: S.foodMyOrders })).toBeInTheDocument());
    expect(screen.getByText("مطعم g")).toBeInTheDocument();
    expect(screen.queryByText(S.foodRatePastDone)).not.toBeInTheDocument();
  });

  it("works for a guest's saved orders and keeps the rating on the device", async () => {
    checkoutStore.saveGuestContact({ name: "سيد", phone: "+201000000000" });
    setFood({ ordering: true, guests: true });
    saveGuestOrder(summary("g"));
    serve({
      "GET aghour/orders/g": [() => json(200, { ...summary("g"), can_rate: true, steps: {}, items: [] })],
      [put("g")]: [saved],
    });
    openAt("/food/orders");
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`${S.foodRatePast}\\s*١`) }));
    fireEvent.click(await screen.findByRole("button", { name: S.foodRate }));
    sendFive();
    expect(await screen.findByText(S.foodRatePastDone)).toBeInTheDocument();
    expect(checkoutStore.guestOrders()[0].rating?.food).toBe(5);
  });
});

describe("The dot on «طلباتي»", () => {
  const dot = () => screen.queryByText(new RegExp(S.foodToRate));
  const open = () =>
    render(
      <MemoryRouter>
        <Account />
      </MemoryRouter>,
    );
  const row = () => screen.findByRole("button", { name: new RegExp(S.foodMyOrders) });

  it("shows for an account with orders to rate", async () => {
    signIn();
    serve({ [LIST]: [() => page([], { to_rate_count: 3 })] });
    open();
    await waitFor(() => expect(dot()).toBeInTheDocument());
  });

  it("does not show without a count", async () => {
    signIn();
    serve({ [LIST]: [() => page([])] });
    open();
    await row();
    await waitFor(() => expect(calls).toContain(LIST));
    await act(async () => {});
    expect(dot()).not.toBeInTheDocument();
  });

  it.each([true, false])("asks about a guest's newest delivered order (can_rate %s)", async (can_rate) => {
    checkoutStore.saveGuestContact({ name: "سيد", phone: "+201000000000" });
    setFood({ ordering: true, guests: true });
    saveGuestOrder(summary("old"));
    saveGuestOrder(summary("new"));
    serve({ "GET aghour/orders/new": [() => json(200, { ...summary("new"), can_rate, steps: {}, items: [] })] });
    open();
    await waitFor(() => expect(calls).toEqual(["GET aghour/orders/new"]));
    await act(async () => {});
    if (can_rate) await waitFor(() => expect(dot()).toBeInTheDocument());
    else expect(dot()).not.toBeInTheDocument();
  });
});
