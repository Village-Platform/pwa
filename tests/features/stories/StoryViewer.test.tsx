import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import App from "@/App.jsx";
import { ApiError } from "@/api/client";
import { Api } from "@/api/endpoints";
import type { StoriesFeed, Story } from "@/api/types";
import StoryViewer from "@/features/stories/StoryViewer";
import { toast } from "@/components/Toast.jsx";
import { session } from "@/lib/session";
import { markSeen } from "@/lib/stories/seen";
import { __setStoriesForTest } from "@/lib/stories/store";
import { S } from "@/lib/strings";
import { testUser } from "../../helpers";
import { feedOf, group, story } from "./fixtures";

vi.mock("@/components/Toast.jsx", () => ({ toast: vi.fn(), default: () => null }));

function Where() {
  const l = useLocation();
  const type = useNavigationType();
  return (
    <p data-testid="where" data-type={type}>
      {l.pathname}
    </p>
  );
}

const open = (path = "/stories/12") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/stories/:authorId"
          element={
            <>
              <StoryViewer />
              <Where />
            </>
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

const feed = (first: Partial<Story> = {}) =>
  feedOf([group(12, "منى", [story(1, first), story(2)]), group(13, "حسن", [story(3), story(4)])]);
const preset = (value: StoriesFeed = feed()) => {
  __setStoriesForTest(value);
  return value;
};

const where = () => screen.getByTestId("where").textContent;
const shows = (id: number) => expect(screen.getByText(`story ${id}`)).toBeInTheDocument();
const key = (k: string) => fireEvent.keyDown(document.body, { key: k });
const run = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const fills = () => screen.getAllByTestId("story-progress").map((el) => parseFloat(el.style.width));
const button = (name: string) => screen.getByRole("button", { name });
const stage = () => screen.getByTestId("story-stage");

let now = 0;
function pointer(type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number, after = 100) {
  now += after;
  const event = createEvent[type](stage(), { pointerId: 1, pointerType: "touch", clientX: x, clientY: y });
  Object.defineProperty(event, "timeStamp", { value: now });
  fireEvent(stage(), event);
}
const tap = (x: number, held = 50) => {
  pointer("pointerDown", x, 400);
  pointer("pointerUp", x, 400, held);
};
const drag = (dx: number, dy: number) => {
  pointer("pointerDown", 200, 400);
  pointer("pointerMove", 200 + dx, 400 + dy);
  pointer("pointerUp", 200 + dx, 400 + dy, 300);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  session.clear();
  vi.clearAllMocks();
  __setStoriesForTest(null);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 800));
  Element.prototype.setPointerCapture = () => {};
  vi.spyOn(Api, "stories").mockImplementation(() => new Promise(() => {}));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("StoryViewer", () => {
  it("shows the first unseen story with the name, the time and a segment per story", () => {
    const value = feed();
    markSeen(1, value.data[0].stories[0].expires_at);
    preset(value);
    open();
    shows(2);
    expect(screen.getByText("منى")).toBeInTheDocument();
    expect(screen.getByText(S.ago.hours2)).toBeInTheDocument();
    expect(fills()).toEqual([100, 0]);
    expect(localStorage.getItem("aghour.stories.seen")).toContain('"2"');
  });

  it("moves with the arrows, right to left, and leaves after the very last story", () => {
    preset();
    open();
    key("ArrowLeft");
    shows(2);
    key("ArrowRight");
    shows(1);
    key("ArrowLeft");
    key("ArrowLeft");
    shows(3);
    expect(where()).toBe("/stories/13");
    expect(screen.getByTestId("where")).toHaveAttribute("data-type", "REPLACE");
    key("ArrowRight");
    shows(2);
    expect(where()).toBe("/stories/12");
    key("ArrowLeft");
    key("ArrowLeft");
    key("ArrowLeft");
    expect(where()).toBe("/");
  });

  it("changes author with ArrowDown and ArrowUp", () => {
    preset();
    open();
    key("ArrowDown");
    shows(3);
    key("ArrowUp");
    expect(where()).toBe("/stories/12");
  });

  it("taps: the left side goes forward, the right side back", () => {
    preset();
    open();
    tap(40);
    shows(2);
    tap(360);
    shows(1);
    tap(200);
    shows(1);
  });

  it("holds to pause, and a hold is not a tap", () => {
    preset();
    open();
    run(1000);
    pointer("pointerDown", 40, 400);
    run(10_000);
    expect(fills()[0]).toBeCloseTo(20, 0);
    pointer("pointerUp", 40, 400, 600);
    shows(1);
    run(4100);
    shows(2);
  });

  it("swipes: finger to the right is the next author, down closes, up does nothing", () => {
    preset();
    open();
    drag(150, 0);
    shows(3);
    // Back at the first author, at the first story not yet seen.
    drag(-150, 0);
    shows(2);
    drag(0, -300);
    shows(2);
    expect(where()).toBe("/stories/12");
    drag(0, 300);
    expect(where()).toBe("/");
  });

  it("toggles pause with Space and the button", () => {
    preset();
    open();
    key(" ");
    expect(button(S.storyPlay)).toBeInTheDocument();
    run(10_000);
    shows(1);
    fireEvent.click(button(S.storyPlay));
    expect(button(S.storyPause)).toBeInTheDocument();
    run(5100);
    shows(2);
  });

  it("waits for the picture, then gives it 7 seconds", () => {
    preset(feed({ image_url: "/a.jpg" }));
    const { container } = open();
    run(20_000);
    expect(fills()[0]).toBe(0);
    fireEvent.load(container.querySelector("img")!);
    run(6900);
    shows(1);
    run(200);
    shows(2);
  });

  it("starts the time when the picture fails", () => {
    preset(feed({ image_url: "/a.jpg" }));
    const { container } = open();
    fireEvent.error(container.querySelector("img")!);
    run(7100);
    shows(2);
  });

  it("stops while the tab is hidden", () => {
    preset();
    open();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    run(10_000);
    shows(1);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    run(5100);
    shows(2);
  });

  it("stops under reduced motion", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({ matches: query.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} }) as never,
    );
    preset();
    open();
    run(20_000);
    shows(1);
    expect(button(S.storyPlay)).toHaveAttribute("aria-disabled", "true");
    key("ArrowLeft");
    shows(2);
  });

  it("stops while the menu or the report sheet is open, and Escape closes only that layer", () => {
    preset();
    open();
    fireEvent.click(button(S.more));
    run(10_000);
    key("ArrowLeft");
    shows(1);
    key("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(where()).toBe("/stories/12");
    fireEvent.click(button(S.more));
    fireEvent.click(button(S.storyReport));
    run(10_000);
    shows(1);
    key("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(where()).toBe("/stories/12");
    run(5100);
    shows(2);
  });

  it("closes with Escape and with the close button", () => {
    preset();
    open();
    key("Escape");
    expect(where()).toBe("/");
  });

  const confirmDelete = () => {
    fireEvent.click(button(S.more));
    fireEvent.click(button(S.storyDelete));
    expect(screen.getByText(S.storyDeleteBody)).toBeInTheDocument();
    fireEvent.click(button(S.delete));
  };

  it("does not mention a wait to someone who may post now, as a super admin always may", () => {
    const value = feed({ can: { destroy: true } });
    preset({ ...value, meta: { can_post: true, next_post_at: null } });
    open();
    fireEvent.click(button(S.more));
    fireEvent.click(button(S.storyDelete));
    expect(screen.getByText(S.storyDeleteBodyNoWait)).toBeInTheDocument();
    expect(screen.queryByText(S.storyDeleteBody)).toBeNull();
  });

  it("closes with the close button", () => {
    preset();
    open();
    fireEvent.click(button(S.storyClose));
    expect(where()).toBe("/");
  });

  it("drops an open confirm when the story under it goes", () => {
    const value = preset(feed({ can: { destroy: true } }));
    open();
    fireEvent.click(button(S.more));
    fireEvent.click(button(S.storyDelete));
    act(() => __setStoriesForTest(feedOf([value.data[1]])));
    expect(screen.queryByRole("dialog")).toBeNull();
    shows(3);
  });

  it("keeps its place when a delete answers after the feed changed", async () => {
    let answer = (_: null) => {};
    vi.spyOn(Api, "deleteStory").mockReturnValue(new Promise<null>((resolve) => (answer = resolve)));
    const value = preset(feed({ can: { destroy: true } }));
    open();
    confirmDelete();
    act(() => __setStoriesForTest(feedOf([value.data[1]])));
    await act(async () => answer(null));
    shows(3);
    expect(where()).toBe("/stories/13");
  });

  it("opens the author's profile from the header", () => {
    preset();
    open();
    fireEvent.click(screen.getByText("منى"));
    expect(where()).toBe("/users/12");
  });

  it("offers in the menu only what the server allows", () => {
    preset(feed({ can: { destroy: true, report: false } }));
    open();
    fireEvent.click(button(S.more));
    expect(button(S.storyDelete)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.storyReport })).toBeNull();
    key("Escape");
    key("ArrowLeft");
    fireEvent.click(button(S.more));
    expect(screen.queryByRole("button", { name: S.storyDelete })).toBeNull();
    expect(button(S.storyReport)).toBeInTheDocument();
  });

  it("has no menu when nothing is allowed", () => {
    preset(feed({ can: {} }));
    open();
    expect(screen.queryByRole("button", { name: S.more })).toBeNull();
  });

  it("deletes after confirming and moves on", async () => {
    const remove = vi.spyOn(Api, "deleteStory").mockResolvedValue(null);
    preset(feed({ can: { destroy: true } }));
    open();
    confirmDelete();
    await waitFor(() => shows(2));
    expect(remove).toHaveBeenCalledWith(1);
    expect(toast).toHaveBeenCalledWith(S.storyDeleted);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fills()).toHaveLength(1);
  });

  it("moves on without an error when the story to delete is gone", async () => {
    vi.spyOn(Api, "deleteStory").mockRejectedValue(new ApiError("gone", { status: 404 }));
    preset(feed({ can: { destroy: true } }));
    open();
    confirmDelete();
    await waitFor(() => shows(2));
    expect(toast).not.toHaveBeenCalled();
    expect(Api.stories).toHaveBeenCalled();
  });

  it("goes Home after deleting the only story", async () => {
    vi.spyOn(Api, "deleteStory").mockResolvedValue(null);
    preset(feedOf([group(12, "منى", [story(1, { can: { destroy: true } })])]));
    open();
    confirmDelete();
    await waitFor(() => expect(where()).toBe("/"));
  });

  it("sends a report with its reason and note", async () => {
    const report = vi.spyOn(Api, "reportStory").mockResolvedValue(null);
    preset();
    open();
    sendReport();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(S.storyReportSent));
    expect(report).toHaveBeenCalledWith(1, "spam", "ليه");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when the story was already reported", async () => {
    vi.spyOn(Api, "reportStory").mockRejectedValue(new ApiError("x", { status: 409, code: "already_reported" }));
    preset();
    open();
    sendReport();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(S.storyAlreadyReported));
    expect(screen.queryByRole("dialog")).toBeNull();
    shows(1);
  });

  it("skips a story that is gone when reporting it", async () => {
    vi.spyOn(Api, "reportStory").mockRejectedValue(new ApiError("gone", { status: 404 }));
    preset();
    open();
    sendReport();
    await waitFor(() => shows(2));
    expect(toast).not.toHaveBeenCalled();
  });

  const three = () => feedOf([group(12, "منى", [story(1)]), group(13, "حسن", [story(3)]), group(1, "Ali", [story(5)])]);

  it("plays the own group first, as the row shows it", () => {
    session.signIn({ token: "t", user: testUser() });
    preset(three());
    open("/stories/1");
    shows(5);
    key("ArrowLeft");
    shows(1);
    key("ArrowLeft");
    shows(3);
  });

  it("plays a seen author after the unseen ones", () => {
    const value = three();
    markSeen(1, value.data[0].stories[0].expires_at);
    preset(value);
    open("/stories/13");
    key("ArrowLeft");
    shows(5);
    key("ArrowLeft");
    shows(1);
  });

  it("keeps the order it opened with when the feed reloads, new authors last", () => {
    session.signIn({ token: "t", user: testUser() });
    const value = three();
    preset(value);
    open("/stories/1");
    const added = group(14, "سعاد", [story(7)]);
    act(() => __setStoriesForTest(feedOf([added, ...value.data])));
    for (const id of [1, 3, 7]) {
      key("ArrowLeft");
      shows(id);
    }
  });

  const sendReport = () => {
    fireEvent.click(button(S.more));
    fireEvent.click(button(S.storyReport));
    fireEvent.click(screen.getByLabelText(S.storyReportReasons.spam));
    fireEvent.change(screen.getByLabelText(S.listingReportNote), { target: { value: "ليه" } });
    fireEvent.click(button(S.listingReportSend));
  };

  const openDeleteAndCancel = () => {
    fireEvent.click(button(S.more));
    fireEvent.click(button(S.storyDelete));
    fireEvent.click(button(S.delete));
    fireEvent.click(button(S.cancel));
  };

  it("leaves a newer layer open when a delete answers after its dialog was dismissed", async () => {
    let fail = (_: Error) => {};
    vi.spyOn(Api, "deleteStory").mockReturnValue(new Promise<null>((_, reject) => (fail = reject)));
    preset(feed({ can: { destroy: true } }));
    open();
    openDeleteAndCancel();
    fireEvent.click(button(S.more));
    await act(async () => fail(new ApiError("x", { status: 500 })));
    expect(button(S.storyDelete)).toBeInTheDocument();
  });

  it("leaves a newer layer open when a report answers after its sheet was dismissed", async () => {
    let answer = (_: null) => {};
    vi.spyOn(Api, "reportStory").mockReturnValue(new Promise<null>((resolve) => (answer = resolve)));
    preset();
    open();
    sendReport();
    key("Escape");
    fireEvent.click(button(S.more));
    await act(async () => answer(null));
    expect(button(S.storyReport)).toBeInTheDocument();
  });

  it("puts focus on the story after a layer closes, so Space pauses", () => {
    preset();
    open();
    button(S.more).focus();
    fireEvent.click(button(S.more));
    key("Escape");
    expect(stage()).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: " " });
    expect(button(S.storyPlay)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("goes Home for an author who is not in the feed, once it has loaded", async () => {
    vi.spyOn(Api, "stories").mockResolvedValue(feed());
    open("/stories/99");
    await waitFor(() => expect(where()).toBe("/"));
  });

  it("loads the feed on a direct visit", async () => {
    vi.spyOn(Api, "stories").mockResolvedValue(feed());
    open();
    await waitFor(() => shows(1));
  });

  it("asks for the feed on arrival, and again for another account", async () => {
    const load = vi.spyOn(Api, "stories").mockResolvedValue(feed());
    open();
    await waitFor(() => shows(1));
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => session.signIn({ token: "t", user: testUser() }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    shows(1);
  });

  it("goes Home when the feed does not load", async () => {
    vi.spyOn(Api, "stories").mockRejectedValue(new Error("offline"));
    open();
    await waitFor(() => expect(where()).toBe("/"));
  });

  it("skips a story that has expired", () => {
    preset(feed({ expires_at: new Date(Date.now() - 1000).toISOString() }));
    open();
    shows(2);
    expect(fills()).toHaveLength(1);
  });

  it("skips a story that expires while the viewer is open", () => {
    const soon = new Date(Date.now() + 60_000).toISOString();
    preset(feedOf([group(12, "منى", [story(1), story(2, { expires_at: soon }), story(3)])]));
    open();
    const later = Date.now() + 120_000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    key("ArrowLeft");
    shows(3);
    expect(Api.stories).toHaveBeenCalled();
  });

  it("follows the feed when it changes underneath", () => {
    const value = preset();
    open();
    act(() => __setStoriesForTest(feedOf([value.data[1]])));
    shows(3);
    expect(where()).toBe("/stories/13");
    act(() => __setStoriesForTest(feedOf([])));
    expect(where()).toBe("/");
  });
});

