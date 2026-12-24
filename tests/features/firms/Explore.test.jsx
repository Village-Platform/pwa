import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Explore from "@/features/firms/Explore.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { json, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.search}</p>;
}

const open = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/explore"
          element={
            <>
              <Explore />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

let spy;
beforeEach(() => {
  session.signIn({ token: "t", user: testUser() });
  vi.restoreAllMocks();
  spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    String(url).includes("/categories")
      ? json(200, {
          data: [
            { id: 2, name: "صيدليات" },
            { id: 7, name: "مطاعم" },
            { id: 3, name: "دكاترة" },
          ],
        })
      : json(200, { data: [], meta: { total_pages: 1, total: 0 } }),
  );
});

const firmQueries = () => spy.mock.calls.map(([u]) => new URL(String(u))).filter((u) => u.pathname.endsWith("/firms"));

describe("Explore", () => {
  it("restores the search from the URL", async () => {
    open("/explore?q=صيدلية&category=2");
    expect(await screen.findByDisplayValue("صيدلية")).toBeInTheDocument();
    const last = firmQueries().at(-1);
    expect(last.searchParams.get("q")).toBe("صيدلية");
    expect(last.searchParams.getAll("f[category_id_in][]")).toEqual(["2"]);
    expect(last.searchParams.has("category_id")).toBe(false);
  });

  it("writes the search to the URL after typing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      open("/explore");
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "مخبز" } });
      await act(async () => {
        vi.advanceTimersByTime(400);
      });
      expect(screen.getByTestId("where").textContent).toContain("q=");
      expect(decodeURIComponent(screen.getByTestId("where").textContent)).toContain("مخبز");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a malformed category", async () => {
    open("/explore?category=abc");
    await screen.findByDisplayValue("");
    expect(firmQueries().at(-1).searchParams.has("f[category_id_in][]")).toBe(false);
  });

  it("applies several categories from the filter sheet", async () => {
    open("/explore");
    fireEvent.click(await screen.findByRole("button", { name: S.exploreFilters }));
    const sheet = await screen.findByRole("dialog", { name: S.exploreFilters });
    fireEvent.click(await within(sheet).findByRole("checkbox", { name: "مطاعم" }));
    fireEvent.click(within(sheet).getByRole("checkbox", { name: "صيدليات" }));
    fireEvent.click(within(sheet).getByRole("button", { name: S.exploreFiltersApply }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(decodeURIComponent(screen.getByTestId("where").textContent)).toBe("?category=2,7");
    await waitFor(() => expect(firmQueries().at(-1).searchParams.getAll("f[category_id_in][]")).toEqual(["2", "7"]));
    const button = screen.getByRole("button", { name: `${S.exploreFilters} (2)` });
    expect(button).toHaveTextContent("٢");
    expect(screen.getByRole("button", { name: "مطاعم", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "صيدليات", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.all, pressed: false })).toBeInTheDocument();
  });

  it("clears the picks with «مسح» and drops unapplied picks on close", async () => {
    open("/explore?category=7,2");
    fireEvent.click(await screen.findByRole("button", { name: `${S.exploreFilters} (2)` }));
    let sheet = screen.getByRole("dialog");
    expect(await within(sheet).findByRole("checkbox", { name: "مطاعم" })).toBeChecked();
    fireEvent.click(within(sheet).getByRole("button", { name: S.exploreFiltersClear }));
    expect(within(sheet).getByRole("checkbox", { name: "مطاعم" })).not.toBeChecked();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(decodeURIComponent(screen.getByTestId("where").textContent)).toBe("?category=7,2");

    fireEvent.click(screen.getByRole("button", { name: `${S.exploreFilters} (2)` }));
    sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: S.exploreFiltersClear }));
    fireEvent.click(within(sheet).getByRole("button", { name: S.exploreFiltersApply }));
    expect(screen.getByTestId("where").textContent).toBe("");
    await waitFor(() => expect(firmQueries().at(-1).searchParams.has("f[category_id_in][]")).toBe(false));
    expect(screen.getByRole("button", { name: S.exploreFilters })).toBeInTheDocument();
  });

  it("a chip replaces the selection and «الكل» clears it", async () => {
    open("/explore?category=2,7");
    fireEvent.click(await screen.findByRole("button", { name: "دكاترة" }));
    expect(decodeURIComponent(screen.getByTestId("where").textContent)).toBe("?category=3");
    await waitFor(() => expect(firmQueries().at(-1).searchParams.getAll("f[category_id_in][]")).toEqual(["3"]));
    fireEvent.click(screen.getByRole("button", { name: S.all }));
    expect(screen.getByTestId("where").textContent).toBe("");
  });

  it("says when the results are only close, and only then", async () => {
    let approximate = true;
    spy.mockImplementation(async (url) =>
      String(url).includes("/categories")
        ? json(200, { data: [] })
        : json(200, { data: [{ id: 1, name: "صيدلية النور" }], meta: { total_pages: 1, total: 1, approximate } }),
    );
    const { unmount } = open("/explore?q=صيدلبة");
    expect(await screen.findByText(S.closeResults)).toBeInTheDocument();
    unmount();
    approximate = false;
    open("/explore?q=صيدلية");
    expect(await screen.findByText("صيدلية النور")).toBeInTheDocument();
    expect(screen.queryByText(S.closeResults)).not.toBeInTheDocument();
  });

  it("shows the empty message with a hint to drop the filter", async () => {
    open("/explore");
    expect(await screen.findByText(/مفيش نتايج\./)).toBeInTheDocument();
  });
});

