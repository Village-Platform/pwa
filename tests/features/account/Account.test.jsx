import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Account from "@/features/account/Account.jsx";
import Settings from "@/features/account/Settings";
import AddSheetHost from "@/components/AddSheet.jsx";
import RequireUser from "@/components/RequireUser.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { APP_VERSION } from "@/lib/version";
import { json, testUser } from "../../helpers";

const USER = testUser({ role: "firm_admin" });
const CATEGORY = { id: 2, name: "صيدليات", icon: null, icon_url: null };
const FIRM = { id: 1, name: "صيدلية النور", status: "pending", rejection_reason: null, category: CATEGORY };
const SAVED = { id: 8, name: "مخبز الأمل", status: "active", rejection_reason: null, category: CATEGORY };
const POST = { id: 5, title: "افتتاح المدرسة", body: "", kind: "news", published_at: null, review_status: "pending" };
const fail = () => json(500, { error: { code: "server_error", message: "تعذّر التحميل" } });

/** Answers each call of the profile; `failing` names the lists that fail. */
function mockServer({ user = USER, failing = [], favorites = [SAVED] } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = new URL(url);
    const path = u.pathname;
    if (path.endsWith("/me")) return json(200, { data: user });
    if (path.endsWith("/me/favorites/firms")) {
      return failing.includes("favorites")
        ? fail()
        : json(200, { data: favorites, meta: { total: favorites.length ? 3 : 0 } });
    }
    if (path.endsWith("/firms")) {
      return failing.includes("firms") ? fail() : json(200, { data: [FIRM], meta: { total: 7 } });
    }
    if (path.endsWith("/articles")) {
      return failing.includes("posts") ? fail() : json(200, { data: [POST], meta: { total: 4 } });
    }
    throw new Error(`unexpected ${path}`);
  });
}

function Where() {
  const { pathname, search } = useLocation();
  return <p>at {pathname + search}</p>;
}

function GoBack() {
  const nav = useNavigate();
  return <p data-testid="go-back" onClick={() => nav(-1)} />;
}

const openAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account" element={<Account />} />
        <Route
          path="/settings"
          element={
            <RequireUser>
              <Settings />
            </RequireUser>
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
      <GoBack />
      <AddSheetHost />
    </MemoryRouter>,
  );
const open = () => openAt("/account");

afterEach(() => act(() => __setAppConfigForTest(null)));

const stat = (label) => screen.getByText(label, { selector: "span.text-xs" }).closest("button");
const openSettings = () => {
  fireEvent.click(screen.getByRole("button", { name: S.settings }));
  expect(screen.getByRole("heading", { name: S.settings })).toBeInTheDocument();
};

describe("Account profile", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    session.signIn({ token: "t", user: USER });
  });

  it("shows the server's totals and the firms tab with each status", async () => {
    mockServer();
    open();
    expect(await screen.findByText("7")).toBeInTheDocument();
    expect(within(stat(S.statFavorites)).getByText("3")).toBeInTheDocument();
    expect(within(stat(S.statPosts)).getByText("4")).toBeInTheDocument();
    expect(screen.getByText(FIRM.name)).toBeInTheDocument();
    expect(screen.getByText(S.firmStatus.pending)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.manage }));
    expect(screen.getByText("at /my-firms")).toBeInTheDocument();
  });

  it("switches tabs from a stat and from the tab row", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(stat(S.statPosts));
    expect(screen.getByRole("tab", { name: S.tabMyPosts })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(POST.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: S.tabFavorites }));
    expect(screen.getByText(SAVED.name)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.manage }));
    expect(screen.getByText("at /favorites?tab=firms")).toBeInTheDocument();
  });

  it("opens My articles from the posts tab", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(screen.getByRole("tab", { name: S.tabMyPosts }));
    fireEvent.click(screen.getByRole("button", { name: S.manage }));
    expect(screen.getByText("at /my-articles")).toBeInTheDocument();
  });

  it("says how to save a firm when there are no favorites", async () => {
    mockServer({ favorites: [] });
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(screen.getByRole("tab", { name: S.tabFavorites }));
    expect(screen.getByText(S.emptyFavorites)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.manage })).not.toBeInTheDocument();
  });

  it("shows the lists that loaded when one fails", async () => {
    mockServer({ failing: ["firms"] });
    open();
    expect(await screen.findByText(S.emptyMyFirms)).toBeInTheDocument();
    expect(within(stat(S.statPosts)).getByText("4")).toBeInTheDocument();
    expect(screen.queryByText("تعذّر التحميل")).not.toBeInTheDocument();
  });

  it("shows a retry, not zeros, when every list fails", async () => {
    const spy = mockServer({ failing: ["firms", "posts", "favorites"] });
    open();
    expect(await screen.findByText("تعذّر التحميل")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    spy.mockRestore();
    mockServer();
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByText("7")).toBeInTheDocument();
  });

  it("opens the add sheet from «ضيف جديد»", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(screen.getByRole("button", { name: S.addNew }));
    expect(screen.getByRole("dialog", { name: S.addSheetTitle })).toBeInTheDocument();
  });

  it("opens Edit profile from the picture when there is none, and the viewer when there is", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(screen.getAllByRole("button", { name: S.changePhoto })[0]);
    expect(screen.getByText("at /edit-profile")).toBeInTheDocument();
  });

  it("shows the picture full screen", async () => {
    const withPhoto = testUser({ role: "firm_admin", avatar_url: "/a.jpg" });
    session.signIn({ token: "t", user: withPhoto });
    mockServer({ user: withPhoto });
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(screen.getByRole("button", { name: S.viewPhoto }));
    expect(screen.getByRole("dialog", { name: S.viewPhoto })).toBeInTheDocument();
  });
});

