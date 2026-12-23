import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { Api } from "@/api/endpoints";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { session } from "@/lib/session";
import { __setStoriesForTest } from "@/lib/stories/store";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { calledUrls, homeDto, mockHomeFetch } from "./mockHome";

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

const CATEGORY = { id: 2, name: "صيدليات", icon: null, icon_url: null };
const FIRM = {
  id: 9,
  name: "صيدلية الأمل",
  verified: true,
  category: { id: 2, name: "صيدليات", icon: null, icon_url: null },
};
const withCategories =
  (over = {}) =>
  () =>
    json(200, { data: homeDto({ categories: [CATEGORY], ...over }) });

const open = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  session.clear();
  localStorage.clear();
  vi.restoreAllMocks();
  __resetEmergencyForTest();
  __setStoriesForTest(null);
  vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
});

describe("Home data", () => {
  it("loads every section from GET /home alone", async () => {
    const spy = mockHomeFetch(withCategories());
    open();
    expect(await screen.findByText("صيدليات")).toBeInTheDocument();
    const paths = calledUrls(spy).map((u) => u.pathname.split("/").pop());
    expect(paths).toContain("home");
    for (const old of ["categories", "firms", "articles", "listings"]) expect(paths).not.toContain(old);
  });

  it("draws skeletons while GET /home has not answered", async () => {
    mockHomeFetch(() => new Promise(() => {}));
    open();
    expect(screen.getAllByLabelText(S.loading).length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByRole("button", { name: new RegExp(S.addYourFirm) })).toBeNull();
    expect(screen.queryByRole("button", { name: new RegExp(S.emergencyAll) })).toBeNull();
  });

  it("shows the error box with retry when GET /home fails and nothing is saved", async () => {
    let fail = true;
    mockHomeFetch(() => (fail ? json(500, { error: { message: "السيرفر واقع" } }) : withCategories()()));
    open();
    expect(await screen.findByText("السيرفر واقع")).toBeInTheDocument();
    expect(screen.queryByText(S.sectionCategories)).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByText("صيدليات")).toBeInTheDocument();
    expect(screen.queryByText("السيرفر واقع")).toBeNull();
  });

  it("shows the copy saved on the device, without its user, when GET /home fails", async () => {
    mockHomeFetch(withCategories({ user: { id: 5, first_name: "منى", unread_notifications_count: 3 } }));
    open().unmount();
    await waitFor(() => expect(localStorage.getItem("aghour.home")).toContain("صيدليات"));
    expect(JSON.parse(localStorage.getItem("aghour.home")).user).toBeNull();

    vi.restoreAllMocks();
    vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
    mockHomeFetch(() => json(500, {}));
    open();
    expect(screen.getByText("صيدليات")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: S.heyGuest })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: S.retry })).toBeNull());
  });

  it("builds Home from the older endpoints on a server without GET /home", async () => {
    const spy = mockHomeFetch(() => json(404, {}), {
      categories: () => json(200, { data: [CATEGORY] }),
      firms: () => json(200, { data: [FIRM] }),
    });
    open();
    expect(await screen.findByText("صيدلية الأمل")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "صيدليات" })).toBeInTheDocument();
    const firms = calledUrls(spy).find((u) => u.pathname.endsWith("/firms"));
    expect(firms.searchParams.get("sort")).toBe("random");
    expect(firms.searchParams.get("per_page")).toBe("6");
  });
});

describe("Home header and search", () => {
  it("greets a guest, shows the village and opens Explore with the search focused", async () => {
    mockHomeFetch();
    open();
    expect(screen.getByRole("heading", { name: S.heyGuest })).toBeInTheDocument();
    expect(screen.getByText(S.appName)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.searchHint }));
    expect(screen.getByTestId("where")).toHaveTextContent("/explore?focus=1");
  });

  it("shows the user's first name and the unread count on the bell", async () => {
    session.signIn({ token: "t", user: testUser({ name: "عبد الله محمد" }) });
    mockHomeFetch(undefined, { notifications: () => json(200, { data: [], meta: { unread_count: 12 } }) });
    open();
    expect(screen.getByRole("heading", { name: "عبد الله" })).toBeInTheDocument();
    const bell = await screen.findByRole("button", { name: S.notificationsUnreadDescription("١٢") });
    expect(bell).toHaveTextContent("٩+");
  });
});

