import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import Firm from "@/features/firms/Firm.jsx";
import MyFirms from "@/features/firms/MyFirms.jsx";
import { track } from "@/lib/analytics";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { session } from "@/lib/session";
import { shareUrl } from "@/lib/shareTexts";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { setFood } from "../food/fixtures";

vi.mock("@/lib/analytics", async (importOriginal) => ({ ...(await importOriginal()), track: vi.fn() }));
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
  vi.mocked(track).mockClear();
  act(() => __setAppConfigForTest(null));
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
  it("routes «الطريق» to Google Maps directions", async () => {
    openFirm(PLACED);
    const tile = await screen.findByRole("link", { name: S.directions });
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

  it("shares name, category, address, phone and the place's own link only", async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    openFirm(PLACED);
    fireEvent.click(await screen.findByRole("button", { name: S.share }));
    expect(share.mock.calls[0][0].text).toMatch(/^صيدلية النور\nصيدليات\nشارع المحطة\n01012345678\n\n/);
    expect(share.mock.calls[0][0].text).toContain(S.shareSignature);
    expect(share.mock.calls[0][0].text.match(/https?:\/\/\S+/g)).toEqual([shareUrl(`firms/${PLACED.id}`)]);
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

describe("firm page layout (Android FirmDetailScreen)", () => {
  it("shows the category as a pill, not «category · address»", async () => {
    openFirm(PLACED);
    await screen.findByRole("heading", { name: PLACED.name, level: 1 });
    expect(screen.getByText("صيدليات")).toBeInTheDocument();
    expect(screen.queryByText("·")).not.toBeInTheDocument();
  });

  it("greys the call and WhatsApp buttons without a number", async () => {
    openFirm({ ...PLACED, phone: null, whatsapp: null });
    await screen.findByRole("heading", { name: PLACED.name, level: 1 });
    expect(screen.queryByRole("link", { name: S.call })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: S.whatsapp })).not.toBeInTheDocument();
    expect(screen.getByText(S.call).closest("[aria-disabled]")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: S.directions })).toBeInTheDocument();
  });

  it("lists address, hours and phone with labels, and copies the address", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openFirm({ ...PLACED, working_hours: "من ٩ الصبح لـ ١١ بالليل" });
    expect(await screen.findByText(S.address)).toBeInTheDocument();
    expect(screen.getByText(S.workingHours)).toBeInTheDocument();
    expect(screen.getByText("من ٩ الصبح لـ ١١ بالليل")).toBeInTheDocument();
    expect(screen.getByText(S.phone)).toBeInTheDocument();
    const copyButtons = screen.getAllByRole("button", { name: S.copy });
    expect(copyButtons).toHaveLength(2);
    fireEvent.click(copyButtons[0]);
    expect(writeText).toHaveBeenCalledWith("شارع المحطة");
    fireEvent.click(copyButtons[1]);
    expect(writeText).toHaveBeenLastCalledWith("01012345678");
    delete navigator.clipboard;
  });

  it("says the owner has not added hours, and leaves out a missing address and phone", async () => {
    openFirm({ ...PLACED, address: null, phone: null, working_hours: null });
    expect(await screen.findByText(S.noWorkingHours)).toBeInTheDocument();
    expect(screen.queryByText(S.address)).not.toBeInTheDocument();
    expect(screen.queryByText(S.phone)).not.toBeInTheDocument();
  });

  it("puts the description in a card under «عن المنشأة»", async () => {
    openFirm({ ...PLACED, description: "أدوية ومستلزمات" });
    expect(await screen.findByRole("heading", { name: S.aboutFirm })).toBeInTheDocument();
    expect(screen.getByText("أدوية ومستلزمات")).toBeInTheDocument();
    expect(document.querySelector("hr")).toBeNull();
  });

  it("orders the header buttons back, share, heart like Android", async () => {
    openFirm(PLACED);
    await screen.findByRole("heading", { name: PLACED.name, level: 1 });
    const back = screen.getByRole("button", { name: S.back });
    const bar = back.parentElement;
    const names = within(bar)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([S.back, S.share, S.favoriteAdd]);
  });

  it("shows the mark without photos, and a photo pager that opens the viewer with them", async () => {
    openFirm(PLACED);
    await screen.findByRole("heading", { name: PLACED.name, level: 1 });
    expect(screen.queryByRole("button", { name: S.viewPhoto })).not.toBeInTheDocument();
    expect(document.querySelector('img[src*="brand_scene"]')).toBeNull();
    expect(document.querySelector('img[src*="mark_green"]')).not.toBeNull();
  });

  it("pages through photo attachments", async () => {
    openFirm({
      ...PLACED,
      attachments: [
        { id: 1, url: "/rails/a.jpg" },
        { id: 2, url: "/rails/b.jpg" },
      ],
    });
    const photos = await screen.findAllByRole("button", { name: S.viewPhoto });
    expect(photos).toHaveLength(2);
    expect(screen.getByText(S.imageCounter(1, 2))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.imageCounter(2, 2) }));
    expect(screen.getByRole("button", { name: S.imageCounter(2, 2) })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(photos[1]);
    expect(screen.getByRole("dialog", { name: S.viewPhoto })).toBeInTheDocument();
  });
});

