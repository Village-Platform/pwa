import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import News from "@/features/news/News.jsx";
import ToastHost from "@/components/Toast.jsx";
import { engagement } from "@/lib/engagement";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const PAST = "2026-01-01T10:00:00Z";
const POST = {
  id: 5,
  title: "",
  body: "النهارده اتفتحت المدرسة الجديدة",
  kind: "news",
  published_at: PAST,
  review_status: "approved",
  author: { id: 3, name: "سعيد", verified: true },
  attachments: [{ id: 9, url: "/rails/active_storage/blobs/proxy/abc/a.jpg" }],
  reactions: { like: 2, love: 1 },
  reactions_count: 3,
  my_reaction: null,
  comments_count: 3,
  can: { react: true, comment: true },
};

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

const renderNews = () =>
  render(
    <MemoryRouter initialEntries={["/news"]}>
      <ToastHost />
      <Routes>
        <Route path="/news" element={<News />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

const mockFeed = (posts = [POST]) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if ((init?.method ?? "GET") === "DELETE") return new Response(null, { status: 204 });
    return json(200, { data: posts, meta: { total_pages: 1 } });
  });

beforeEach(() => {
  vi.restoreAllMocks();
  session.clear();
  engagement.reset();
});

describe("news feed", () => {
  it("shows full posts: author, time, text, full-width photo, counts and the action bar", async () => {
    mockFeed();
    renderNews();
    const post = await screen.findByTestId("feed-post");
    expect(within(post).getByText("سعيد")).toBeInTheDocument();
    expect(within(post).getByRole("img", { name: S.badgeVerifiedUser })).toBeInTheDocument();
    expect(within(post).getByText("2026/01/01")).toBeInTheDocument();
    expect(within(post).getByText(POST.body)).toBeInTheDocument();
    expect(within(post).getByTestId("post-images").querySelector('img[src$="/abc/a.jpg"]')).not.toBeNull();
    expect(within(post).getByText("٣")).toBeInTheDocument();
    expect(within(post).getByRole("button", { name: "٣ تعليقات" })).toBeInTheDocument();
    expect(within(post).getByRole("button", { name: S.reactLike })).toBeInTheDocument();
    expect(within(post).getByRole("button", { name: S.comment })).toBeInTheDocument();
    expect(within(post).getByRole("button", { name: S.share })).toBeInTheDocument();
    expect(within(post).queryByText(S.kind.news)).toBeNull();
  });

  it("opens the photo viewer from a photo, not the article", async () => {
    mockFeed();
    renderNews();
    fireEvent.click(await screen.findByRole("button", { name: S.viewPhoto }));
    expect(screen.getByRole("dialog", { name: S.viewPhoto })).toBeInTheDocument();
    expect(screen.queryByTestId("where")).toBeNull();
  });

  it("opens the article from the text and its comments from «تعليق»", async () => {
    mockFeed();
    const first = renderNews();
    fireEvent.click(await screen.findByText(POST.body));
    expect(screen.getByTestId("where")).toHaveTextContent("/news/5");
    first.unmount();
    renderNews();
    fireEvent.click(await screen.findByRole("button", { name: S.comment }));
    expect(screen.getByTestId("where")).toHaveTextContent("/news/5?comments=1");
  });

  it("opens the author's profile", async () => {
    mockFeed();
    renderNews();
    fireEvent.click(await screen.findByText("سعيد"));
    expect(screen.getByTestId("where")).toHaveTextContent("/users/3");
  });

  it("opens who reacted from a feed post without opening the article", async () => {
    mockFeed();
    renderNews();
    fireEvent.click(await screen.findByRole("button", { name: S.reactionsOpen(3) }));
    const sheet = screen.getByRole("dialog", { name: S.reactionsTitle });
    expect(screen.getByTestId("feed-post")).not.toContainElement(sheet);
    expect(screen.queryByTestId("where")).toBeNull();
    // The backdrop closes it, and the tap does not reach the post.
    fireEvent.click(sheet.parentElement);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("feed-post")).toBeInTheDocument();
    expect(screen.queryByTestId("where")).toBeNull();
  });

  it("opens the profile of a person picked in who reacted", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      new URL(String(url)).pathname.endsWith("/reactions")
        ? json(200, {
            data: [{ kind: "like", created_at: PAST, user: { id: 9, name: "هدى" } }],
            meta: { total_pages: 1, counts: { like: 3 } },
          })
        : json(200, { data: [POST], meta: { total_pages: 1 } }),
    );
    renderNews();
    fireEvent.click(await screen.findByRole("button", { name: S.reactionsOpen(3) }));
    fireEvent.click(await screen.findByRole("button", { name: /هدى/ }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/users/9"));
  });

  it("returns focus to the count when the sheet closes", async () => {
    mockFeed();
    renderNews();
    const count = await screen.findByRole("button", { name: S.reactionsOpen(3) });
    count.focus();
    fireEvent.click(count);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(count).toHaveFocus();
  });

  it("asks a guest to sign in to react", async () => {
    mockFeed([{ ...POST, can: {} }]);
    renderNews();
    fireEvent.click(await screen.findByRole("button", { name: S.reactLike }));
    expect(await screen.findByText(S.loginToReact)).toBeInTheDocument();
  });

  it("leaves out react and comment where the server's `can` closes them for a user", async () => {
    session.signIn({ token: "t", user: testUser({ id: 1 }) });
    mockFeed([{ ...POST, can: { react: false, comment: false } }]);
    renderNews();
    const post = await screen.findByTestId("feed-post");
    expect(within(post).queryByRole("button", { name: S.reactLike })).toBeNull();
    expect(within(post).queryByRole("button", { name: S.comment })).toBeNull();
    expect(within(post).getByRole("button", { name: S.share })).toBeInTheDocument();
  });

  it("lets the author delete a post from its ⋮, which leaves the feed", async () => {
    session.signIn({ token: "t", user: testUser({ id: 3 }) });
    mockFeed([{ ...POST, can: { react: true, comment: true, update: true, destroy: true } }]);
    renderNews();
    fireEvent.click(await screen.findByRole("button", { name: S.manageArticle }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
    fireEvent.click(screen.getByRole("button", { name: S.delete }));
    await vi.waitFor(() => expect(screen.queryByTestId("feed-post")).toBeNull());
    expect(screen.getByText(S.deleted)).toBeInTheDocument();
  });
});
