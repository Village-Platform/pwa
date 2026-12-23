import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { S } from "@/lib/strings";
import { json } from "../../helpers";
import { openAt, restaurant, setFood } from "./fixtures.jsx";

let fetchSpy;
beforeEach(() => {
  vi.stubEnv("DEV", false);
  __clearDorfsysMemory();
  setFood();
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  __setAppConfigForTest(null);
  delete globalThis.caches;
});

describe("Restaurants", () => {
  it("lists the restaurants, open ones first, with badge and fee", async () => {
    fetchSpy.mockResolvedValue(
      json(200, {
        restaurants: [
          restaurant({ slug: "closed", name: "كشري", open_now: false, delivery_fee_cents: 0 }),
          restaurant(),
        ],
      }),
    );
    openAt("/food");
    expect(screen.getByLabelText(S.loading)).toBeInTheDocument();
    const rows = await screen.findAllByRole("button", { name: /بيتزا حوا|كشري/ });
    expect(rows[0]).toHaveTextContent("بيتزا حوا");
    expect(rows[0]).toHaveTextContent(S.foodOpen);
    expect(rows[0]).toHaveTextContent(S.foodDeliveryFee("10 ج.م"));
    expect(rows[1]).toHaveTextContent(S.foodClosed);
    expect(rows[1]).toHaveTextContent(S.foodFreeDelivery);
    fireEvent.click(rows[0]);
    expect(screen.getByTestId("where")).toHaveTextContent("/food/restaurants/pizza");
  });

  it("narrows the list by search and by open now", async () => {
    fetchSpy.mockResolvedValue(
      json(200, {
        restaurants: [
          restaurant(),
          restaurant({ slug: "koshary", name: "Koshary", name_ar: "كشري القهوة", open_now: false }),
        ],
      }),
    );
    openAt("/food");
    await screen.findByText("بيتزا حوا");
    const search = screen.getByRole("searchbox", { name: S.foodSearchHint });
    // Spelled with ه: finds the name written with ة.
    fireEvent.change(search, { target: { value: "قهوه" } });
    expect(screen.queryByText("بيتزا حوا")).not.toBeInTheDocument();
    expect(screen.getByText("كشري القهوة")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "koshary" } });
    expect(screen.getByText("كشري القهوة")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText(S.foodNoMatch)).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: S.foodOpenNow }));
    expect(screen.getByText("بيتزا حوا")).toBeInTheDocument();
    expect(screen.queryByText("كشري القهوة")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.foodFilterAll }));
    expect(screen.getByText("كشري القهوة")).toBeInTheDocument();
  });

  it("says none is open, not 'no match', when the filter alone empties the list", async () => {
    fetchSpy.mockResolvedValue(json(200, { restaurants: [restaurant({ open_now: false })] }));
    openAt("/food");
    await screen.findByText("بيتزا حوا");
    fireEvent.click(screen.getByRole("button", { name: S.foodOpenNow }));
    expect(screen.getByText(S.foodNoneOpen)).toBeInTheDocument();
    expect(screen.queryByText(S.foodNoMatch)).not.toBeInTheDocument();
  });

  it("says when a closed restaurant opens next", async () => {
    // Every day opens at 17:00, so whatever the time is, the next opening is at 5:00 م.
    const everyDay = Object.fromEntries(
      ["sat", "sun", "mon", "tue", "wed", "thu", "fri"].map((d) => [d, [{ open: "17:00", close: "23:00" }]]),
    );
    fetchSpy.mockResolvedValue(
      json(200, {
        restaurants: [
          restaurant({ slug: "a", name: "بالمواعيد", open_now: false, opening_hours: everyDay }),
          restaurant({ slug: "b", name: "من غير مواعيد", open_now: false }),
          restaurant({ slug: "c", name: "مش بيستقبل", accepting_orders: false, opening_hours: everyDay }),
        ],
      }),
    );
    openAt("/food");
    const rows = await screen.findAllByRole("button", { name: /بالمواعيد|من غير مواعيد|مش بيستقبل/ });
    const byName = (name) => rows.find((r) => r.textContent.includes(name));
    expect(byName("بالمواعيد").textContent).toMatch(/يفتح .*5:00 م/);
    expect(byName("من غير مواعيد")).toHaveTextContent(S.foodClosed);
    // Inside its hours but not taking orders: the hours cannot say when it will again.
    expect(byName("مش بيستقبل")).toHaveTextContent(S.foodClosed);
  });

  it("says so when no restaurant delivers", async () => {
    fetchSpy.mockResolvedValue(json(200, { restaurants: [] }));
    openAt("/food");
    expect(await screen.findByText(S.foodEmpty)).toBeInTheDocument();
  });

  it("shows the error and retries", async () => {
    fetchSpy.mockResolvedValueOnce(json(503, { error: { code: "down", message: "السيرفر واقف" } }));
    openAt("/food");
    expect(await screen.findByText("السيرفر واقف")).toBeInTheDocument();
    fetchSpy.mockResolvedValueOnce(json(200, { restaurants: [restaurant()] }));
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByText("بيتزا حوا")).toBeInTheDocument();
  });

  it("marks the saved copy shown offline", async () => {
    const saved = new Response(JSON.stringify({ restaurants: [restaurant()] }), {
      headers: { "x-saved-at": String(Date.now()) },
    });
    Object.defineProperty(globalThis, "caches", {
      value: { open: async () => ({ match: async () => saved, put: async () => {}, delete: async () => {} }) },
      configurable: true,
    });
    fetchSpy.mockRejectedValue(new TypeError("offline"));
    openAt("/food");
    expect(await screen.findByText(S.foodOffline)).toBeInTheDocument();
    expect(screen.getByText("بيتزا حوا")).toBeInTheDocument();
  });

  it("has no cart button while ordering is off", async () => {
    fetchSpy.mockResolvedValue(json(200, { restaurants: [restaurant()] }));
    openAt("/food");
    await screen.findByText("بيتزا حوا");
    expect(screen.queryByRole("button", { name: S.foodCartDescription(0) })).toBeNull();
  });

  it("sends the user Home when the Food tab is off", () => {
    setFood({ browsing: false });
    openAt("/food");
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
    // Match the DorfSys host from the fixtures, not "dorfsys": the API itself can live on aghour.dorfsys.com.
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes("api.dorfsys.test"))).toBe(false);
  });

  it("stays open while the config is unknown", () => {
    __setAppConfigForTest(null);
    fetchSpy.mockResolvedValue(json(200, { restaurants: [] }));
    openAt("/food");
    expect(screen.getByTestId("where")).toHaveTextContent("/food");
  });
});

describe("Restaurants back", () => {
  it("has a back button (food is not a tab) that goes Home with no history", async () => {
    fetchSpy.mockResolvedValue(json(200, { restaurants: [] }));
    openAt("/food");
    fireEvent.click(screen.getByRole("button", { name: S.back }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });
});
