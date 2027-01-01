import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import UserProfile from "@/features/users/UserProfile.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const PROFILE = {
  id: 7,
  name: "سعيد",
  verified: true,
  avatar_url: "/rails/a.webp",
  joined_at: "2024-03-05T10:00:00Z",
  firms_count: 1,
  articles_count: 0,
};
const listing = (id, title) => ({
  id,
  title,
  price: 100,
  price_type: "fixed",
  condition: "used",
  cover_thumb_url: null,
  category: { id: 2, name: "أجهزة", icon: null },
  location_note: null,
  created_at: new Date().toISOString(),
  is_favorite: false,
});
/** A server that knows `listings_count`, as a response. */
const withCounts = (counts) => json(200, { data: { ...PROFILE, ...counts } });
const callsTo = (spy, path) => spy.mock.calls.map(([u]) => new URL(String(u))).filter((u) => u.pathname.endsWith(path));
const listingsCalls = (spy) => callsTo(spy, "/listings");

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const firm = (id, owner_id, name) => ({
  id,
  name,
  owner_id,
  status: "active",
  category: { id: 1, name: "مطاعم", icon: null, icon_url: null },
});

/** Answers by path: the profile, then the firms and articles lists. */
function serve({ profile = json(200, { data: PROFILE }), firms = [], articles = [], listings = [] } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/users/7")) return profile.clone();
    if (u.pathname.endsWith("/firms")) return json(200, { data: firms, meta: { total_pages: 1 } });
    if (u.pathname.endsWith("/articles")) return json(200, { data: articles, meta: { total_pages: 1 } });
    if (u.pathname.endsWith("/listings")) return json(200, { data: listings, meta: { total_pages: 1 } });
    return json(404, {});
  });
}

const openProfile = (over) => {
  serve({ profile: json(200, { data: { ...PROFILE, ...over } }) });
  return open();
};

const open = () =>
  render(
    <MemoryRouter initialEntries={["/users/7"]}>
      <Routes>
        <Route path="/users/:id" element={<UserProfile />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  session.signIn({ token: "t", user: testUser({ id: 1 }) });
  vi.restoreAllMocks();
});

