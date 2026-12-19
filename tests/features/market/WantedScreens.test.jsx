import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Market from "@/features/market/Market.jsx";
import WantedHub from "@/features/market/WantedHub.jsx";
import WantedForm from "@/features/market/WantedForm.jsx";
import SavedSearchResults from "@/features/market/SavedSearchResults.jsx";
import ToastHost from "@/components/Toast.jsx";
import { __resetListingCategoriesForTest } from "@/api/market";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const FLAT_TYPE = { id: 10, name: "شقة", icon: "flat", position: 0, key: "flat", parent_id: 9, sub_types: [] };
const CATEGORIES = [
  {
    id: 9,
    name: "عقارات وأراضي",
    icon: "real_estate",
    position: 9,
    key: "real_estate",
    parent_id: null,
    sub_types: [FLAT_TYPE, { ...FLAT_TYPE, id: 12, name: "أرض زراعية", key: "farm_land" }],
  },
];
const CATEGORY_REF = { id: 10, name: "شقة", icon: "flat", key: "flat", parent_id: 9 };
const request = (over = {}) => ({
  id: 198,
  title: "مطلوب شقة إيجار لعريس",
  details: "أوضتين أو ٣",
  deal_type: "rent",
  category: CATEGORY_REF,
  sub_type: "flat",
  budget_max: 2000,
  area_min_m2: 90,
  area_max_m2: 140,
  attributes: {},
  facts: ["من ٩٠ لـ ١٤٠ م²", "أوضتين"],
  status: "active",
  rejection_reason: null,
  created_at: new Date().toISOString(),
  approved_at: new Date().toISOString(),
  expires_at: null,
  closed_at: null,
  mine: false,
  can: { close: false, contact: true, review: false },
  ...over,
});
const ALERT = {
  id: 90,
  label: "شقة للإيجار",
  summary: "٢–٣ أوض · لحد ٢٬٥٠٠ ج",
  category: CATEGORY_REF,
  filters: { deal_type: "rent", rooms: "2,3", max_price: "2500" },
  is_enabled: true,
  new_matches_count: 2,
  last_opened_at: null,
  last_notified_at: null,
  created_at: new Date().toISOString(),
};

/** Every call, and per-test answers by "METHOD path" (the path after /api/v1/). */
const calls = [];
function mockApi(answers = {}) {
  calls.length = 0;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init = {}) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^.*\/api\/v1\//, "");
    const method = init.method ?? "GET";
    calls.push({ method, path, url, body: init.body ? JSON.parse(String(init.body)) : null });
    const answer = answers[`${method} ${path}`];
    if (answer) return typeof answer === "function" ? answer() : answer;
    if (path === "listing_categories") return json(200, { data: CATEGORIES });
    if (path === "me/saved_searches" && method === "GET") return json(200, { data: [ALERT], meta: {} });
    if (path === "wanted_requests" && method === "GET")
      return json(200, { data: [request()], meta: { total_pages: 1 } });
    return json(200, { data: [], meta: { total: 0, total_pages: 1 } });
  });
}
const lastCall = (method, path) => calls.filter((c) => c.method === method && c.path === path).at(-1);

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
const at = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/market" element={<Market />} />
        <Route path="/market/wanted" element={<WantedHub />} />
        <Route path="/market/wanted/new" element={<WantedForm />} />
        <Route path="/market/alerts/:id" element={<SavedSearchResults />} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
      <Where />
      <ToastHost />
    </MemoryRouter>,
  );
const where = () => screen.getByTestId("where").textContent;

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  __resetListingCategoriesForTest();
  session.signIn({ token: "t", user: testUser() });
});