describe("firm photo shape", () => {
  it("shows the whole photo and drops the mark once it has loaded", async () => {
    openFirm({ ...PLACED, attachments: [{ id: 1, url: "/rails/a.jpg" }] });
    const slide = await screen.findByRole("button", { name: S.viewPhoto });
    const img = slide.querySelector('img[src$="/rails/a.jpg"]');
    expect(img).toHaveClass("object-contain");
    expect(img).not.toHaveClass("object-cover");
    expect(slide.querySelector('img[src*="mark_"]')).not.toBeNull();
    fireEvent.load(img);
    expect(slide.querySelector('img[src*="mark_"]')).toBeNull();
  });
});

describe("firm opening hours (Android FirmDetailScreen)", () => {
  it("shows the server's status line and the week from the hours", async () => {
    openFirm({
      ...PLACED,
      working_hours: "نص قديم",
      is_open_now: true,
      status_text: "مفتوح · بيقفل ٩ م",
      hours: [
        { day_of_week: 0, opens_at: "09:00", closes_at: "21:00" },
        { day_of_week: 6, is_closed: true },
      ],
    });
    const lines = await screen.findAllByText("مفتوح · بيقفل ٩ م");
    expect(lines.length).toBe(2); // beside the category, and as the hours row
    expect(lines[0]).toHaveClass("text-ok");
    expect(screen.queryByText("نص قديم")).not.toBeInTheDocument();
    const week = screen.getByRole("list", { name: S.hoursWeek });
    expect(week.querySelectorAll("li")).toHaveLength(7);
    expect(week).toHaveTextContent("٩:٠٠ ص – ٩:٠٠ م");
    expect(week).toHaveTextContent(S.hoursClosedDay);
  });

  it("keeps the free-text hours when the firm has no structured hours", async () => {
    openFirm({ ...PLACED, working_hours: "من ٩ لـ ١١", status_text: null, hours: [] });
    expect(await screen.findByText("من ٩ لـ ١١")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: S.hoursWeek })).not.toBeInTheDocument();
  });
});

function Menu() {
  const { pathname } = useLocation();
  return <p data-testid="menu">{`${useNavigationType()} ${pathname}`}</p>;
}

describe("firm that delivers food (#36)", () => {
  const DELIVERS = { ...PLACED, food_restaurant_slug: "pizza-hawa" };
  const orderButton = () => screen.queryByRole("button", { name: S.firmOrderFood });
  const menuButton = () => screen.queryByRole("button", { name: S.firmSeeMenu });
  const loaded = () => screen.findByRole("link", { name: S.directions });

  function open(firm) {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: firm }));
    render(
      <MemoryRouter initialEntries={[`/firms/${firm.id}`]}>
        <Routes>
          <Route path="/firms/:id" element={<Firm />} />
          <Route path="/food/restaurants/:slug" element={<Menu />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("shows «اطلب أكل» on a firm that delivers and opens its menu", async () => {
    setFood({ ordering: true });
    open(DELIVERS);
    fireEvent.click(await screen.findByRole("button", { name: S.firmOrderFood }));
    // A push, so Back returns to the firm.
    expect(screen.getByTestId("menu")).toHaveTextContent("PUSH /food/restaurants/pizza-hawa");
    expect(track).toHaveBeenCalledWith("food_opened", { entry: "firm", firm_id: DELIVERS.id });
  });

  it("says «شوف المنيو» when only browsing is on", async () => {
    setFood();
    open(DELIVERS);
    await loaded();
    expect(menuButton()).toBeInTheDocument();
    expect(orderButton()).not.toBeInTheDocument();
  });

  it("hides the button when food is off or the config is unknown", async () => {
    open(DELIVERS);
    await loaded();
    expect(orderButton()).not.toBeInTheDocument();
    expect(menuButton()).not.toBeInTheDocument();
    setFood({ browsing: false });
    expect(orderButton()).not.toBeInTheDocument();
    expect(menuButton()).not.toBeInTheDocument();
  });

  it.each([
    ["a null slug", { ...PLACED, food_restaurant_slug: null }],
    ["no slug key", PLACED],
  ])("shows no button on a firm without a restaurant (%s)", async (_, firm) => {
    setFood({ ordering: true });
    open(firm);
    await loaded();
    expect(orderButton()).not.toBeInTheDocument();
    expect(menuButton()).not.toBeInTheDocument();
  });
});
