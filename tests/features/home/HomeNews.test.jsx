import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { Api } from "@/api/endpoints";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json } from "../../helpers";

const articles = [
  {
    id: 1,
    title: "",
    body: "اجتماع أهالي القرية بكرة",
    kind: "news",
    published_at: new Date().toISOString(),
    author: { id: 3, name: "سعيد", verified: true },
    comments_count: 2,
  },
  {
    id: 2,
    title: "خبر تاني",
    body: "تفاصيل",
    kind: "announcement",
    published_at: new Date().toISOString(),
    author: { id: 4, name: "منى" },
    comments_count: 0,
  },
];

let spy;
beforeEach(() => {
  session.clear();
  vi.restoreAllMocks();
  __resetEmergencyForTest();
  vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
  spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/articles")) return json(200, { data: articles, meta: { total_pages: 1 } });
    return json(200, { data: [], meta: { total_pages: 1, unread_count: 0 } });
  });
});

const open = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/news" element={<p>news list</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("Home latest news", () => {
  it("shows news cards with author, verified check and comment count, without kind badges", async () => {
    open();
    expect(await screen.findByText(S.homeLatestNews)).toBeInTheDocument();
    expect(screen.getByText("سعيد")).toBeInTheDocument();
    expect(screen.getByText("منى")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: S.verified })).toHaveLength(1);
    expect(screen.getAllByTestId("comments-count")).toHaveLength(1);
    expect(screen.getByTestId("comments-count")).toHaveTextContent("2");
    expect(screen.queryByText(S.kind.news)).toBeNull();
    const query = spy.mock.calls.map(([u]) => new URL(String(u))).find((u) => u.pathname.endsWith("/articles"));
    expect(query.searchParams.get("per_page")).toBe("3");
  });

  it("opens the news list from «كل الأخبار»", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.homeAllNews }));
    expect(await screen.findByText("news list")).toBeInTheDocument();
  });
});
