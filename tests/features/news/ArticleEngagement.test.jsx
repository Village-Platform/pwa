import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Article from "@/features/news/Article.jsx";
import ToastHost from "@/components/Toast.jsx";
import { engagement } from "@/lib/engagement";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, sent, testUser } from "../../helpers";

const PAST = "2026-01-01T10:00:00Z";
const ARTICLE = {
  id: 5,
  title: "خبر",
  body: "نص الخبر",
  kind: "news",
  published_at: PAST,
  review_status: "approved",
  rejection_reason: null,
  author: { id: 3, name: "منى" },
  reactions: { like: 2 },
  reactions_count: 2,
  my_reaction: null,
  comments_count: 3,
  can: { react: true, comment: true },
};
const comment = (id, over = {}) => ({
  id,
  body: `تعليق رقم ${id}`,
  author: { id: 10 + id, name: `كاتب ${id}` },
  created_at: PAST,
  edited: false,
  can: { update: false, destroy: false },
  ...over,
});

function LoginProbe() {
  const { state } = useLocation();
  return <p data-testid="login">{state?.from}</p>;
}

function ProfileProbe() {
  return <p data-testid="profile">{useLocation().pathname}</p>;
}

/** Answers by URL; `routes` maps "METHOD path-suffix" to a response factory. */
function mockApi(routes) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = new URL(String(url)).pathname;
    for (const [key, answer] of Object.entries(routes)) {
      const [m, suffix] = key.split(" ");
      if (m === method && path.endsWith(suffix)) return answer(new URL(String(url)), init);
    }
    return json(404, { error: { code: "not_found", message: "?" } });
  });
}

const renderArticle = (at = "/news/5") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <ToastHost />
      <Routes>
        <Route path="/news/:id" element={<Article />} />
        <Route path="/login" element={<LoginProbe />} />
        <Route path="/users/:id" element={<ProfileProbe />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  session.clear();
  engagement.reset();
});

describe("article reactions", () => {
  it("opens who reacted from the article, for a guest", async () => {
    globalThis.IntersectionObserver ??= class {
      observe() {}
      disconnect() {}
    };
    mockApi({
      "GET /articles/5": () => json(200, { data: { ...ARTICLE, can: {} } }),
      "GET /articles/5/comments": () => json(200, { data: [], meta: { total_pages: 1 } }),
      "GET /articles/5/reactions": () =>
        json(200, {
          data: [{ kind: "like", created_at: PAST, user: { id: 9, name: "هدى" } }],
          meta: { total_pages: 1, counts: { like: 2 } },
        }),
    });
    renderArticle();
    fireEvent.click(await screen.findByRole("button", { name: S.reactionsOpen(2) }));
    const sheet = screen.getByRole("dialog", { name: S.reactionsTitle });
    expect(await within(sheet).findByRole("button", { name: /هدى/ })).toBeInTheDocument();
    expect(screen.queryByTestId("login")).toBeNull();
    fireEvent.click(within(sheet).getByRole("button", { name: /هدى/ }));
    expect(await screen.findByTestId("profile")).toHaveTextContent("/users/9");
  });

  it("shows a guest the cells and the disabled field, and asks them to sign in", async () => {
    const spy = mockApi({
      "GET /articles/5": () => json(200, { data: { ...ARTICLE, can: {} } }),
      "GET /articles/5/comments": () => json(200, { data: [], meta: { total_pages: 1 } }),
    });
    renderArticle();
    fireEvent.click(await screen.findByRole("button", { name: S.reactLike }));
    expect(await screen.findByText(S.loginToReact)).toBeInTheDocument();
    expect(screen.getByTestId("login")).toHaveTextContent("/news/5");
    expect(spy.mock.calls.some(([url]) => String(url).includes("/reaction"))).toBe(false);
  });

  it("guest: the comment field asks to sign in", async () => {
    mockApi({
      "GET /articles/5": () => json(200, { data: { ...ARTICLE, can: {} } }),
      "GET /articles/5/comments": () => json(200, { data: [], meta: { total_pages: 1 } }),
    });
    renderArticle();
    expect(await screen.findByText(S.commentsEmpty)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.commentSend })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: S.loginToComment }));
    expect(await screen.findByTestId("login")).toBeInTheDocument();
  });

  it("sends a user's like and shows the server's count", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () => json(200, { data: [], meta: { total_pages: 1 } }),
      "PUT /articles/5/reaction": () =>
        json(200, { data: { article_id: 5, reactions: { like: 3 }, reactions_count: 3, my_reaction: "like" } }),
    });
    renderArticle();
    expect(await screen.findByText("٢")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.reactLike }));
    expect(await screen.findByText("٣")).toBeInTheDocument();
    // Find the PUT itself: another request (app config, comments) can come after it under load.
    const put = spy.mock.calls.findIndex(([, init]) => init?.method === "PUT");
    expect(put).toBeGreaterThanOrEqual(0);
    expect(JSON.parse(String(sent(spy, put).init.body))).toEqual({ kind: "like" });
    expect(screen.getByRole("button", { name: S.reactLike })).toHaveAttribute("aria-pressed", "true");
  });

  it("hides the cells a user may not use", async () => {
    session.signIn({ token: "t", user: testUser() });
    mockApi({
      "GET /articles/5": () => json(200, { data: { ...ARTICLE, can: { react: false, comment: false } } }),
      "GET /articles/5/comments": () => json(200, { data: [], meta: { total_pages: 1 } }),
    });
    renderArticle();
    expect(await screen.findByText(S.commentsEmpty)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.reactLike })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.comment })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.commentSend })).not.toBeInTheDocument();
  });

  it("shows no engagement on an article under review", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = mockApi({
      "GET /articles/5": () => json(200, { data: { ...ARTICLE, review_status: "pending" } }),
    });
    renderArticle();
    expect(await screen.findByText("نص الخبر")).toBeInTheDocument();
    expect(screen.queryByText(S.commentsTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.reactLike })).not.toBeInTheDocument();
    expect(spy.mock.calls.some(([url]) => String(url).includes("comments"))).toBe(false);
  });
});

