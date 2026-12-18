import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Firm from "@/features/firms/Firm.jsx";
import MyFirms from "@/features/firms/MyFirms.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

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