describe("نبهني in the market", () => {
  it("saves the section's type and deal as an alert", async () => {
    mockApi({ "POST me/saved_searches": json(201, { data: ALERT }) });
    at("/market?category=10&deal=rent");
    fireEvent.click(await screen.findByRole("button", { name: S.realEstate.notifyMe }));
    expect(await screen.findByText(S.realEstate.searchSaved("شقة للإيجار"))).toBeInTheDocument();
    expect(lastCall("POST", "me/saved_searches").body).toEqual({
      saved_search: { category_id: 10, filters: { deal_type: "rent" } },
    });
  });

  it("shows the server's message at the limit", async () => {
    mockApi({
      "POST me/saved_searches": json(403, { error: { code: "saved_search_limit", message: "وصلت لأقصى عدد تنبيهات" } }),
    });
    at("/market?category=9");
    fireEvent.click(await screen.findByRole("button", { name: S.realEstate.notifyMe }));
    expect(await screen.findByText("وصلت لأقصى عدد تنبيهات")).toBeInTheDocument();
  });

  it("sends a guest to login", async () => {
    session.clear();
    mockApi();
    at("/market?category=9");
    fireEvent.click(await screen.findByRole("button", { name: S.realEstate.notifyMe }));
    expect(where()).toBe("/login");
    expect(calls.some((c) => c.path === "me/saved_searches")).toBe(false);
  });

  it("is only offered inside real estate, beside the way into مطلوب", async () => {
    mockApi();
    at("/market");
    await screen.findByRole("button", { name: "عقارات وأراضي" });
    expect(screen.queryByRole("button", { name: S.realEstate.notifyMe })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "عقارات وأراضي" }));
    fireEvent.click(await screen.findByRole("button", { name: S.realEstate.wantedBanner }));
    expect(where()).toBe("/market/wanted");
  });
});

describe("the مطلوب hub", () => {
  it("lists requests and hands over the requester's WhatsApp", async () => {
    mockApi({
      "GET wanted_requests/198/contact": json(200, {
        data: {
          phone: "01012345678",
          whatsapp_link: "https://wa.me/201012345678?text=hi",
          message: "hi",
          first_name: "أبو علي",
        },
      }),
    });
    at("/market/wanted");
    expect(await screen.findByText("مطلوب شقة إيجار لعريس")).toBeInTheDocument();
    expect(screen.getByText("من ٩٠ لـ ١٤٠ م²")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.wanted.haveIt }));
    const sheet = await screen.findByRole("dialog", { name: S.wanted.contactTitle("أبو علي") });
    expect(within(sheet).getByRole("link", { name: S.whatsapp })).toHaveAttribute(
      "href",
      "https://wa.me/201012345678?text=hi",
    );
    expect(within(sheet).getByRole("link", { name: S.wanted.call })).toHaveAttribute("href", "tel:01012345678");
  });

  it("lets a guest browse but asks them to sign in to contact or write", async () => {
    session.clear();
    mockApi();
    at("/market/wanted");
    fireEvent.click(await screen.findByRole("button", { name: S.wanted.haveIt }));
    expect(where()).toBe("/login");
    expect(calls.some((c) => c.path.endsWith("/contact"))).toBe(false);
  });

  it("shows my requests with their status and closes one after asking", async () => {
    const mine = request({ mine: true, status: "pending", can: { close: true } });
    mockApi({
      "GET me/wanted_requests": json(200, {
        data: [
          mine,
          request({
            id: 7,
            title: "مطلوب أرض زراعية",
            mine: true,
            status: "rejected",
            rejection_reason: "مكرر",
            can: {},
          }),
        ],
        meta: { total_pages: 1 },
      }),
      "POST me/wanted_requests/198/close": json(200, { data: { ...mine, status: "closed", can: { close: false } } }),
    });
    at("/market/wanted?mine=1");
    expect(await screen.findByText(S.wanted.status.pending)).toBeInTheDocument();
    expect(screen.getByText("مكرر")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.wanted.close }));
    const dialog = screen.getByRole("dialog", { name: S.wanted.closeTitle });
    fireEvent.click(within(dialog).getByRole("button", { name: S.wanted.close }));
    expect(await screen.findByText(S.wanted.status.closed)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.wanted.close })).not.toBeInTheDocument();
  });

  it("writes a request and lands on my requests", async () => {
    mockApi({ "POST wanted_requests": json(201, { data: request({ mine: true, status: "pending" }) }) });
    at("/market/wanted");
    fireEvent.click(await screen.findByRole("button", { name: S.wanted.write }));
    expect(where()).toBe("/market/wanted/new");
    const send = await screen.findByRole("button", { name: S.wanted.formIncomplete });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "شقة" }));
    fireEvent.click(screen.getByRole("button", { name: S.wanted.buy }));
    fireEvent.change(screen.getByLabelText(S.wanted.formTitle), { target: { value: "مطلوب شقة للشراء" } });
    fireEvent.change(screen.getByLabelText(new RegExp(S.wanted.formBudget)), { target: { value: "٩٠٠٠٠٠" } });
    fireEvent.click(screen.getByRole("button", { name: "٣" }));
    fireEvent.click(screen.getByRole("button", { name: S.wanted.formSend }));
    await waitFor(() => expect(where()).toBe("/market/wanted?mine=1"));
    expect(lastCall("POST", "wanted_requests").body).toEqual({
      wanted_request: {
        category_id: 10,
        deal_type: "buy",
        title: "مطلوب شقة للشراء",
        budget_max: 900000,
        attributes: { rooms: "3" },
      },
    });
    expect(await screen.findByText(S.wanted.sent)).toBeInTheDocument();
  });

  it("keeps the form and shows why at three open requests", async () => {
    mockApi({
      "POST wanted_requests": json(403, { error: { code: "wanted_limit_reached", message: "عندك ٣ طلبات مفتوحة" } }),
    });
    at("/market/wanted/new");
    fireEvent.click(await screen.findByRole("button", { name: "أرض زراعية" }));
    // Rooms and furnishing are for homes only.
    expect(screen.queryByText(S.wanted.formRooms)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(S.wanted.formTitle), { target: { value: "مطلوب أرض زراعية" } });
    fireEvent.click(screen.getByRole("button", { name: S.wanted.formSend }));
    expect(await screen.findByRole("alert")).toHaveTextContent("عندك ٣ طلبات مفتوحة");
    expect(where()).toBe("/market/wanted/new");
  });
});

