import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ArticleForm from "@/features/news/ArticleForm.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

const ARTICLE = {
  id: 5,
  title: "افتتاح المدرسة",
  body: "تفاصيل",
  kind: "announcement",
  published_at: "2026-12-01T10:00:00Z",
  review_status: "approved",
  rejection_reason: null,
  author: { id: 1, name: "Ali" },
};

const open = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/articles/new" element={<ArticleForm />} />
        <Route path="/articles/:id/edit" element={<ArticleForm />} />
        <Route path="/news/:id" element={<p>article page</p>} />
      </Routes>
    </MemoryRouter>,
  );

const kindButton = (label) => screen.getByRole("button", { name: label });

let spy;
beforeEach(() => {
  session.signIn({ token: "t", user: testUser() });
  vi.restoreAllMocks();
  spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/articles/5") && (init.method ?? "GET") === "GET") return json(200, { data: ARTICLE });
    if (path.endsWith("/articles") && init.method === "POST")
      return json(201, { data: { ...ARTICLE, id: 9, kind: JSON.parse(init.body).article.kind } });
    throw new Error(`unexpected ${init.method} ${path}`);
  });
});

describe("ArticleForm", () => {
  it("offers only news and deaths, news first", () => {
    open("/articles/new");
    const kinds = within(screen.getByRole("group")).getAllByRole("button");
    expect(kinds.map((b) => b.textContent)).toEqual([S.kind.news, S.kind.deaths]);
    expect(kindButton(S.kind.news)).toHaveAttribute("aria-pressed", "true");
  });

  it("preselects the kind from ?kind= and sends it", async () => {
    open("/articles/new?kind=deaths");
    expect(kindButton(S.kind.deaths)).toHaveAttribute("aria-pressed", "true");
    expect(kindButton(S.kind.news)).toHaveAttribute("aria-pressed", "false");

    fireEvent.change(screen.getByLabelText(S.articleTitle), { target: { value: "وفاة الحاج محمد" } });
    fireEvent.change(screen.getByLabelText(S.articleBody), { target: { value: "العزاء في الدوار" } });
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    expect(await screen.findByText("article page")).toBeInTheDocument();
    const post = spy.mock.calls.find(([, i]) => i?.method === "POST");
    expect(JSON.parse(post[1].body).article.kind).toBe("deaths");
  });

  it("ignores an unknown ?kind=", () => {
    open("/articles/new?kind=announcement");
    expect(kindButton(S.kind.news)).toHaveAttribute("aria-pressed", "true");
  });

  it("edits an old announcement as news", async () => {
    open("/articles/5/edit");
    await waitFor(() => expect(screen.getByLabelText(S.articleTitle)).toHaveValue(ARTICLE.title));
    expect(kindButton(S.kind.news)).toHaveAttribute("aria-pressed", "true");
  });

  it("shows the sent screen for a new post waiting for review, and can start another", async () => {
    spy.mockImplementation(async () => json(201, { data: { ...ARTICLE, id: 9, review_status: "pending" } }));
    open("/articles/new?kind=deaths");
    fireEvent.change(screen.getByLabelText(S.articleTitle), { target: { value: "وفاة الحاج محمد" } });
    fireEvent.change(screen.getByLabelText(S.articleBody), { target: { value: "العزاء في الدوار" } });
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    expect(await screen.findByRole("heading", { name: S.articleSentTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.articleSentAddAnother }));
    expect(screen.getByLabelText(S.articleTitle)).toHaveValue("");
    expect(kindButton(S.kind.deaths)).toHaveAttribute("aria-pressed", "true");
  });

  describe("for a supporter", () => {
    const supporter = (until) => testUser({ supporter: { since: "2026-12-01T00:00:00Z", until, hidden: false } });
    const LATER = new Date(Date.now() + 86_400_000).toISOString();
    const publish = () => {
      fireEvent.change(screen.getByLabelText(S.articleBody), { target: { value: "تفاصيل" } });
      fireEvent.click(screen.getByRole("button", { name: S.supporter.publish }));
    };

    it("says it goes live at once instead of the review note", async () => {
      session.setUser(supporter(LATER));
      open("/articles/new");
      expect(screen.getByText(S.supporter.articleNote)).toBeInTheDocument();
      expect(screen.queryByText(S.articleReviewNote)).not.toBeInTheDocument();
      publish();
      expect(await screen.findByText("article page")).toBeInTheDocument();
    });

    it("still says it waits when the server sent it to review", async () => {
      session.setUser(supporter(LATER));
      spy.mockImplementation(async () => json(201, { data: { ...ARTICLE, id: 9, review_status: "pending" } }));
      open("/articles/new");
      publish();
      expect(await screen.findByRole("heading", { name: S.articleSentTitle })).toBeInTheDocument();
    });

    it("shows the daily limit and keeps the text", async () => {
      const message = "وصلت للحد الأقصى ٥ في اليوم. جرّب تاني بكرة.";
      session.setUser(supporter(LATER));
      spy.mockImplementation(async () => json(403, { error: { code: "supporter_daily_limit", message } }));
      open("/articles/new");
      publish();
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.getByLabelText(S.articleBody)).toHaveValue("تفاصيل");
    });

    it("reads a plan that has started or ended since from the server", async () => {
      spy.mockImplementation(async () => json(200, { data: supporter(LATER) }));
      open("/articles/new");
      expect(screen.getByText(S.articleReviewNote)).toBeInTheDocument();
      expect(await screen.findByText(S.supporter.articleNote)).toBeInTheDocument();
    });

    it("shows the review note once the plan is over", () => {
      session.setUser(supporter("2026-12-02T00:00:00Z"));
      open("/articles/new");
      expect(screen.getByText(S.articleReviewNote)).toBeInTheDocument();
    });
  });

  it("no longer offers delete in the form (the article page menu does)", async () => {
    open("/articles/5/edit");
    await waitFor(() => expect(screen.getByLabelText(S.articleTitle)).toHaveValue(ARTICLE.title));
    expect(screen.queryByRole("button", { name: S.delete })).not.toBeInTheDocument();
  });

  it("sends a post without a title (the title is optional)", async () => {
    open("/articles/new");
    fireEvent.change(screen.getByLabelText(S.articleBody), { target: { value: "العزاء في الدوار" } });
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    expect(await screen.findByText("article page")).toBeInTheDocument();
    const post = JSON.parse(spy.mock.calls.find(([, i]) => i?.method === "POST")[1].body).article;
    expect(post.title).toBe("");
    expect(post.published_at).toEqual(expect.any(String));
  });

  it("still requires the text", () => {
    open("/articles/new");
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    expect(screen.getByText(S.errorRequired)).toBeInTheDocument();
    expect(spy.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
  });

  it("follows Android's order and has no publish switch", () => {
    open("/articles/new");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    const text = document.body.textContent;
    const order = [S.articleTitle, S.articleKind, S.articleReviewNote, S.articleBody, S.attachmentsLabel(0, 5), S.save];
    const at = order.map((t) => text.indexOf(t));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("edits without sending a date, shows the images, and deletes a removed one", async () => {
    spy.mockImplementation(async (url, init = {}) => {
      const path = new URL(String(url)).pathname;
      const method = init.method ?? "GET";
      if (path.endsWith("/articles/5") && method === "GET")
        return json(200, { data: { ...ARTICLE, attachments: [{ id: 11, url: "/a.webp" }] } });
      if (path.endsWith("/articles/5") && method === "PATCH") return json(200, { data: ARTICLE });
      if (path.endsWith("/articles/5/attachments/11") && method === "DELETE")
        return json(200, { data: { ...ARTICLE, attachments: [] } });
      throw new Error(`unexpected ${method} ${path}`);
    });
    open("/articles/5/edit");
    expect(await screen.findByText(S.articleEditReviewNote)).toBeInTheDocument();
    expect(await screen.findByText(S.attachmentsLabel(1, 5))).toBeInTheDocument();
    // An image already on the server can only be removed.
    expect(screen.queryByRole("button", { name: S.editImage })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.removeImage }));
    expect(screen.getByText(S.attachmentsLabel(0, 5))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    await waitFor(() =>
      expect(spy.mock.calls.some(([u, i]) => i?.method === "DELETE" && String(u).endsWith("/attachments/11"))).toBe(
        true,
      ),
    );
    const patch = JSON.parse(spy.mock.calls.find(([, i]) => i?.method === "PATCH")[1].body).article;
    expect(patch).not.toHaveProperty("published_at");
  });
});
