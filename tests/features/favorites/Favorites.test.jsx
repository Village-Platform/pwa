import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { guarded, routes } from "@/routes.jsx";
import { engagement } from "@/lib/engagement";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, sent, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const FIRM = { id: 9, name: "صيدلية الشفاء", address: null, is_favorite: true, category: { id: 2, name: "صيدليات" } };

const LISTING = {
  id: 7,
  title: "غسالة توشيبا",
  price: null,
  price_type: "free",
  condition: null,
  cover_thumb_url: null,
  category: { id: 2, name: "أجهزة", icon: null },
  location_note: null,
  created_at: "2026-01-05T10:00:00Z",
  is_favorite: true,
};

const open = (path = "/favorites") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/favorites" element={guarded(routes.find((r) => r.path === "/favorites"))} />
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  engagement.reset();
  session.signIn({ token: "t", user: testUser() });
});

describe("Favorites", () => {
  it("lists the saved firms with their hearts on", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: [FIRM], meta: { total: 1, total_pages: 1 } }));
    open();
    expect(screen.getByRole("heading", { name: S.favoritesTitle })).toBeInTheDocument();
    expect(await screen.findByText("صيدلية الشفاء")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.favoriteRemove })).toHaveAttribute("aria-pressed", "true");
    expect(sent(spy).url.pathname).toMatch(/\/me\/favorites\/firms$/);
  });

  it("says so when nothing is saved", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, { data: [], meta: { total: 0, total_pages: 1 } }),
    );
    open();
    expect(await screen.findByText(S.favoritesEmptyFirms)).toBeInTheDocument();
  });

  it("reloads when the app comes back into view", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: [FIRM], meta: { total: 1, total_pages: 1 } }));
    open();
    await screen.findByText("صيدلية الشفاء");
    const calls = spy.mock.calls.length;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(calls));
  });

  it("lists the saved listings on the market tab", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: [LISTING], meta: { total: 1, total_pages: 1 } }));
    open("/favorites?tab=listings");
    expect(await screen.findByText("غسالة توشيبا")).toBeInTheDocument();
    expect(screen.getByText(S.priceFreeGift)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.favoritesTabListings })).toHaveAttribute("aria-pressed", "true");
    expect(sent(spy).url.pathname).toMatch(/\/me\/favorites$/);
  });

  it("says so when no listing is saved", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, { data: [], meta: { total: 0, total_pages: 0 } }),
    );
    open("/favorites?tab=listings");
    expect(await screen.findByText(S.favoritesEmptyListings)).toBeInTheDocument();
  });

  it("sends a guest to Login", () => {
    session.clear();
    open();
    expect(screen.getByText("login page")).toBeInTheDocument();
  });
});
