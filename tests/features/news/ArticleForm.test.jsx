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

    fireEvent.change(screen.getByLabelText(new RegExp(S.articleTitle)), { target: { value: "وفاة الحاج محمد" } });
    fireEvent.change(screen.getByLabelText(new RegExp(S.articleBody)), { target: { value: "العزاء في الدوار" } });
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
    await waitFor(() => expect(screen.getByLabelText(new RegExp(S.articleTitle))).toHaveValue(ARTICLE.title));
    expect(kindButton(S.kind.news)).toHaveAttribute("aria-pressed", "true");
  });

  it("shows the sent screen for a new post waiting for review, and can start another", async () => {
    spy.mockImplementation(async () => json(201, { data: { ...ARTICLE, id: 9, review_status: "pending" } }));
    open("/articles/new?kind=deaths");
    fireEvent.change(screen.getByLabelText(new RegExp(S.articleTitle)), { target: { value: "وفاة الحاج محمد" } });
    fireEvent.change(screen.getByLabelText(new RegExp(S.articleBody)), { target: { value: "العزاء في الدوار" } });
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    expect(await screen.findByRole("heading", { name: S.articleSentTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.articleSentAddAnother }));
    expect(screen.getByLabelText(new RegExp(S.articleTitle))).toHaveValue("");
    expect(kindButton(S.kind.deaths)).toHaveAttribute("aria-pressed", "true");
  });

  it("no longer offers delete in the form (the article page menu does)", async () => {
    open("/articles/5/edit");
    await waitFor(() => expect(screen.getByLabelText(new RegExp(S.articleTitle))).toHaveValue(ARTICLE.title));
    expect(screen.queryByRole("button", { name: S.delete })).not.toBeInTheDocument();
  });
});
