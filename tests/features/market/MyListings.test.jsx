import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import MyListings from "@/features/market/MyListings.jsx";
import ToastHost from "@/components/Toast.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, sent, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const listing = (over = {}) => ({
  id: 1,
  title: "غسالة",
  description: null,
  price: 4500,
  price_type: "fixed",
  condition: "used",
  location_note: null,
  status: "active",
  rejection_reason: null,
  category: { id: 2, name: "أجهزة", icon: null },
  cover_thumb_url: null,
  images: [],
  approved_at: null,
  expires_at: null,
  days_left: 5,
  sold_at: null,
  created_at: new Date().toISOString(),
  updated_at: null,
  can: { update: true, destroy: true },
  ...over,
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/my-listings"]}>
      <Routes>
        <Route path="/my-listings" element={<MyListings />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <ToastHost />
    </MemoryRouter>,
  );

/** GET me/listings answers `list`; other calls go to `other`. */
function mockApi(list, other = async () => json(200, { data: {} })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/me/listings") && (init?.method ?? "GET") === "GET")
      return json(200, { data: list, meta: { page: 1, total_pages: 1 } });
    return other(url, init);
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  session.signIn({ token: "t", user: testUser() });
});

describe("MyListings", () => {
  it("asks for expired and rejected listings under «منتهي»", async () => {
    const spy = mockApi([]);
    open();
    expect(await screen.findByText(S.myListingsEmpty)).toBeInTheDocument();
    expect(sent(spy).url.searchParams.has("status")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: S.listingStatus.expired }));
    await screen.findByText(S.myListingsEmpty);
    expect(sent(spy).url.searchParams.get("status")).toBe("expired,rejected");
  });

  it("writes how long is left in Arabic digits", async () => {
    mockApi([listing({ id: 1, days_left: 5 }), listing({ id: 2, title: "تلاجة", days_left: 0 })]);
    open();
    expect(await screen.findByText("باقي ٥ يوم")).toBeInTheDocument();
    expect(screen.getByText(S.myListingsMetaLastDay)).toBeInTheDocument();
  });

  it("asks before marking sold, then shows the sold card and says so", async () => {
    const spy = mockApi([listing()], async (url) =>
      url.pathname.endsWith("/sold")
        ? json(200, { data: listing({ status: "sold", sold_at: new Date().toISOString() }) })
        : json(404, {}),
    );
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.myListingsMarkSold }));
    expect(screen.getByRole("dialog", { name: S.myListingsSoldTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.myListingsSoldConfirm }));
    expect(await screen.findByText(S.myListingsDoneSold)).toBeInTheDocument();
    expect(sent(spy).url.pathname).toMatch(/\/me\/listings\/1\/sold$/);
    expect(screen.getByText(S.myListingsMetaSold(S.days.today))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.myListingsMarkSold })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.edit })).not.toBeInTheDocument();
  });

  it("drops a renewed listing from the «منتهي» chip, and says why a renewal failed", async () => {
    const expired = listing({ id: 3, status: "expired", days_left: null, expires_at: new Date().toISOString() });
    let renewOk = false;
    mockApi([expired], async () =>
      renewOk
        ? json(200, { data: { ...expired, status: "active", days_left: 30 } })
        : json(403, { error: { code: "listing_limit_reached", message: "وصلت للحد الأقصى ٥ إعلانات." } }),
    );
    open();
    expect(await screen.findByText(S.myListingsNoteExpired)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.listingStatus.expired }));
    fireEvent.click(await screen.findByRole("button", { name: S.myListingsRenew }));
    expect(await screen.findByText("وصلت للحد الأقصى ٥ إعلانات.")).toBeInTheDocument();
    renewOk = true;
    fireEvent.click(screen.getByRole("button", { name: S.myListingsRenew }));
    expect(await screen.findByText(S.myListingsDoneRenewed)).toBeInTheDocument();
    expect(screen.queryByText(S.myListingsNoteExpired)).not.toBeInTheDocument();
  });

  it("shows the rejection reason and lets the owner edit", async () => {
    mockApi([listing({ id: 4, status: "rejected", rejection_reason: "صور مش واضحة." })]);
    open();
    expect(await screen.findByText(S.myListingsNoteRejected("صور مش واضحة"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.myListingsMarkSold })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.edit }));
    expect(screen.getByTestId("where")).toHaveTextContent("/market/4/edit");
  });

  it("deletes from the ⋮ menu after asking", async () => {
    const spy = mockApi([listing()], async () => new Response(null, { status: 204 }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.listingsMore }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.myListingsDelete }));
    const dialog = screen.getByRole("dialog", { name: S.listingsDeleteTitle });
    fireEvent.click(within(dialog).getByRole("button", { name: S.delete }));
    expect(await screen.findByText(S.myListingsDoneDeleted)).toBeInTheDocument();
    expect(sent(spy).init.method).toBe("DELETE");
    expect(screen.queryByText("غسالة")).not.toBeInTheDocument();
  });
});