describe("Home sections", () => {
  it("shows «الأقسام» with «عرض الكل», and a category opens Explore filtered", async () => {
    mockHomeFetch(withCategories());
    open();
    const section = (await screen.findByRole("heading", { name: S.sectionCategories })).closest("section");
    fireEvent.click(within(section).getByRole("button", { name: "صيدليات" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/explore?category=2");
  });

  it("opens Explore from the categories' «عرض الكل»", async () => {
    mockHomeFetch(withCategories());
    open();
    const section = (await screen.findByRole("heading", { name: S.sectionCategories })).closest("section");
    fireEvent.click(within(section).getByRole("button", { name: S.seeAll }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/explore$/);
  });

  it("opens the new-firm form from the add-firm card", async () => {
    mockHomeFetch();
    open();
    const card = await screen.findByRole("button", { name: new RegExp(S.addYourFirm) });
    expect(card).toHaveTextContent(S.homeAddFirmBody);
    fireEvent.click(card);
    expect(screen.getByTestId("where")).toHaveTextContent("/firms/new");
  });

  it("hides featured firms when GET /home has none", async () => {
    mockHomeFetch(withCategories());
    open();
    await screen.findByText("صيدليات");
    expect(screen.queryByText(S.featuredFirms)).toBeNull();
  });

  it("shows featured firms as tiles that open the firm", async () => {
    mockHomeFetch(withCategories({ featured_businesses: [FIRM] }));
    open();
    const section = (await screen.findByRole("heading", { name: S.featuredFirms })).closest("section");
    fireEvent.click(within(section).getByRole("button", { name: /صيدلية الأمل/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/firms/9");
  });
});

describe("Home emergency card", () => {
  it("shows 3 urgent numbers once Home has loaded, and opens the directory", async () => {
    mockHomeFetch();
    open();
    const card = await screen.findByRole("button", { name: new RegExp(S.emergencyAll) });
    expect(card).toHaveTextContent(S.emergencyNumbers);
    for (const n of ["123", "122", "180"]) expect(card).toHaveTextContent(n);
    expect(card.querySelectorAll("a")).toHaveLength(0);
    await waitFor(() => expect(Api.emergencyNumbers).toHaveBeenCalled());
    fireEvent.click(card);
    expect(screen.getByTestId("where")).toHaveTextContent("/emergency");
  });
});

describe("Home banners", () => {
  beforeEach(() => session.signIn({ token: "t", user: testUser() }));

  it("shows the banners from GET home_banners", async () => {
    const spy = mockHomeFetch(undefined, {
      home_banners: () =>
        json(200, { data: [{ id: 1, title: "عرض", description: "خصم", image_url: "/i.jpg", destination: null }] }),
    });
    open();
    expect(await screen.findByRole("region", { name: S.homeBanners })).toBeInTheDocument();
    expect(screen.getByText("خصم")).toBeInTheDocument();
    const call = calledUrls(spy).find((u) => u.pathname.endsWith("/home_banners"));
    expect(call.searchParams.get("per_page")).toBe("10");
  });

  it("hides a failed banners call and still shows the rest of Home", async () => {
    mockHomeFetch(withCategories(), { home_banners: () => json(500, { error: { message: "boom" } }) });
    open();
    expect(await screen.findByText("صيدليات")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: S.homeBanners })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Home stories", () => {
  const GROUP = {
    author: { id: 12, name: "منى", verified: false, avatar_url: null },
    stories: [{ id: 1, text: "أهلاً", background: "green", image_url: null, expires_at: "2999-01-01T00:00:00Z" }],
  };
  const stories = () => json(200, { data: [GROUP], meta: { can_post: false, next_post_at: null } });
  const banner = { id: 1, title: "عرض", image_url: "/i.jpg", video_url: null, destination: null };
  const circle = () => screen.findByRole("button", { name: S.storyOfNew("منى") });

  it("shows the row before the banners", async () => {
    mockHomeFetch(withCategories(), { stories, home_banners: () => json(200, { data: [banner] }) });
    open();
    const row = await circle();
    const image = await waitFor(() => {
      const img = document.querySelector('img[src$="/i.jpg"]');
      expect(img).not.toBeNull();
      return img;
    });
    expect(row.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no error when the stories fail", async () => {
    const spy = mockHomeFetch(withCategories(), {
      stories: () => json(500, { error: { message: "القصص واقعة" } }),
    });
    open();
    expect(await screen.findByText("صيدليات")).toBeInTheDocument();
    await waitFor(() => expect(calledUrls(spy).some((u) => u.pathname.endsWith("/stories"))).toBe(true));
    expect(screen.queryByText("القصص واقعة")).toBeNull();
    expect(screen.queryByRole("button", { name: S.retry })).toBeNull();
  });

  it("reloads the stories when another user signs in", async () => {
    const spy = mockHomeFetch(withCategories(), { stories });
    open();
    await circle();
    const count = () => calledUrls(spy).filter((u) => u.pathname.endsWith("/stories")).length;
    const before = count();
    act(() => session.signIn({ token: "t", user: testUser() }));
    await waitFor(() => expect(count()).toBe(before + 1));
    expect(await circle()).toBeInTheDocument();
  });

  it("reloads the stories on pull to refresh", async () => {
    const spy = mockHomeFetch(withCategories(), { stories });
    open();
    const row = await circle();
    const count = () => calledUrls(spy).filter((u) => u.pathname.endsWith("/stories")).length;
    const before = count();
    fireEvent.touchStart(row, { touches: [{ clientY: 0 }] });
    fireEvent.touchMove(row, { touches: [{ clientY: 300 }] });
    fireEvent.touchEnd(row);
    await waitFor(() => expect(count()).toBe(before + 1));
  });
});
