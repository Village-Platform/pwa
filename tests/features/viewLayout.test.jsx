import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Categories from "@/features/firms/Categories.jsx";
import Explore from "@/features/firms/Explore.jsx";
import Market from "@/features/market/Market.jsx";
import News from "@/features/news/News.jsx";
import { __resetListingCategoriesForTest } from "@/api/market";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { viewLayout } from "@/lib/viewLayout";
import { json } from "../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const NOW = "2026-01-01T10:00:00Z";
const DATA = {
  firms: { id: 1, name: "صيدلية النور", phone: "01000000000", category: { id: 2, name: "صيدليات" }, attachments: [] },
  listings: {
    id: 7,
    title: "تلاجة",
    price: 4500,
    price_type: "negotiable",
    condition: "used",
    cover_thumb_url: null,
    category: { id: 2, name: "أجهزة" },
    created_at: NOW,
  },
  articles: {
    id: 5,
    title: "",
    body: "المدرسة فتحت",
    kind: "news",
    published_at: NOW,
    author: { id: 3, name: "سعيد" },
    attachments: [],
    reactions: {},
  },
  categories: { id: 2, name: "صيدليات", description: "أدوية ومستلزمات" },
};

let spy;
beforeEach(() => {
  vi.restoreAllMocks();
  __resetListingCategoriesForTest();
  session.clear();
  spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const name = new URL(String(input)).pathname.split("/").at(-1);
    return json(200, { data: DATA[name] ? [DATA[name]] : [], meta: { total: 1, total_pages: 1 } });
  });
});

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
const open = (page) =>
  render(
    <MemoryRouter initialEntries={["/here"]}>
      <Routes>
        <Route path="/here" element={page} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
const toGrid = () => screen.findByRole("button", { name: S.showAsGrid });
const toList = () => screen.findByRole("button", { name: S.showAsList });
const calls = (name) => spy.mock.calls.filter(([u]) => new URL(String(u)).pathname.endsWith(`/${name}`)).length;

describe("list or grid", () => {
  it("shows firms as a list first, then as cards that still call, without loading again", async () => {
    open(<Explore />);
    fireEvent.click(await toGrid());
    expect(await toList()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "صيدلية النور" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: S.call })).toHaveAttribute("href", "tel:01000000000");
    expect(screen.queryByRole("link", { name: S.whatsapp })).not.toBeInTheDocument();
    expect(calls("firms")).toBe(1);
  });

  it("shows the market as a grid first, then as rows with the negotiable note", async () => {
    open(<Market />);
    const toggle = await toList();
    expect(screen.queryByText(/قابل للتفاوض/, { selector: "[aria-hidden]" })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText(/قابل للتفاوض/, { selector: "[aria-hidden]" })).toBeInTheDocument();
    expect(calls("listings")).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /تلاجة/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/market/7");
  });

  it("shows news as posts first, then as cards that open the post", async () => {
    open(<News />);
    expect(await screen.findByTestId("feed-post")).toBeInTheDocument();
    fireEvent.click(await toGrid());
    expect(screen.queryByTestId("feed-post")).not.toBeInTheDocument();
    // No title and no photo: the text on top, the author's name under it.
    fireEvent.click(screen.getByRole("button", { name: /المدرسة فتحت.*سعيد/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/news/5");
  });

  it("shows the categories as tiles or rows, and opens Explore on one", async () => {
    open(<Categories />);
    expect(await screen.findByRole("button", { name: "صيدليات" })).toBeInTheDocument();
    fireEvent.click(await toList());
    fireEvent.click(screen.getByRole("button", { name: /صيدليات.*أدوية/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/explore?category=2");
  });

  it("remembers each section on its own", async () => {
    const { unmount } = open(<Explore />);
    fireEvent.click(await toGrid());
    unmount();
    open(<Explore />);
    expect(await toList()).toBeInTheDocument();
    expect(viewLayout("news")).toBe("list");
  });

  it("falls back to the default for a saved value it does not know", () => {
    localStorage.setItem("aghour.layout.firms", "map");
    expect(viewLayout("firms")).toBe("list");
  });
});
