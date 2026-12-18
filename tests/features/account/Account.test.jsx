import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Account from "@/features/account/Account.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

const USER = testUser({ role: "firm_admin" });

function mockServer({ firmsFail = false } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/me")) return json(200, { data: USER });
    if (u.pathname.endsWith("/firms")) {
      return firmsFail
        ? json(500, { error: { code: "server_error", message: "تعذّر التحميل" } })
        : json(200, { data: [{ id: 1, name: "صيدلية النور" }], meta: { total: 7 } });
    }
    throw new Error(`unexpected ${u.pathname}`);
  });
}

const open = () =>
  render(
    <MemoryRouter>
      <Account />
    </MemoryRouter>,
  );

describe("Account profile", () => {
  beforeEach(() => {
    session.signIn({ token: "t", user: USER });
    vi.restoreAllMocks();
  });

  it("counts firms with the server's total and asks nothing about subscriptions", async () => {
    const spy = mockServer();
    open();
    expect(await screen.findByText("7")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(S.myFirms) })).toBeInTheDocument();
    expect(spy.mock.calls.some(([url]) => String(url).includes("subscription"))).toBe(false);
  });

  it("shows a retry, not zero firms, when loading fails", async () => {
    const spy = mockServer({ firmsFail: true });
    open();
    expect(await screen.findByText("تعذّر التحميل")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    spy.mockRestore();
    mockServer();
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByText("7")).toBeInTheDocument();
  });
});

describe("Appearance", () => {
  beforeEach(() => {
    session.clear();
    localStorage.removeItem("aghour.theme");
    document.documentElement.classList.remove("dark");
    vi.restoreAllMocks();
  });

  it("opens a dialog from حسابي and applies the choice at once", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: S.appearanceMenu }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: S.themeDark }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("aghour.theme")).toBe("dark");
    expect(screen.getByRole("radio", { name: S.themeDark })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: S.ok }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("الدعم والتواصل", () => {
  const config = (support, contact) => ({ features: {}, support, contact });
  const SUPPORT = { instapay: "village@instapay", instapay_link: null, vodafone_cash: null, message: null };

  beforeEach(() => {
    session.clear();
    vi.restoreAllMocks();
  });

  it("is hidden while the config is unknown or sends nothing", () => {
    __setAppConfigForTest(null);
    open();
    expect(screen.queryByText(S.sectionSupport)).not.toBeInTheDocument();
    __setAppConfigForTest(config(undefined, { facebook_url: "", whatsapp: " " }));
    expect(screen.queryByText(S.sectionSupport)).not.toBeInTheDocument();
  });

  it("shows each row only when its value is set", () => {
    __setAppConfigForTest(config(SUPPORT, { facebook_url: null, whatsapp: "01012345678" }));
    open();
    expect(screen.getByText(S.sectionSupport)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.supportMenu })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: S.contactFacebook })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: S.contactWhatsapp })).toHaveAttribute("href", "https://wa.me/201012345678");
  });

  it("links the Facebook page, without support when no account is set", () => {
    __setAppConfigForTest(
      config({ ...SUPPORT, instapay: null }, { facebook_url: "https://fb.test/v", whatsapp: null }),
    );
    open();
    expect(screen.queryByRole("button", { name: S.supportMenu })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: S.contactFacebook })).toHaveAttribute("href", "https://fb.test/v");
  });

  it("shows for a signed-in user too", async () => {
    session.signIn({ token: "t", user: USER });
    mockServer();
    __setAppConfigForTest(config(SUPPORT, null));
    open();
    expect(await screen.findByText("7")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.supportMenu })).toBeInTheDocument();
  });
});

describe("support card", () => {
  const SUPPORT = { instapay: "village@instapay", instapay_link: null, vodafone_cash: null, message: null };

  beforeEach(() => {
    session.clear();
    vi.restoreAllMocks();
  });

  it("shows for a guest only while support is offered", () => {
    __setAppConfigForTest({ features: {} });
    open();
    expect(screen.queryByText(S.supportCardTitle)).not.toBeInTheDocument();
    act(() => __setAppConfigForTest({ features: {}, support: SUPPORT }));
    expect(screen.getByRole("button", { name: new RegExp(S.supportCardTitle) })).toBeInTheDocument();
    // On the profile it has no close button.
    expect(screen.queryByRole("button", { name: S.supportCardClose })).not.toBeInTheDocument();
  });

  it("shows on the signed-in profile", async () => {
    session.signIn({ token: "t", user: USER });
    mockServer();
    __setAppConfigForTest({ features: {}, support: SUPPORT });
    open();
    expect(await screen.findByText("7")).toBeInTheDocument();
    expect(screen.getByText(S.supportCardTitle)).toBeInTheDocument();
  });
});
