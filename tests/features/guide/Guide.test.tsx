import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import App from "@/App.jsx";
import Guide from "@/features/guide/Guide";
import * as analytics from "@/lib/analytics";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { guideSeen, markGuideSeen } from "@/lib/guide";
import { S } from "@/lib/strings";

const P = S.guidePages;
const heading = (text: string) => screen.queryByRole("heading", { name: text });
const button = (name: string) => screen.getByRole("button", { name });
const FOOD = { features: { food_browsing: true }, dorfsys_api_url: "https://food.test" };

let track: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.restoreAllMocks();
  track = vi.spyOn(analytics, "track").mockImplementation(() => {});
  // Nothing here depends on an answer: every request just never comes back.
  vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
  window.scrollTo = vi.fn() as never;
  __setAppConfigForTest({ features: {} });
});

describe("Guide", () => {
  it("walks through every page and finishes", () => {
    const done = vi.fn();
    render(<Guide source="start" onDone={done} />);
    for (const text of [P.firms, P.news, P.market]) {
      expect(heading(text)).toBeInTheDocument();
      expect(button(S.guideSkip)).toBeInTheDocument();
      fireEvent.click(button(S.guideNext));
    }
    expect(heading(P.add)).toBeInTheDocument();
    expect(button(S.guideSkip)).toBeInTheDocument();
    expect(guideSeen()).toBe(false);
    fireEvent.click(button(S.startNow));
    fireEvent.click(button(S.startNow));
    expect(done).toHaveBeenCalledTimes(1);
    expect(guideSeen()).toBe(true);
    expect(track).toHaveBeenCalledWith("guide_closed", { result: "finished", page: "add", source: "start" });
  });

  it("is skipped with one tap, and with Escape", () => {
    const done = vi.fn();
    const { unmount } = render(<Guide source="settings" onDone={done} />);
    fireEvent.click(button(S.guideSkip));
    expect(guideSeen()).toBe(true);
    expect(track).toHaveBeenCalledWith("guide_closed", { result: "skipped", page: "firms", source: "settings" });
    unmount();
    render(<Guide source="settings" onDone={done} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(done).toHaveBeenCalledTimes(2);
  });

  it("adds the food page when the flags arrive, without moving the reader", () => {
    render(<Guide source="start" onDone={() => {}} />);
    fireEvent.click(button(S.guideNext));
    act(() => __setAppConfigForTest(FOOD));
    expect(heading(P.news)).toBeInTheDocument();
    fireEvent.click(button(S.guideNext));
    fireEvent.click(button(S.guideNext));
    expect(heading(P.food)).toBeInTheDocument();
  });

  it("moves with the arrow keys and by swiping, right to left", () => {
    render(<Guide source="start" onDone={() => {}} />);
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(button(S.guideNext), { key: "ArrowLeft" });
    expect(heading(P.news)).toBeInTheDocument();
    fireEvent.keyDown(button(S.guideNext), { key: "ArrowRight" });
    expect(heading(P.firms)).toBeInTheDocument();
    const swipe = (from: number, to: number) => {
      fireEvent.touchStart(dialog, { touches: [{ clientX: from, clientY: 300 }] });
      fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: to, clientY: 310 }] });
    };
    swipe(100, 220);
    expect(heading(P.news)).toBeInTheDocument();
    swipe(220, 100);
    swipe(220, 100); // no page before the first
    expect(heading(P.firms)).toBeInTheDocument();
  });

  it("ends with the install steps on an iPhone", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1",
    );
    render(<Guide source="start" onDone={() => {}} />);
    for (let i = 0; i < 4; i++) fireEvent.click(button(S.guideNext));
    expect(heading(P.install)).toBeInTheDocument();
    expect(screen.getByText(S.installStep2)).toBeInTheDocument();
    expect(button(S.startNow)).toBeInTheDocument();
  });
});

describe("Guide at the start of the app", () => {
  const open = (path: string) => {
    window.history.replaceState(null, "", path);
    return render(<App />);
  };
  const guide = () => screen.queryByRole("dialog", { name: S.guideTitle });

  it("comes once, after the welcome page", () => {
    const { unmount } = open("/");
    expect(guide()).not.toBeInTheDocument();
    fireEvent.click(button(S.startNow));
    fireEvent.click(button(S.guideSkip));
    expect(guide()).not.toBeInTheDocument();
    unmount();
    open("/");
    expect(guide()).not.toBeInTheDocument();
  });

  it("comes once for someone who was welcomed before the update", () => {
    localStorage.setItem("aghour.welcomeDone", "1");
    open("/");
    expect(guide()).toBeInTheDocument();
  });

  it("goes on to login when that was chosen on the welcome page", async () => {
    open("/");
    fireEvent.click(button(S.haveAccountLogin));
    fireEvent.click(button(S.guideSkip));
    await vi.waitFor(() => expect(window.location.pathname).toBe("/login"));
  });

  it("never covers a shared link, and waits for the next normal start", () => {
    localStorage.setItem("aghour.welcomeDone", "1");
    const { unmount } = open("/emergency");
    expect(guide()).not.toBeInTheDocument();
    unmount();
    open("/");
    expect(guide()).toBeInTheDocument();
  });

  it("opens again from its own page after it was seen", () => {
    markGuideSeen();
    open("/guide");
    expect(guide()).toBeInTheDocument();
    fireEvent.click(button(S.guideSkip));
    expect(track).toHaveBeenCalledWith("guide_closed", expect.objectContaining({ source: "settings" }));
  });
});