describe("تنبيهاتي", () => {
  it("lists alerts with their new matches and opens one's results", async () => {
    mockApi({
      "GET listings": json(200, { data: [], meta: { total: 0, total_pages: 1 } }),
      "POST me/saved_searches/90/open": json(200, { data: { ...ALERT, new_matches_count: 0 } }),
    });
    at("/market/wanted?tab=alerts");
    expect(await screen.findByText(S.alerts.newTwo)).toBeInTheDocument();
    expect(screen.getByText(ALERT.summary)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ALERT.label) }));
    expect(where()).toBe("/market/alerts/90");
    await waitFor(() => expect(lastCall("POST", "me/saved_searches/90/open")).toBeDefined());
    await waitFor(() => expect(lastCall("GET", "listings")).toBeDefined());
    expect(Object.fromEntries(lastCall("GET", "listings").url.searchParams)).toMatchObject({
      category_id: "10",
      deal_type: "rent",
      rooms: "2,3",
      max_price: "2500",
    });
    expect(screen.getByRole("heading", { name: ALERT.label })).toBeInTheDocument();
  });

  it("switches an alert off at once and back on when the server refuses", async () => {
    let fail = false;
    mockApi({
      "PATCH me/saved_searches/90": () =>
        fail
          ? json(500, { error: { code: "server_error", message: "حصلت مشكلة" } })
          : json(200, { data: { ...ALERT, is_enabled: false } }),
    });
    at("/market/wanted?tab=alerts");
    const toggle = await screen.findByRole("switch", { name: S.alerts.turnOff(ALERT.label) });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    // An alert that is off hides its «جديد» line.
    expect(screen.queryByText(S.alerts.newTwo)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(lastCall("PATCH", "me/saved_searches/90").body).toEqual({ saved_search: { is_enabled: false } }),
    );

    fail = true;
    fireEvent.click(toggle);
    expect(await screen.findByText("حصلت مشكلة")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("deletes an alert after asking", async () => {
    mockApi({ "DELETE me/saved_searches/90": new Response(null, { status: 204 }) });
    at("/market/wanted?tab=alerts");
    fireEvent.click(await screen.findByRole("button", { name: S.alerts.delete }));
    const dialog = screen.getByRole("dialog", { name: S.alerts.deleteTitle });
    fireEvent.click(within(dialog).getByRole("button", { name: S.alerts.delete }));
    expect(await screen.findByText(S.alerts.empty)).toBeInTheDocument();
  });

  it("asks a guest to sign in", async () => {
    session.clear();
    mockApi();
    at("/market/wanted?tab=alerts");
    expect(screen.getByText(S.alerts.login)).toBeInTheDocument();
    expect(calls.some((c) => c.path === "me/saved_searches")).toBe(false);
  });

  it("turns «make an alert from a search» into the market's real estate section", async () => {
    mockApi();
    at("/market/wanted?tab=alerts");
    fireEvent.click(await screen.findByRole("button", { name: S.alerts.fromSearch }));
    await waitFor(() => expect(where()).toBe("/market?category=9"));
  });

  it("says so when a push names an alert that is gone", async () => {
    mockApi();
    at("/market/alerts/5");
    expect(await screen.findByText(S.alerts.notFound)).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith("/open"))).toBe(false);
  });
});
