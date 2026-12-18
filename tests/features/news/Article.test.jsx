import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Article from "@/features/news/Article.jsx";
import ToastHost from "@/components/Toast.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

const ARTICLE = {
  id: 5,
  title: "افتتاح المدرسة",
  body: "تفاصيل",
  kind: "news",
  published_at: null,
  review_status: "pending",
  rejection_reason: null,
  author: { id: 1, name: "Ali" },
  can: { update: true, destroy: true, review: false },
};

const open = () =>
  render(
    <MemoryRouter initialEntries={["/news/5"]}>
      <Routes>
        <Route path="/news/:id" element={<Article />} />
        <Route path="/news" element={<p>news list</p>} />
        <Route path="/articles/:id/edit" element={<p>edit page</p>} />
      </Routes>
      <ToastHost />
    </MemoryRouter>,
  );

beforeEach(() => {
  session.signIn({ token: "t", user: testUser({ id: 1 }) });
  vi.restoreAllMocks();
});

describe("Article owner menu", () => {
  it("opens the edit form", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: ARTICLE }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.manageArticle }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.edit }));
    expect(await screen.findByText("edit page")).toBeInTheDocument();
  });

  it("deletes after the confirm, says so and leaves the page", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url, init = {}) =>
        init.method === "DELETE" ? new Response(null, { status: 204 }) : json(200, { data: ARTICLE }),
      );
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.manageArticle }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
    fireEvent.click(screen.getByRole("button", { name: S.delete }));
    expect(await screen.findByText("news list")).toBeInTheDocument();
    expect(screen.getByText(S.deleted)).toBeInTheDocument();
    expect(spy.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true);
  });

  it("has no menu for someone the server does not allow", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, { data: { ...ARTICLE, can: { update: false, destroy: false } } }),
    );
    open();
    await screen.findByText(ARTICLE.title);
    expect(screen.queryByRole("button", { name: S.manageArticle })).not.toBeInTheDocument();
  });
});

describe("Article", () => {
  it("opens the author's profile", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).includes("/comments")
        ? json(200, { data: [], meta: { total_pages: 1 } })
        : json(200, {
            data: {
              id: 3,
              title: "خبر",
              body: "نص",
              kind: "news",
              published_at: "2020-01-01T00:00:00Z",
              review_status: "approved",
              rejection_reason: null,
              author: { id: 7, name: "سعيد", verified: false, avatar_url: null },
            },
          }),
    );
    render(
      <MemoryRouter initialEntries={["/news/3"]}>
        <Routes>
          <Route path="/news/:id" element={<Article />} />
          <Route path="/users/:id" element={<p>profile 7</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /سعيد/ }));
    expect(await screen.findByText("profile 7")).toBeInTheDocument();
  });

  it("matches Android: «الأخبار» title, date under the author, no kind badge, photos that open the viewer", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).includes("/comments")
        ? json(200, { data: [], meta: { total_pages: 1 } })
        : json(200, {
            data: {
              id: 3,
              title: "افتتاح المدرسة",
              body: "نص",
              kind: "news",
              published_at: "2026-12-17T10:00:00Z",
              review_status: "approved",
              rejection_reason: null,
              author: { id: 7, name: "سعيد", verified: true, avatar_url: null },
              attachments: [{ id: 1, url: "/rails/active_storage/blobs/proxy/x/a.jpg", content_type: "image/jpeg" }],
            },
          }),
    );
    render(
      <MemoryRouter initialEntries={["/news/3"]}>
        <Routes>
          <Route path="/news/:id" element={<Article />} />
        </Routes>
      </MemoryRouter>,
    );
    const author = await screen.findByRole("button", { name: /سعيد/ });
    expect(screen.getByRole("heading", { level: 1, name: S.tabNews })).toBeInTheDocument();
    expect(author).toHaveTextContent("2026/12/17");
    expect(screen.queryByText(S.kind.news)).toBeNull();
    const photo = screen.getByRole("button", { name: S.viewPhoto });
    expect(photo.querySelector('img[src$="/proxy/x/a.jpg"]')).not.toBeNull();
    fireEvent.click(photo);
    expect(screen.getByRole("dialog", { name: S.viewPhoto })).toBeInTheDocument();
  });
});
