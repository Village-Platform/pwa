import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { routes as searchRoutes } from "@/features/search/routes.jsx";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";
import { restaurant, setFood } from "../food/fixtures.jsx";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const FIRM = { id: 9, name: "كافيه النيل", category: { id: 2, name: "كافيهات" } };
const LISTING = {
  id: 7,
  title: "ماكينة قهوة",
  price: 4500,
  price_type: "fixed",
  condition: "used",
  cover_thumb_url: null,
  category: { id: 2, name: "أجهزة" },
  created_at: new Date().toISOString(),
};
const ARTICLE = {
  id: 5,
  title: "افتتاح قهوة جديدة",
  body: "نص الخبر",
  review_status: "approved",
  published_at: "2026-01-01T00:00:00Z",
};
const group = (items = [], over = {}) => ({ items, total: items.length, approximate: false, ...over });
const results = (over = {}) => ({ data: { firms: group(), listings: group(), articles: group(), ...over } });

/** Answers per path; `restaurants` is DorfSys. Each may be a function of the URL. */
let fetchSpy;
function mockApi({ search = () => json(200, results()), articles, restaurants } = {}) {
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.host === "api.dorfsys.test") return restaurants(url);
    if (url.pathname.endsWith("/search")) return search(url);
    if (url.pathname.endsWith("/articles")) return articles(url);
    throw new Error(`unexpected request: ${url}`);
  });
}
const calls = (part) => fetchSpy.mock.calls.map(([u]) => new URL(String(u))).filter((u) => u.href.includes(part));

function Where() {
  const l = useLocation();
  const nav = useNavigate();
  return (
    <>
      <p data-testid="where">{decodeURIComponent(l.pathname + l.search)}</p>
      <button onClick={() => nav(-1)}>go back</button>
    </>
  );
}
const open = (entry = "/search") =>
  render(
    <MemoryRouter initialEntries={["/", entry]} initialIndex={1}>
      <Where />
      <Routes>
        {searchRoutes.map((r) => (
          <Route key={r.path} path={r.path} element={r.element} />
        ))}
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );
const where = () => screen.getByTestId("where").textContent;
const box = () => screen.getByRole("searchbox");
const type = (value) => fireEvent.change(box(), { target: { value } });
const headings = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubEnv("DEV", false);
  __clearDorfsysMemory();
  __resetEmergencyForTest();
  session.signIn({ token: "t", user: testUser() });
  setFood({ browsing: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  __setAppConfigForTest(null);
});

