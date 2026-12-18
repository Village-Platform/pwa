import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Firm from "@/features/firms/Firm.jsx";
import MyFirms from "@/features/firms/MyFirms.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const REJECTED = {
  id: 9,
  name: "ورشة الأمل",
  status: "suspended",
  rejection_reason: "رقم الهاتف غير صحيح",
  owner_id: 1,
  category: { id: 2, name: "حرف", icon: null, icon_url: null },
  can: { update: true, destroy: true, moderate: false, review: false },
};

beforeEach(() => {
  session.signIn({ token: "t", user: testUser({ id: 1 }) });
  vi.restoreAllMocks();
});

describe("rejected firms", () => {
  it("shows 'rejected' and the reason on the firm page", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: REJECTED }));
    render(
      <MemoryRouter initialEntries={["/firms/9"]}>
        <Routes>
          <Route path="/firms/:id" element={<Firm />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(S.firmStatusRejected)).toBeInTheDocument();
    expect(screen.getByText("رقم الهاتف غير صحيح")).toBeInTheDocument();
  });

  it("lists the reason under the firm in My firms", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, { data: [REJECTED], meta: { total: 1, total_pages: 1 } }),
    );
    render(
      <MemoryRouter>
        <MyFirms />
      </MemoryRouter>,
    );
    expect(await screen.findByText("رقم الهاتف غير صحيح")).toBeInTheDocument();
    expect(screen.getByText(S.firmStatusRejected)).toBeInTheDocument();
  });

  it("still says 'suspended' when there is no reason", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, { data: { ...REJECTED, rejection_reason: null } }),
    );
    render(
      <MemoryRouter initialEntries={["/firms/9"]}>
        <Routes>
          <Route path="/firms/:id" element={<Firm />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(S.firmStatus.suspended)).toBeInTheDocument();
  });
});

const PLACED = {
  id: 5,
  name: "صيدلية النور",
  status: "active",
  address: "شارع المحطة",
  phone: "01012345678",
  latitude: 30.3601,
  longitude: 31.2173,
  owner_id: 2,
  category: { id: 2, name: "صيدليات", icon: null, icon_url: null },
};

function openFirm(firm) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: firm }));
  render(
    <MemoryRouter initialEntries={[`/firms/${firm.id}`]}>
      <Routes>
        <Route path="/firms/:id" element={<Firm />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("firm location", () => {
  it("routes the contact map tile to Google Maps directions", async () => {
    openFirm(PLACED);
    const tile = await screen.findByRole("link", { name: S.location });
    expect(tile).toHaveAttribute("href", "https://www.google.com/maps/dir/?api=1&destination=30.3601,31.2173");
  });

  it("shows a map preview that opens the place in Google Maps", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    openFirm(PLACED);
    fireEvent.click(await screen.findByRole("button", { name: PLACED.name }));
    expect(open).toHaveBeenCalledWith(
      "https://www.google.com/maps/search/?api=1&query=30.3601,31.2173",
      "_blank",
      "noopener",
    );
  });

  it("has no preview without coordinates", async () => {
    openFirm({ ...PLACED, latitude: null, longitude: null });
    await screen.findByText(PLACED.name, { selector: "h1" });
    expect(screen.queryByRole("button", { name: PLACED.name })).not.toBeInTheDocument();
  });

  it("shares name, category, address, phone and a map link", async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    openFirm(PLACED);
    fireEvent.click(await screen.findByRole("button", { name: S.share }));
    expect(share.mock.calls[0][0].text).toMatch(
      /^صيدلية النور\nصيدليات\nشارع المحطة\n01012345678\nhttps:\/\/maps\.google\.com\/\?q=30\.3601,31\.2173\n\n/,
    );
    expect(share.mock.calls[0][0].text).toContain(S.shareSignature);
    delete navigator.share;
  });
});

describe("owner card", () => {
  const renderFirm = (firm) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: firm }));
    render(
      <MemoryRouter initialEntries={["/firms/9"]}>
        <Routes>
          <Route path="/firms/:id" element={<Firm />} />
          <Route path="/users/:id" element={<p>profile page</p>} />
        </Routes>
      </MemoryRouter>,
    );
  };
  const ACTIVE = { ...REJECTED, status: "active", rejection_reason: null, can: undefined, owner_id: 7 };

  it("opens the owner's profile", async () => {
    renderFirm({ ...ACTIVE, owner: { id: 7, name: "سعيد", verified: false, avatar_url: null } });
    fireEvent.click(await screen.findByText(S.viewProfile));
    expect(await screen.findByText("profile page")).toBeInTheDocument();
    expect(screen.queryByText(S.ownerSection)).toBeNull();
  });

  it("is hidden when the firm has no owner", async () => {
    renderFirm({ ...ACTIVE, owner: null });
    await screen.findByRole("heading", { name: ACTIVE.name });
    expect(screen.queryByText(S.ownerSection)).toBeNull();
  });
});

describe("firm page owner menu", () => {
  const ACTIVE = { ...REJECTED, status: "active", rejection_reason: null };
  const openFirm = () =>
    render(
      <MemoryRouter initialEntries={["/firms/9"]}>
        <Routes>
          <Route path="/firms/:id" element={<Firm />} />
          <Route path="/firms/:id/edit" element={<p>edit page</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it("puts edit in the header menu", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: ACTIVE }));
    openFirm();
    fireEvent.click(await screen.findByRole("button", { name: S.manageFirm }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.edit }));
    expect(await screen.findByText("edit page")).toBeInTheDocument();
  });

  it("shows the server's message when the delete fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) =>
      init.method === "DELETE"
        ? json(403, { error: { code: "forbidden", message: "مش مسموح" } })
        : json(200, { data: ACTIVE }),
    );
    openFirm();
    fireEvent.click(await screen.findByRole("button", { name: S.manageFirm }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
    fireEvent.click(screen.getByRole("button", { name: S.delete }));
    expect(await screen.findByText("مش مسموح")).toBeInTheDocument();
  });

  it("has no menu for a visitor", async () => {
    session.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, { data: { ...ACTIVE, can: { update: false, destroy: false, moderate: false, review: false } } }),
    );
    openFirm();
    await screen.findByText(ACTIVE.name);
    expect(screen.queryByRole("button", { name: S.manageFirm })).not.toBeInTheDocument();
  });
});
