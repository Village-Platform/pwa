import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Account from "@/features/account/Account.jsx";
import AddSheetHost from "@/components/AddSheet.jsx";
import { __setFeaturesForTest } from "@/lib/features";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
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
    if (path.endsWith("/subscriptions")) {
      return json(200, {
        data: [{ id: 3, status: "active", state: "current", days_left: 10, plan: { name: "شهري", duration_days: 30 } }],
      });
    }
    throw new Error(`unexpected ${path}`);
  });
}

function Where() {
  const { pathname, search } = useLocation();
  return <p>at {pathname + search}</p>;
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/account"]}>
      <Routes>
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <AddSheetHost />
    </MemoryRouter>,
  );

const stat = (label) => screen.getByText(label, { selector: "span.text-xs" }).closest("button");
const openSettings = () => {
  fireEvent.click(screen.getByRole("button", { name: S.settings }));
  return screen.getByRole("dialog", { name: S.settings });
};

describe("Account profile", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    session.signIn({ token: "t", user: USER });
    __setFeaturesForTest({ plans: false });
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

describe("Settings sheet", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    session.signIn({ token: "t", user: USER });
    __setFeaturesForTest({ plans: false });
  });

  it("opens My listings", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(within(openSettings()).getByRole("button", { name: S.marketMyListings }));
    expect(screen.getByText("at /my-listings")).toBeInTheDocument();
  });

  it("keeps every account row", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    const sheet = within(openSettings());
    for (const label of [S.favoritesTitle, S.notifications, S.appearanceMenu, S.changePassword, S.aboutApp]) {
      expect(sheet.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(sheet.getByRole("link", { name: S.androidApp })).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: S.reviewQueue })).not.toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: S.subscriptionAndPlans })).not.toBeInTheDocument();
    fireEvent.click(sheet.getByRole("button", { name: S.deleteAccount }));
    expect(screen.getByText("at /delete-account")).toBeInTheDocument();
  });

  it("asks before logging out", async () => {
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(within(openSettings()).getByRole("button", { name: S.logout }));
    expect(screen.getByText(S.logoutConfirmTitle)).toBeInTheDocument();
    expect(session.get().user).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: S.cancel }));
    expect(screen.queryByText(S.logoutConfirmTitle)).not.toBeInTheDocument();
  });

  it("has the plan card and plans rows only with the flag", async () => {
    __setFeaturesForTest({ plans: true });
    mockServer();
    open();
    await screen.findByText(FIRM.name);
    const sheet = within(openSettings());
    expect(await sheet.findByText(S.planNamed("شهري"))).toBeInTheDocument();
    expect(sheet.queryByText(S.subscribeNow)).not.toBeInTheDocument();
    expect(sheet.getByRole("button", { name: S.subscriptionAndPlans })).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: S.paymentsHistory })).toBeInTheDocument();
  });

  it("shows the review queue to reviewers", async () => {
    const admin = testUser({ role: "admin" });
    session.signIn({ token: "t", user: admin });
    mockServer({ user: admin });
    open();
    await screen.findByText(FIRM.name);
    fireEvent.click(within(openSettings()).getByRole("button", { name: S.reviewQueue }));
    expect(screen.getByText("at /review")).toBeInTheDocument();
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