describe("Explore results (Android FirmCard)", () => {
  const FIRMS = [
    {
      id: 1,
      name: "صيدلية النور",
      phone: "01012345678",
      whatsapp: null,
      address: "شارع المحطة",
      latitude: 30.36,
      longitude: 31.21,
      category: { id: 2, name: "صيدليات", icon_url: "/api/v1/categories/2/icon" },
    },
  ];
  beforeEach(() => {
    spy.mockImplementation(async (url) =>
      String(url).includes("/categories")
        ? json(200, { data: [{ id: 2, name: "صيدليات", icon_url: "/api/v1/categories/2/icon" }] })
        : json(200, { data: FIRMS, meta: { total_pages: 1, total: 79 } }),
    );
  });

  it("writes the count in Arabic-Indic digits", async () => {
    open("/explore");
    expect(await screen.findByText("٧٩ منشأة")).toBeInTheDocument();
  });

  it("shows each firm as a card with call and WhatsApp", async () => {
    open("/explore");
    expect(await screen.findByRole("button", { name: "صيدلية النور" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: S.call })).toHaveAttribute("href", "tel:01012345678");
    expect(screen.getByRole("link", { name: S.whatsapp })).toHaveAttribute("href", "https://wa.me/201012345678");
  });

  it("puts the category image on its chip", async () => {
    open("/explore");
    const chip = await screen.findByRole("button", { name: "صيدليات" });
    await waitFor(() => expect(chip.querySelector("img")?.getAttribute("src")).toContain("/categories/2/icon"));
    expect(screen.getByRole("button", { name: S.all }).querySelector("svg")).not.toBeNull();
  });

  it("names the search field and clears it", async () => {
    open("/explore?q=صيدلية");
    const field = await screen.findByRole("searchbox", { name: S.exploreSearchLabel });
    fireEvent.click(screen.getByRole("button", { name: S.clearSearch }));
    expect(field).toHaveValue("");
  });
});

describe("Explore food tile", () => {
  const URL = "https://api.dorfsys.test";
  afterEach(() => act(() => __setAppConfigForTest(null)));

  it("follows «الكل» while food is on and opens the restaurants", async () => {
    act(() => __setAppConfigForTest({ features: { food_browsing: true }, dorfsys_api_url: URL }));
    render(
      <MemoryRouter initialEntries={["/explore"]}>
        <Routes>
          <Route path="/explore" element={<Explore />} />
          <Route path="/food" element={<p>restaurants</p>} />
        </Routes>
      </MemoryRouter>,
    );
    const tile = screen.getByRole("button", { name: S.foodTitle });
    expect(tile).not.toHaveAttribute("aria-pressed");
    expect(tile.previousElementSibling).toHaveTextContent(S.all);
    fireEvent.click(tile);
    expect(await screen.findByText("restaurants")).toBeInTheDocument();
  });

  it("is hidden while food is off", () => {
    act(() => __setAppConfigForTest({ features: {}, dorfsys_api_url: URL }));
    open("/explore");
    expect(screen.queryByRole("button", { name: S.foodTitle })).toBeNull();
  });
});
