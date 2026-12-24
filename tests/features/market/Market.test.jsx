import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Market from "@/features/market/Market.jsx";
import { __resetListingCategoriesForTest } from "@/api/market";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const LISTING = {
  id: 7,
  title: "",
  price: 4500,
  price_type: "negotiable",
  condition: "used",
  cover_thumb_url: null,
  category: { id: 2, name: "أجهزة", icon: "appliances" },
  location_note: null,
  created_at: new Date().toISOString(),
  is_favorite: false,
};
const CATEGORIES = [
  { id: 3, name: "عربيات", icon: "vehicles", position: 2 },
  { id: 2, name: "أجهزة", icon: "appliances", position: 1 },
];

/** Answers categories and listings; `listings(url)` picks the listings page per request. */
function mockApi(listings = () => ({ data: [LISTING], meta: { total: 1234, total_pages: 1 } })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/listing_categories")) return json(200, { data: CATEGORIES });
    return json(200, listings(url));
  });
}

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

const open = (entry = "/market") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/market" element={<Market />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  __resetListingCategoriesForTest();
  session.clear();
});

describe("Market", () => {
  it("shows the count, the sort and the cards with their category-name titles", async () => {
    mockApi();
    open();
    expect(screen.getByRole("heading", { name: S.marketTitle })).toBeInTheDocument();
    expect(await screen.findByText("١٬٢٣٤ إعلان")).toBeInTheDocument();
    expect(screen.getByText(S.marketNewestFirst)).toBeInTheDocument();
    // No title: the category name; the card price leaves the negotiable note out.
    expect(screen.getByRole("button", { name: /مستعمل أجهزة.*4500 جنيه، قابل للتفاوض/ })).toBeInTheDocument();
    expect(screen.getByText("٤٬٥٠٠ ج")).toBeInTheDocument();
    expect(screen.getByText(S.condition.used)).toBeInTheDocument();
  });

  it("with words typed: says when the results are close, and no longer says newest first", async () => {
    mockApi(() => ({ data: [LISTING], meta: { total: 1, total_pages: 1, approximate: true } }));
    open("/market?q=تلاجه");
    expect(await screen.findByText(S.closeResults)).toBeInTheDocument();
    expect(screen.queryByText(S.marketNewestFirst)).not.toBeInTheDocument();
  });

  it("orders the category chips and asks again when one is picked", async () => {
    const spy = mockApi();
    open();
    await screen.findByText("١٬٢٣٤ إعلان");
    const chips = screen.getAllByRole("button", { pressed: false }).map((b) => b.textContent);
    expect(chips.indexOf("أجهزة")).toBeLessThan(chips.indexOf("عربيات"));
    fireEvent.click(await screen.findByRole("button", { name: "عربيات" }));
    await vi.waitFor(() => {
      const last = new URL(String(spy.mock.calls.at(-1)[0]));
      expect(last.searchParams.get("category_id")).toBe("3");
    });
  });

  it("says so when nothing matches", async () => {
    mockApi(() => ({ data: [], meta: { total: 0, total_pages: 0 } }));
    open();
    expect(await screen.findByText(/مفيش إعلانات بالبحث ده/)).toBeInTheDocument();
  });

  it("sends a guest who taps «إعلاناتي» to Login", async () => {
    mockApi();
    open();
    fireEvent.click(screen.getByRole("button", { name: S.marketMyListings }));
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });

  it("opens the saved listings from the ⋮ menu", async () => {
    mockApi();
    session.signIn({ token: "t", user: testUser() });
    open();
    fireEvent.click(screen.getByRole("button", { name: S.marketMore }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.favoritesTitle }));
    expect(screen.getByTestId("where")).toHaveTextContent("/favorites?tab=listings");
  });
});