describe("article comments", () => {
  it("lists comments with their author, edited mark and removed accounts", async () => {
    mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () =>
        json(200, {
          data: [comment(1, { edited: true }), comment(2, { author: null, body: "شوف https://example.com" })],
          meta: { total_pages: 1 },
        }),
    });
    renderArticle();
    expect(await screen.findByText("كاتب 1")).toBeInTheDocument();
    expect(screen.getByText(S.commentEdited)).toBeInTheDocument();
    expect(screen.getByText(S.commentRemovedUser)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "https://example.com" })).toBeInTheDocument();
    expect(screen.getByText("٣ تعليقات")).toBeInTheDocument();
    // Neither may be changed by this viewer: no ⋮, only the action bar's «تعليق».
    expect(screen.getAllByRole("button", { name: S.comment })).toHaveLength(1);
  });

  it("shows only the allowed menu items, and deletes after asking", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () =>
        json(200, { data: [comment(1, { can: { update: false, destroy: true } })], meta: { total_pages: 1 } }),
      "DELETE /articles/5/comments/1": () => json(204),
    });
    renderArticle();
    const card = (await screen.findByText("تعليق رقم 1")).closest("article");
    fireEvent.click(within(card).getByRole("button", { name: S.comment }));
    expect(screen.queryByRole("menuitem", { name: S.edit })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
    expect(screen.getByText(S.commentDeleteBody)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: S.delete }));
    await vi.waitFor(() => expect(screen.queryByText("تعليق رقم 1")).not.toBeInTheDocument());
    expect(sent(spy, -1).init.method).toBe("DELETE");
    expect(screen.getByText("تعليقين")).toBeInTheDocument();
  });

  it("edits a comment in place", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () =>
        json(200, { data: [comment(1, { can: { update: true, destroy: true } })], meta: { total_pages: 1 } }),
      "PATCH /articles/5/comments/1": () => json(200, { data: comment(1, { body: "اتعدّل", edited: true }) }),
    });
    renderArticle();
    const card = (await screen.findByText("تعليق رقم 1")).closest("article");
    fireEvent.click(within(card).getByRole("button", { name: S.comment }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.edit }));
    const dialog = screen.getByRole("dialog");
    const field = within(dialog).getByRole("textbox");
    fireEvent.change(field, { target: { value: "   " } });
    expect(within(dialog).getByRole("button", { name: S.save })).toBeDisabled();
    fireEvent.change(field, { target: { value: " اتعدّل " } });
    fireEvent.click(within(dialog).getByRole("button", { name: S.save }));
    expect(await screen.findByText("اتعدّل")).toBeInTheDocument();
    expect(JSON.parse(String(sent(spy, -1).init.body))).toEqual({ body: "اتعدّل" });
  });

  it("sends a trimmed comment, appends it and clears the field", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () => json(200, { data: [comment(1)], meta: { total_pages: 1 } }),
      "POST /articles/5/comments": () => json(201, { data: comment(9, { body: "تعليقي" }) }),
    });
    renderArticle();
    await screen.findByText("تعليق رقم 1");
    const field = screen.getByRole("textbox", { name: S.commentHint });
    fireEvent.change(field, { target: { value: "  تعليقي  " } });
    fireEvent.click(screen.getByRole("button", { name: S.commentSend }));
    expect(await screen.findByText("تعليقي")).toBeInTheDocument();
    expect(JSON.parse(String(sent(spy, -1).init.body))).toEqual({ body: "تعليقي" });
    expect(field).toHaveValue("");
    expect(screen.getByText("٤ تعليقات")).toBeInTheDocument();
  });

  it("keeps the text and toasts when sending fails", async () => {
    session.signIn({ token: "t", user: testUser() });
    mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () => json(200, { data: [], meta: { total_pages: 1 } }),
      "POST /articles/5/comments": () => json(429, { error: { code: "rate_limited", message: "استنى شوية" } }),
    });
    renderArticle();
    await screen.findByText(S.commentsEmpty);
    const field = screen.getByRole("textbox", { name: S.commentHint });
    fireEvent.change(field, { target: { value: "تعليقي" } });
    fireEvent.click(screen.getByRole("button", { name: S.commentSend }));
    expect(await screen.findByText("استنى شوية")).toBeInTheDocument();
    expect(field).toHaveValue("تعليقي");
  });

  it("loads more pages", async () => {
    mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": (url) =>
        url.searchParams.get("page") === "2"
          ? json(200, { data: [comment(1), comment(2)], meta: { total_pages: 2 } })
          : json(200, { data: [comment(1)], meta: { total_pages: 2 } }),
    });
    renderArticle();
    fireEvent.click(await screen.findByRole("button", { name: S.commentsLoadMore }));
    expect(await screen.findByText("تعليق رقم 2")).toBeInTheDocument();
    expect(screen.getAllByText("تعليق رقم 1")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: S.commentsLoadMore })).not.toBeInTheDocument();
  });

  it("shows a load error that retries", async () => {
    let fail = true;
    mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () =>
        fail ? json(500, { error: { code: "x", message: "مشكلة" } }) : json(200, { data: [comment(1)], meta: {} }),
    });
    renderArticle();
    const retry = await screen.findByRole("button", { name: "مشكلة" });
    fail = false;
    fireEvent.click(retry);
    expect(await screen.findByText("تعليق رقم 1")).toBeInTheDocument();
  });

  it("scrolls to the comments and focuses the field with ?comments=1", async () => {
    session.signIn({ token: "t", user: testUser() });
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    mockApi({
      "GET /articles/5": () => json(200, { data: ARTICLE }),
      "GET /articles/5/comments": () => json(200, { data: [comment(1)], meta: { total_pages: 1 } }),
    });
    renderArticle("/news/5?comments=1");
    await screen.findByText("تعليق رقم 1");
    await vi.waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("textbox", { name: S.commentHint })).toHaveFocus();
    delete Element.prototype.scrollIntoView;
  });
});
