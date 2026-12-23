import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import StoriesRow from "@/features/stories/StoriesRow";
import { toast } from "@/components/Toast.jsx";
import { session } from "@/lib/session";
import { markSeen } from "@/lib/stories/seen";
import { __setStoriesForTest, useStories } from "@/lib/stories/store";
import { S } from "@/lib/strings";
import { testUser } from "../../helpers";
import { feedOf, group, story } from "./fixtures";

vi.mock("@/components/Toast.jsx", () => ({ toast: vi.fn() }));

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
const open = () =>
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<StoriesRow />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
const two = () => feedOf([group(12, "منى", [story(1)]), group(13, "حسن", [story(2)])]);
const add = () => screen.getByRole("button", { name: S.storyYours });

beforeEach(() => {
  session.clear();
  vi.clearAllMocks();
  __setStoriesForTest(null);
});

describe("StoriesRow", () => {
  it("renders nothing for an empty row", () => {
    __setStoriesForTest(feedOf([]));
    const { container } = open();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for a feed that failed to load", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    function Load() {
      const { reload } = useStories();
      return <button onClick={() => void reload()}>load</button>;
    }
    const { container } = render(
      <MemoryRouter>
        <Load />
        <StoriesRow />
      </MemoryRouter>,
    );
    await act(async () => fireEvent.click(screen.getByText("load")));
    expect(container.textContent).toBe("load");
    expect(screen.queryByLabelText(S.loading)).toBeNull();
  });

  it("draws the skeleton on the first load only", async () => {
    let fail = () => {};
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => new Promise((_, reject) => (fail = () => reject(new Error("offline")))));
    function Load() {
      const { reload } = useStories();
      return <button onClick={() => void reload()}>load</button>;
    }
    const tree = (row: boolean) => (
      <MemoryRouter>
        <Load />
        {row && <StoriesRow />}
      </MemoryRouter>
    );
    const view = render(tree(true));
    fireEvent.click(screen.getByText("load"));
    expect(screen.getByRole("status", { name: S.loading })).toBeInTheDocument();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    await act(async () => fail());
    await waitFor(() => expect(screen.queryByLabelText(S.loading)).toBeNull());
    view.rerender(tree(false));
    view.rerender(tree(true));
    fireEvent.click(screen.getByText("load"));
    expect(screen.queryByLabelText(S.loading)).toBeNull();
    await act(async () => fail());
  });

  it("asks a guest tapping the add circle to sign in", () => {
    __setStoriesForTest(two());
    open();
    fireEvent.click(add());
    expect(toast).toHaveBeenCalledWith(S.storySignIn);
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });

  it("takes a signed-in user from the add circle to the create page", () => {
    session.signIn({ token: "t", user: testUser() });
    __setStoriesForTest(feedOf([], { can_post: true }));
    open();
    fireEvent.click(add());
    expect(screen.getByTestId("where")).toHaveTextContent("/stories/new");
  });

  it("opens a group at its author", () => {
    __setStoriesForTest(two());
    open();
    fireEvent.click(screen.getByRole("button", { name: S.storyOfNew("حسن") }));
    expect(screen.getByTestId("where")).toHaveTextContent("/stories/13");
  });

  it("marks unseen and seen circles apart", () => {
    const feed = two();
    markSeen(2, feed.data[1].stories[0].expires_at);
    __setStoriesForTest(feed);
    open();
    const ring = (name: string) => screen.getByRole("button", { name }).firstElementChild!;
    expect(ring(S.storyOfNew("منى"))).toHaveClass("border-gold");
    expect(ring(S.storyOf("حسن"))).toHaveClass("border-line");
  });
});