describe("Profile shortcuts", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    session.signIn({ token: "t", user: USER });
  });

  it.each([
    [S.marketMyListings, "/my-listings"],
    [S.favoritesTitle, "/favorites"],
  ])("opens %s in one tap", async (label, path) => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.getByText(`at ${path}`)).toBeInTheDocument();
  });

  it("lists «طلباتي» first while food ordering is on", async () => {
    __setAppConfigForTest({ features: { food_ordering: true }, dorfsys_api_url: "https://api.dorfsys.test" });
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    const orders = screen.getByRole("button", { name: S.foodMyOrders });
    expect(within(orders.parentElement).getAllByRole("button")[0]).toBe(orders);
    fireEvent.click(orders);
    expect(screen.getByText("at /food/orders")).toBeInTheDocument();
  });

  it("has no «طلباتي» while food ordering is off", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    expect(screen.queryByRole("button", { name: S.foodMyOrders })).not.toBeInTheDocument();
  });

  it("shows the review queue to reviewers only", async () => {
    mockServer();
    const { unmount } = open();
    await screen.findByText(FIRM.name);
    expect(screen.queryByRole("button", { name: S.reviewQueue })).not.toBeInTheDocument();
    unmount();

    vi.restoreAllMocks();
    const admin = testUser({ role: "admin" });
    session.signIn({ token: "t", user: admin });
    mockServer({ user: admin });
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(screen.getByRole("button", { name: S.reviewQueue }));
    expect(screen.getByText("at /review")).toBeInTheDocument();
  });
});

describe("Settings page", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    session.signIn({ token: "t", user: USER });
  });

  it("opens from the gear, and Back returns to the profile", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    openSettings();
    fireEvent.click(screen.getByTestId("go-back"));
    expect(await screen.findByText(FIRM.name)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: S.settings })).not.toBeInTheDocument();
  });

  it("keeps every account row, in its group", () => {
    openAt("/settings");
    const group = (title) => within(screen.getByRole("heading", { name: title }).closest("section"));
    expect(group(S.sectionAccount).getByRole("button", { name: S.changePassword })).toBeInTheDocument();
    for (const label of [S.notifications, S.appearanceMenu, S.aboutApp]) {
      expect(group(S.sectionApp).getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(group(S.sectionApp).getByRole("link", { name: S.androidApp })).toBeInTheDocument();
    // The user's own content and the review queue are on the profile.
    for (const label of [S.marketMyListings, S.favoritesTitle, S.reviewQueue]) {
      expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
    }
    // Sign out, then delete account, end the page.
    const buttons = screen.getAllByRole("button");
    expect(buttons.at(-2)).toHaveAccessibleName(S.logout);
    expect(buttons.at(-1)).toHaveAccessibleName(S.deleteAccount);
  });

  it.each([
    [S.changePassword, "/change-password"],
    [S.notifications, "/notifications"],
    [S.deleteAccount, "/delete-account"],
  ])("opens %s", (label, path) => {
    openAt("/settings");
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.getByText(`at ${path}`)).toBeInTheDocument();
  });

  it("opens the appearance and about dialogs", () => {
    openAt("/settings");
    fireEvent.click(screen.getByRole("button", { name: S.appearanceMenu }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: S.ok }));
    fireEvent.click(screen.getByRole("button", { name: S.aboutApp }));
    expect(within(screen.getByRole("dialog")).getByText(new RegExp(APP_VERSION))).toBeInTheDocument();
  });

  it("asks before logging out", () => {
    openAt("/settings");
    fireEvent.click(screen.getByRole("button", { name: S.logout }));
    expect(screen.getByText(S.logoutConfirmTitle)).toBeInTheDocument();
    expect(session.get().user).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: S.cancel }));
    expect(screen.queryByText(S.logoutConfirmTitle)).not.toBeInTheDocument();
    expect(session.get().user).toBeTruthy();
  });

  it("logs out to the guest's حسابي, not to Login", async () => {
    mockServer();
    openAt("/settings");
    fireEvent.click(screen.getByRole("button", { name: S.logout }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: S.logout }));
    expect(await screen.findByText(S.guestProfileTitle)).toBeInTheDocument();
    expect(session.get().user).toBeNull();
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
    expect(screen.getByText(S.sectionApp)).toBeInTheDocument();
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
    await screen.findByText(FIRM.name);
    openSettings();
    expect(screen.getByRole("heading", { name: S.sectionContact })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.supportMenu })).toBeInTheDocument();
    act(() => __setAppConfigForTest(config(undefined, null)));
    expect(screen.queryByRole("heading", { name: S.sectionContact })).not.toBeInTheDocument();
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
    await screen.findByText(FIRM.name);
    expect(screen.getByText(S.supportCardTitle)).toBeInTheDocument();
  });
});
