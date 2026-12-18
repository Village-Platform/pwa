import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Article from "@/features/news/Article.jsx";
import { session } from "@/lib/session";
import { json, testUser } from "../../helpers";

beforeEach(() => {
  session.signIn({ token: "t", user: testUser({ id: 1 }) });
  vi.restoreAllMocks();
});

describe("Article", () => {
  it("opens the author's profile", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, {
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
});
