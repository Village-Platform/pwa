import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AddSheetHost, { openAddSheet } from "@/components/AddSheet.jsx";
import { guarded } from "@/routes.jsx";
import { session } from "@/lib/session";
import { __setStoriesForTest } from "@/lib/stories/store";
import { S } from "@/lib/strings";

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function GoElsewhere() {
  const nav = useNavigate();
  return <button onClick={() => nav("/news")}>elsewhere</button>;
}

const renderAt = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/firms/new" element={guarded({ element: <Where />, guards: ["user"] })} />
        <Route path="/articles/new" element={guarded({ element: <Where />, guards: ["user"] })} />
        <Route path="/market/new" element={guarded({ element: <Where />, guards: ["user"] })} />
        <Route path="/stories/new" element={guarded({ element: <Where />, guards: ["user"] })} />
        <Route path="*" element={<GoElsewhere />} />
      </Routes>
      <AddSheetHost />
    </MemoryRouter>,
  );

const open = () => act(() => openAddSheet());

describe("AddSheet", () => {
  it("lists the four options with their hints", () => {
    renderAt();
    open();
    expect(screen.getByRole("dialog", { name: S.addSheetTitle })).toHaveTextContent(S.addSheetSubtitle);
    for (const [title, hint] of [
      [S.addFirm, S.addOptionFirmHint],
      [S.addOptionNews, S.addOptionNewsHint],
      [S.addOptionDeaths, S.addOptionDeathsHint],
      [S.addOptionSell, S.addOptionSellHint],
    ])
      expect(screen.getByRole("button", { name: new RegExp(`^${title}`) })).toHaveTextContent(hint);
  });

  it.each([
    [S.addFirm, "/firms/new"],
    [S.addOptionNews, "/articles/new?kind=news"],
    [S.addOptionDeaths, "/articles/new?kind=deaths"],
    [S.addOptionSell, "/market/new"],
  ])("%s opens %s for a signed-in user and closes", (title, target) => {
    session.signIn({ token: "t", user: { id: 1, name: "Ali" } });
    renderAt();
    open();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${title}`) }));
    expect(screen.getByTestId("where")).toHaveTextContent(target);
    expect(screen.queryByRole("dialog")).toBeNull();
    session.clear();
  });

  it("sends a guest to login first", () => {
    session.clear();
    renderAt();
    open();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${S.addOptionSell}`) }));
    expect(screen.getByText("login page")).toBeInTheDocument();
  });

  // Android's AddSheet keeps a ✕ beside its title, unlike the other sheets; the drag handle sits above.
  it("closes from its close button", () => {
    renderAt();
    open();
    expect(screen.getByTestId("sheet-handle")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["the user can post", { can_post: true, next_post_at: null }],
    ["the user posted in the last 24 hours", { can_post: false, next_post_at: "2026-12-24T09:00:00Z" }],
  ])("adds the story entry when %s", (_name, meta) => {
    session.signIn({ token: "t", user: { id: 1, name: "Ali" } });
    __setStoriesForTest({ data: [], meta });
    renderAt();
    open();
    const entry = screen.getByRole("button", { name: new RegExp(`^${S.addOptionStory}`) });
    expect(entry).toHaveTextContent(S.addOptionStoryHint);
    fireEvent.click(entry);
    expect(screen.getByTestId("where")).toHaveTextContent("/stories/new");
    session.clear();
  });

  it.each([
    ["the feed is unknown", null],
    ["stories are off", { data: [], meta: { can_post: false, next_post_at: null } }],
  ])("has no story entry when %s", (_name, feed) => {
    session.signIn({ token: "t", user: { id: 1, name: "Ali" } });
    __setStoriesForTest(feed);
    renderAt();
    open();
    expect(screen.queryByRole("button", { name: new RegExp(`^${S.addOptionStory}`) })).toBeNull();
    session.clear();
  });

  it("closes when another screen opens", () => {
    renderAt();
    open();
    act(() => screen.getByText("elsewhere").click());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