// The app remounts its screen on a new path: the viewer must survive moving between authors.
describe("StoryViewer in the app", () => {
  const start = (path: string) => {
    localStorage.setItem("aghour.welcomeDone", "1");
    localStorage.setItem("aghour.guideSeen", "1");
    session.signIn({ token: "t", user: testUser() });
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    window.scrollTo = () => {};
    window.history.replaceState(null, "", `${import.meta.env.BASE_URL}${path}`);
  };
  const atHome = () => window.location.pathname === import.meta.env.BASE_URL;
  const three = () =>
    feedOf([group(12, "منى", [story(1)]), group(13, "حسن", [story(3)]), group(14, "سعاد", [story(5)])]);

  it("stays mounted across authors", () => {
    start("stories/13");
    preset();
    render(<App />);
    shows(3);
    key(" ");
    key("ArrowRight");
    shows(2);
    expect(window.location.pathname).toMatch(/stories\/12$/);
    expect(button(S.storyPlay)).toBeInTheDocument();
  });

  const fromHome = async () => {
    start("");
    preset(three());
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: S.storyOfNew("منى") }));
    shows(1);
    key("ArrowDown");
    key("ArrowDown");
    shows(5);
    expect(window.history.state.idx).toBe(1);
  };
  // Back on the Home entry the app opened with: no second Home was added.
  const backOnFirstEntry = () =>
    waitFor(() => {
      expect(atHome()).toBe(true);
      expect(window.history.state.idx).toBe(0);
    });

  it("goes back to Home after the last story", async () => {
    await fromHome();
    key("ArrowLeft");
    await backOnFirstEntry();
  });

  it("goes back, adding no second Home, for an author who has gone", async () => {
    start("");
    preset(three());
    render(<App />);
    await screen.findByRole("button", { name: S.storyOfNew("منى") });
    act(() => {
      window.history.pushState({ idx: 1, key: "stale", usr: null }, "", `${import.meta.env.BASE_URL}stories/99`);
      window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    });
    await backOnFirstEntry();
  });

  it("stays where it was swiped to while closing", async () => {
    await fromHome();
    drag(0, 300);
    expect(stage().closest<HTMLElement>("[style*='translateY']")?.style.transform).toBe("translateY(300px)");
    await backOnFirstEntry();
  });

  it("goes back to Home with the close button", async () => {
    await fromHome();
    fireEvent.click(button(S.storyClose));
    await backOnFirstEntry();
  });
});