describe("UserProfile", () => {
  it("shows the name, badge, join date and counts", async () => {
    serve();
    open();
    expect(await screen.findByRole("heading", { name: "سعيد" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: S.badgeVerifiedUser })).toBeInTheDocument();
    expect(screen.getByText(S.joinedOn("2024/03/05"))).toBeInTheDocument();
    expect(screen.getByText("١")).toBeInTheDocument();
  });

  it("shows a stat only for what the person has", async () => {
    serve({ profile: withCounts({ firms_count: 0, articles_count: 3, listings_count: 0 }) });
    open();
    expect(await screen.findByText("٣")).toBeInTheDocument();
    expect(screen.queryByText("٠")).toBeNull();
    // Only the posts tab and its stat; the other labels are nowhere.
    expect(screen.queryByText(S.statFirms)).toBeNull();
    expect(screen.queryByText(S.statListings)).toBeNull();
    expect(screen.getAllByText(S.statPosts)).toHaveLength(2);
  });

  it("lets the name read in its own direction", async () => {
    serve();
    open();
    expect(await screen.findByRole("heading", { name: "سعيد" })).toHaveAttribute("dir", "auto");
  });

  it("asks for the user's firms and drops another owner's", async () => {
    const spy = serve({ firms: [firm(1, 7, "مطعم سعيد"), firm(2, 8, "محل غريب")] });
    open();
    expect(await screen.findByText("مطعم سعيد")).toBeInTheDocument();
    expect(screen.queryByText("محل غريب")).toBeNull();
    const firmsCall = spy.mock.calls.map(([u]) => new URL(String(u))).find((u) => u.pathname.endsWith("/firms"));
    expect(firmsCall.searchParams.get("f[owner_id_eq]")).toBe("7");
  });

  it("switches to posts and shows the empty text", async () => {
    serve({ profile: withCounts({ articles_count: 1 }), firms: [firm(1, 7, "مطعم سعيد")] });
    open();
    await screen.findByText("مطعم سعيد");
    fireEvent.click(screen.getByRole("tab", { name: S.statPosts }));
    expect(screen.getByRole("tab", { name: S.statPosts })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText(S.noPublicPosts)).toBeInTheDocument();
  });

  it("shows a listings tab with the person's listings", async () => {
    const spy = serve({
      profile: withCounts({ listings_count: 2 }),
      listings: [listing(11, "غسالة"), listing(12, "تلاجة")],
    });
    open();
    fireEvent.click(await screen.findByRole("tab", { name: S.statListings }));
    expect(await screen.findByRole("button", { name: /تلاجة/ })).toBeInTheDocument();
    expect(listingsCalls(spy)[0].searchParams.get("owner_id")).toBe("7");
    fireEvent.click(screen.getByRole("button", { name: /غسالة/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/market/11");
  });

  it("hides the listings tab when listings_count is missing", async () => {
    const spy = serve({ firms: [firm(1, 7, "مطعم سعيد")], listings: [listing(11, "غسالة")] });
    open();
    await screen.findByText("مطعم سعيد");
    expect(screen.queryByRole("tab", { name: S.statListings })).toBeNull();
    expect(screen.queryByText(S.statListings)).toBeNull();
    expect(listingsCalls(spy)).toHaveLength(0);
  });

  it("starts on the first tab that has something", async () => {
    const spy = serve({
      profile: withCounts({ firms_count: 0, articles_count: 0, listings_count: 2 }),
      listings: [listing(11, "غسالة")],
    });
    open();
    expect(await screen.findByRole("tab", { name: S.statListings })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(await screen.findByRole("button", { name: /غسالة/ })).toBeInTheDocument();
    expect(callsTo(spy, "/firms")).toHaveLength(0);
    expect(callsTo(spy, "/articles")).toHaveLength(0);
  });

  it("shows a quiet line when the person has nothing to list", async () => {
    const spy = serve({ profile: withCounts({ firms_count: 0, articles_count: 0, listings_count: 0 }) });
    open();
    expect(await screen.findByText(S.profileNothingPublic)).toHaveClass("text-muted");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByTestId("profile-stats")).toBeNull();
    expect(screen.queryByText("٠")).toBeNull();
    expect(callsTo(spy, "/firms")).toHaveLength(0);
    expect(callsTo(spy, "/articles")).toHaveLength(0);
  });

  it("shows counts in Arabic digits", async () => {
    serve({ profile: withCounts({ firms_count: 1200, articles_count: 3, listings_count: 25 }) });
    open();
    expect(await screen.findByText("١٬٢٠٠")).toBeInTheDocument();
    expect(screen.getByText("٣")).toBeInTheDocument();
    expect(screen.getByText("٢٥")).toBeInTheDocument();
  });

  it("opens the picture full screen", async () => {
    serve();
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.viewPhoto }));
    expect(screen.getByRole("dialog", { name: S.viewPhoto })).toBeInTheDocument();
  });

  it("says the profile is unavailable on 404", async () => {
    serve({ profile: json(404, { error: { code: "not_found", message: "العنصر غير موجود." } }) });
    open();
    expect(await screen.findByText(S.profileUnavailable)).toBeInTheDocument();
  });

  it("gives a supporter their own cover and tag, and nobody else", async () => {
    const { unmount } = openProfile({ supporter: { since: "2026-12-31" } });
    expect(await screen.findByText(S.supporter.tag)).toBeInTheDocument();
    expect(screen.getByTestId("supporter-cover")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.supporter.label })).toBeInTheDocument();
    unmount();
    openProfile({ supporter: null });
    expect(await screen.findByRole("heading", { name: PROFILE.name })).toBeInTheDocument();
    expect(screen.queryByText(S.supporter.tag)).not.toBeInTheDocument();
    expect(screen.queryByTestId("supporter-cover")).not.toBeInTheDocument();
  });
});
