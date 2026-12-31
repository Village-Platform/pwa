import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { Api } from "@/api/endpoints";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json } from "../../helpers";
import { homeDto, mockHomeFetch } from "./mockHome";

// GET /home's latest_news: the featured article in full, then the short items.
const FEATURED = {
  id: 1,
  title: "",
  body: "اجتماع أهالي القرية بكرة",
  kind: "news",
  published_at: new Date().toISOString(),
  author: { id: 3, name: "سعيد", verified: true },
  comments_count: 2,
};
const ITEM = {
  id: 2,
  title: "خبر تاني",
  excerpt: "تفاصيل",
  kind: "announcement",
  published_at: new Date().toISOString(),
  author: { id: 4, name: "منى" },
  comments_count: 0,
};

beforeEach(() => {
  session.clear();
  localStorage.clear();
  vi.restoreAllMocks();
  __resetEmergencyForTest();
  vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
  mockHomeFetch(() => json(200, { data: homeDto({ latest_news: { featured: FEATURED, items: [ITEM] } }) }));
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
    expect(screen.getAllByRole("img", { name: S.badgeVerifiedUser })).toHaveLength(1);
    expect(screen.getAllByTestId("comments-count")).toHaveLength(1);
    expect(screen.getByTestId("comments-count")).toHaveTextContent("٢");
    expect(screen.queryByText(S.kind.news)).toBeNull();
    expect(screen.getByText("خبر تاني")).toBeInTheDocument();
    expect(screen.getByText("تفاصيل")).toBeInTheDocument();
  });

  it("opens the news list from «كل الأخبار»", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.homeAllNews }));
    expect(await screen.findByText("news list")).toBeInTheDocument();
  });
});

describe("Home latest news without a featured article", () => {
  it("hides the section", async () => {
    vi.restoreAllMocks();
    vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
    mockHomeFetch(() => json(200, { data: homeDto({ categories: [{ id: 1, name: "قسم", icon_url: null }] }) }));
    open();
    await screen.findByText("قسم");
    expect(screen.queryByText(S.homeLatestNews)).toBeNull();
  });
});