describe("Search", () => {
  it("opens empty with the field focused and asks for nothing", () => {
    setFood();
    mockApi();
    open();
    expect(box()).toHaveFocus();
    expect(screen.getByText(S.searchStart)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("asks once, 350 ms after the typing stops, and keeps the words in the URL", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi();
    open();
    type("قه");
    await act(() => vi.advanceTimersByTimeAsync(200));
    type("قهوه");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(calls("/search")).toHaveLength(0);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(calls("/search").map((u) => u.searchParams.get("q"))).toEqual(["قهوه"]);
    expect(where()).toBe("/search?q=قهوه");
  });

  it("shows the groups in order, with the restaurants and the emergency numbers", async () => {
    setFood();
    mockApi({
      search: () =>
        json(200, results({ firms: group([FIRM]), listings: group([LISTING]), articles: group([ARTICLE]) })),
      restaurants: () => json(200, { restaurants: [restaurant({ name: "إسعاف البطون" }), restaurant({ slug: "x" })] }),
    });
    open("/search?q=اسعاف");
    expect(await screen.findByText("إسعاف البطون")).toBeInTheDocument();
    await screen.findByRole("button", { name: FIRM.name });
    expect(headings()).toEqual([S.searchFirms, S.searchMarket, S.searchRestaurants, S.searchNews, S.emergencyNumbers]);
    expect(screen.queryByText("بيتزا حوا")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /اتصل بـ.*إسعاف/ })[0]).toHaveAttribute(
      "href",
      expect.stringMatching(/^tel:/),
    );
    // Everything of each kind is on screen: no «عرض الكل».
    expect(screen.queryByRole("button", { name: /عرض الكل/ })).not.toBeInTheDocument();
  });

  it("leaves out a kind with no results", async () => {
    mockApi({ search: () => json(200, results({ firms: group([FIRM]) })) });
    open("/search?q=كافيه");
    await screen.findByRole("button", { name: FIRM.name });
    expect(headings()).toEqual([S.searchFirms]);
  });

  it.each([
    ["firms", { firms: group([FIRM], { total: 12 }) }, "/explore?q=قهوه"],
    ["listings", { listings: group([LISTING], { total: 12 }) }, "/market?q=قهوه"],
    ["articles", { articles: group([ARTICLE], { total: 12 }) }, "/search?q=قهوه&type=articles"],
  ])("«عرض الكل» on %s opens all of them with the same words", async (_kind, over, to) => {
    mockApi({ search: () => json(200, results(over)), articles: () => json(200, { data: [], meta: {} }) });
    open("/search?q=قهوه");
    fireEvent.click(await screen.findByRole("button", { name: "عرض الكل (١٢)" }));
    expect(where()).toBe(to);
  });

  it("lists every matching article, page by page, with type=articles", async () => {
    mockApi({
      articles: () => json(200, { data: [ARTICLE], meta: { total: 1, total_pages: 1, approximate: true } }),
    });
    open("/search?q=قهوه&type=articles");
    expect(await screen.findByText(ARTICLE.title)).toBeInTheDocument();
    expect(screen.getByText(S.closeResults)).toBeInTheDocument();
    expect(calls("/articles").map((u) => [u.searchParams.get("q"), u.searchParams.get("page")])).toEqual([
      ["قهوه", "1"],
    ]);
    expect(calls("/search")).toHaveLength(0);
  });

  it("asks for no articles without words, with type=articles", () => {
    mockApi();
    open("/search?type=articles");
    expect(screen.getByText(S.searchStart)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("says so when nothing matches anywhere, once the restaurants have answered too", async () => {
    setFood();
    let answer;
    mockApi({ restaurants: () => new Promise((resolve) => (answer = resolve)) });
    open("/search?q=زززز");
    await waitFor(() => expect(answer).toBeDefined());
    await act(async () => {});
    expect(screen.queryByText(S.searchNoResults("زززز"))).not.toBeInTheDocument();
    await act(async () => answer(json(200, { restaurants: [restaurant()] })));
    expect(await screen.findByText(S.searchNoResults("زززز"))).toBeInTheDocument();
  });

  it("marks only the kind whose results are close", async () => {
    mockApi({
      search: () => json(200, results({ firms: group([FIRM], { approximate: true }), listings: group([LISTING]) })),
    });
    open("/search?q=كافية");
    const firms = await screen.findByRole("region", { name: S.searchFirms });
    expect(within(firms).getByText(S.closeResults)).toBeInTheDocument();
    expect(screen.getAllByText(S.closeResults)).toHaveLength(1);
  });

  it("keeps the newer words' results when an older answer comes last", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const answers = {};
    mockApi({
      search: (url) => new Promise((resolve) => (answers[url.searchParams.get("q")] = resolve)),
    });
    open("/search?q=قديم");
    await act(() => vi.advanceTimersByTimeAsync(10));
    type("جديد");
    await act(() => vi.advanceTimersByTimeAsync(400));
    await act(async () => answers["جديد"](json(200, results({ firms: group([{ ...FIRM, name: "الجديد" }]) }))));
    await act(async () => answers["قديم"](json(200, results({ firms: group([{ ...FIRM, name: "القديم" }]) }))));
    expect(screen.getByRole("button", { name: "الجديد" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "القديم" })).not.toBeInTheDocument();
  });

  it("keeps the results on screen while the next words load, and drops them if that fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let fail;
    mockApi({
      search: (url) =>
        url.searchParams.get("q") === "كافيه"
          ? json(200, results({ firms: group([FIRM]) }))
          : new Promise((resolve) => (fail = () => resolve(json(500, { error: { message: "السيرفر واقع" } })))),
    });
    open("/search?q=كافيه");
    await screen.findByRole("button", { name: FIRM.name });
    type("سباك");
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(screen.getByRole("button", { name: FIRM.name })).toBeInTheDocument();
    await act(async () => fail());
    expect(screen.getByText("السيرفر واقع")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: FIRM.name })).not.toBeInTheDocument();
    // Nor do they come back while the retry loads.
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: FIRM.name })).not.toBeInTheDocument();
    expect(screen.getByLabelText(S.loading)).toBeInTheDocument();
  });

  it("asks DorfSys for nothing while food is off", async () => {
    mockApi({ search: () => json(200, results({ firms: group([FIRM]) })) });
    open("/search?q=بيتزا");
    await screen.findByRole("button", { name: FIRM.name });
    expect(calls("dorfsys.test")).toHaveLength(0);
    expect(headings()).not.toContain(S.searchRestaurants);
  });

  it("shows the rest without an error when DorfSys is down", async () => {
    setFood();
    mockApi({
      search: () => json(200, results({ firms: group([FIRM]) })),
      restaurants: () => json(500, {}),
    });
    open("/search?q=كافيه");
    await screen.findByRole("button", { name: FIRM.name });
    await waitFor(() => expect(calls("dorfsys.test").length).toBeGreaterThan(0));
    await act(async () => {});
    expect(headings()).toEqual([S.searchFirms]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("still shows an emergency number when the search fails, with a retry", async () => {
    let ok = false;
    mockApi({
      search: () => (ok ? json(200, results({ firms: group([FIRM]) })) : json(500, { error: { message: "واقع" } })),
    });
    open("/search?q=اسعاف");
    expect(await screen.findByRole("alert")).toHaveTextContent("واقع");
    expect(headings()).toEqual([S.emergencyNumbers]);
    ok = true;
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByRole("button", { name: FIRM.name })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("has the same words and results after going back from a result", async () => {
    mockApi({ search: () => json(200, results({ firms: group([FIRM]) })) });
    open();
    type("كافيه");
    fireEvent.click(await screen.findByRole("button", { name: FIRM.name }));
    expect(where()).toBe("/firms/9");
    fireEvent.click(screen.getByRole("button", { name: "go back" }));
    expect(box()).toHaveValue("كافيه");
    expect(await screen.findByRole("button", { name: FIRM.name })).toBeInTheDocument();
    // The keyboard does not cover the results on the way back.
    expect(box()).not.toHaveFocus();
  });
});
