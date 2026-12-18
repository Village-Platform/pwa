import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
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
const firm = (id, owner_id, name) => ({
  id,
  name,
  owner_id,
  status: "active",
  category: { id: 1, name: "مطاعم", icon: null, icon_url: null },
});

/** Answers by path: the profile, then the firms and articles lists. */
function serve({ profile = json(200, { data: PROFILE }), firms = [], articles = [] } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/users/7")) return profile.clone();
    if (u.pathname.endsWith("/firms")) return json(200, { data: firms, meta: { total_pages: 1 } });
    if (u.pathname.endsWith("/articles")) return json(200, { data: articles, meta: { total_pages: 1 } });
    return json(404, {});
  });
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/users/7"]}>
      <Routes>
        <Route path="/users/:id" element={<UserProfile />} />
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
    expect(screen.getByRole("img", { name: S.verified })).toBeInTheDocument();
    expect(screen.getByText(S.joinedOn("2024/03/05"))).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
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
    serve({ firms: [firm(1, 7, "مطعم سعيد")] });
    open();
    await screen.findByText("مطعم سعيد");
    fireEvent.click(screen.getByRole("tab", { name: S.statPosts }));
    expect(screen.getByRole("tab", { name: S.statPosts })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText(S.noPublicPosts)).toBeInTheDocument();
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
});
