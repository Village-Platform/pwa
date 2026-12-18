import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { Api } from "@/api/endpoints";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { homeDto, mockHomeFetch } from "./mockHome";

// GET /home's new_in_market shape.
const LISTING = {
  id: 7,
  title: "غسالة توشيبا",
  price: 4500,
  price_type: "fixed",
  cover_thumb_url: null,
  created_at: new Date().toISOString(),
};

/** Answers every Home call; `listings` is GET /home's new_in_market. */
const mockApi = (listings = [LISTING]) =>
  mockHomeFetch(() => json(200, { data: homeDto({ new_in_market: listings }) }));

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + (l.state?.from ? ` from ${l.state.from}` : "")}</p>;
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

const row = async () => (await screen.findByRole("heading", { name: S.marketNewInMarket })).closest("section");

beforeEach(() => {
  vi.restoreAllMocks();
  session.clear();
  localStorage.clear();
  __resetEmergencyForTest();
  vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
});

describe("Home «جديد في السوق»", () => {
  it("shows GET /home's newest listings, then the sell card", async () => {
    mockApi();
    open();
    const section = await row();
    const card = await within(section).findByRole("button", { name: /غسالة توشيبا/ });
    expect(card).not.toHaveTextContent(S.condition.used);
    expect(within(section).getByRole("button", { name: new RegExp(S.marketSellSomething) })).toBeInTheDocument();
    fireEvent.click(card);
    expect(screen.getByTestId("where")).toHaveTextContent("/market/7");
  });

  it("opens the market from «عرض الكل»", async () => {
    mockApi();
    open();
    fireEvent.click(within(await row()).getByRole("button", { name: S.seeAll }));
    expect(screen.getByTestId("where")).toHaveTextContent("/market");
  });

  it("opens the new listing form when signed in", async () => {
    session.signIn({ token: "t", user: testUser() });
    mockApi();
    open();
    fireEvent.click(within(await row()).getByRole("button", { name: new RegExp(S.marketSellSomething) }));
    expect(screen.getByTestId("where")).toHaveTextContent("/market/new");
  });

  it("sends a guest to log in first, back to the form after", async () => {
    mockApi();
    open();
    fireEvent.click(within(await row()).getByRole("button", { name: new RegExp(S.marketSellSomething) }));
    expect(screen.getByTestId("where")).toHaveTextContent("/login from /market/new");
  });

  it("keeps only the sell card with no listings, as Android", async () => {
    mockApi([]);
    open();
    const section = await row();
    expect(
      within(section)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([S.seeAll, `${S.marketSellSomething}${S.marketSellHint}`]);
  });
});
