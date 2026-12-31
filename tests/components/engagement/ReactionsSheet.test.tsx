import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ReactionsSheet from "@/components/engagement/ReactionsSheet";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json } from "../../helpers";

/** An observer that reports nothing until the test says the end of the list is in view. */
let observers: IntersectionObserverCallback[] = [];
class FakeObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    observers.push(this.cb);
  }
  disconnect() {
    observers = observers.filter((c) => c !== this.cb);
  }
}
const reachEnd = () =>
  act(async () => {
    for (const cb of [...observers]) {
      cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  });

const entry = (id: number, name: string, kind: string, verified = false) => ({
  kind,
  created_at: "2026-12-01T10:00:00Z",
  user: { id, name, verified, avatar_url: null },
});
const ALL = [entry(11, "منى", "like"), entry(12, "سعيد", "love", true), entry(13, "هدى", "like")];
const answer = (data: unknown[], page = 1, totalPages = 1) =>
  json(200, {
    data,
    meta: { page, per_page: 30, total: data.length, total_pages: totalPages, counts: { like: 2, love: 1, pray: 0 } },
  });

type Serve = (url: URL) => Response | Promise<Response>;
const serve = (handler?: Serve) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (!url.pathname.endsWith("/articles/5/reactions")) return json(404, {});
    if (handler) return handler(url);
    const kind = url.searchParams.get("kind");
    return answer(ALL.filter((e) => !kind || e.kind === kind));
  });
const calls = (spy: ReturnType<typeof serve>) => spy.mock.calls.map(([u]) => new URL(String(u)));

const open = () => {
  const onClose = vi.fn();
  const onOpenProfile = vi.fn();
  render(
    <MemoryRouter>
      <ReactionsSheet articleId={5} onClose={onClose} onOpenProfile={onOpenProfile} />
    </MemoryRouter>,
  );
  return { onClose, onOpenProfile };
};
/** The sheet's history entry is pushed a tick after it mounts. */
const pushed = () => waitFor(() => expect(history.state?.reactionsSheet).toBeTruthy());
const row = (name: string) => screen.queryByRole("button", { name: new RegExp(name) });
const tab = (name: string) => screen.getByRole("tab", { name });

/** jsdom does not move focus on Tab, so focus moves here only when the sheet's trap moves it. */
const pressTab = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey });

const realMatchMedia = window.matchMedia;

beforeEach(() => {
  vi.restoreAllMocks();
  session.clear();
  history.replaceState(null, "");
  observers = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
  // Unmount first: an effect still pending would otherwise run without the fake observer.
  cleanup();
  vi.unstubAllGlobals();
  window.matchMedia = realMatchMedia;
});

describe("ReactionsSheet", () => {
  it("lists people with name, badge and their reaction", async () => {
    serve();
    open();
    expect(screen.getByRole("dialog", { name: S.reactionsTitle })).toBeInTheDocument();
    const saeed = await screen.findByRole("button", { name: /سعيد/ });
    expect(saeed).toHaveAccessibleName(new RegExp(S.reactLove));
    expect(within(saeed).getByRole("img", { name: S.badgeVerifiedUser })).toBeInTheDocument();
    expect(row("منى")).toHaveAccessibleName(new RegExp(S.reactLike));
    expect(within(row("منى")!).queryByRole("img", { name: S.badgeVerifiedUser })).toBeNull();
    expect(screen.getByText("سعيد")).toHaveAttribute("dir", "auto");
  });

  it("skips a reaction this app does not know", async () => {
    serve(() => answer([entry(11, "منى", "like"), entry(14, "علي", "wow")]));
    open();
    await screen.findByRole("button", { name: /منى/ });
    expect(row("علي")).toBeNull();
  });

  it("shows tabs for all and for each kind in use, with counts", async () => {
    serve();
    open();
    await screen.findByRole("button", { name: /منى/ });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      `${S.reactionsAll} ٣`,
      `${S.reactLike} ٢`,
      `${S.reactLove} ١`,
    ]);
    expect(tab(`${S.reactionsAll} ٣`)).toHaveAttribute("aria-selected", "true");
  });

  it("asks for one kind when its tab is chosen", async () => {
    const spy = serve();
    open();
    await screen.findByRole("button", { name: /منى/ });
    expect(calls(spy)[0].searchParams.has("kind")).toBe(false);
    fireEvent.click(tab(`${S.reactLove} ١`));
    // The tabs stay while the kind's list loads.
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(await screen.findByRole("button", { name: /سعيد/ })).toBeInTheDocument();
    expect(calls(spy).at(-1)!.searchParams.get("kind")).toBe("love");
    expect(row("منى")).toBeNull();
  });

  it("moves between tabs with the arrow keys", async () => {
    serve();
    open();
    await screen.findByRole("button", { name: /منى/ });
    const all = `${S.reactionsAll} ٣`;
    const like = `${S.reactLike} ٢`;
    const love = `${S.reactLove} ١`;
    const selected = (name: string) => {
      expect(tab(name)).toHaveFocus();
      expect(tab(name)).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("tab").filter((t) => t.tabIndex === 0)).toEqual([tab(name)]);
    };
    tab(all).focus();
    // The app reads right to left: the next tab is to the left.
    fireEvent.keyDown(tab(all), { key: "ArrowLeft" });
    selected(like);
    fireEvent.keyDown(tab(like), { key: "ArrowRight" });
    selected(all);
    fireEvent.keyDown(tab(all), { key: "ArrowRight" });
    selected(love);
  });

  it("points each tab at the panel it controls", async () => {
    serve();
    open();
    await screen.findByRole("button", { name: /منى/ });
    const panel = screen.getByRole("tabpanel");
    for (const t of screen.getAllByRole("tab")) {
      expect(t.id).toBeTruthy();
      expect(t).toHaveAttribute("aria-controls", panel.id);
    }
    expect(panel).toHaveAccessibleName(`${S.reactionsAll} ٣`);
  });

  it("keeps Shift+Tab inside from a selected tab that is not the first", async () => {
    serve();
    open();
    await screen.findByRole("button", { name: /منى/ });
    fireEvent.click(tab(`${S.reactLike} ٢`));
    await screen.findByRole("button", { name: /هدى/ });
    tab(`${S.reactLike} ٢`).focus();
    pressTab(true);
    expect(row("هدى")).toHaveFocus();
  });

  it("keeps Shift+Tab inside right after opening", async () => {
    serve();
    open();
    expect(screen.getByRole("dialog")).toHaveFocus();
    await screen.findByRole("button", { name: /منى/ });
    pressTab(true);
    expect(row("هدى")).toHaveFocus();
  });

  it("wraps Tab from the last person to the selected tab", async () => {
    serve();
    open();
    await screen.findByRole("button", { name: /منى/ });
    fireEvent.click(tab(`${S.reactLike} ٢`));
    await screen.findByRole("button", { name: /هدى/ });
    row("هدى")!.focus();
    pressTab();
    expect(tab(`${S.reactLike} ٢`)).toHaveFocus();
  });

  it("keeps one height whichever tab is shown, with the list scrolling inside", async () => {
    serve();
    open();
    await screen.findByRole("button", { name: /منى/ });
    expect(screen.getByRole("dialog")).toHaveClass("h-[70vh]", "flex", "flex-col");
    expect(screen.getByRole("tabpanel")).toHaveClass("flex-1", "min-h-0", "overflow-y-auto");
  });

  it("shows person-sized placeholders while loading", () => {
    serve();
    open();
    const rows = [...screen.getByLabelText(S.loading).children];
    expect(rows.length).toBeGreaterThan(0);
    for (const placeholder of rows) expect(placeholder).toHaveClass("h-14");
  });

  it("keeps Tab inside after retry removes the focused button", async () => {
    let fail = true;
    serve(() => (fail ? json(500, {}) : answer(ALL)));
    open();
    const retry = await screen.findByRole("button", { name: S.retry });
    retry.focus();
    fail = false;
    fireEvent.click(retry);
    await screen.findByRole("button", { name: /منى/ });
    expect(document.body).toHaveFocus();
    // Not cancelled would mean the browser moves on, to the page behind.
    expect(pressTab()).toBe(false);
    expect(tab(`${S.reactionsAll} ٣`)).toHaveFocus();
    tab(`${S.reactionsAll} ٣`).blur();
    expect(pressTab(true)).toBe(false);
    expect(row("هدى")).toHaveFocus();
  });

  it("loads more people when the end comes into view", async () => {
    const spy = serve((url) =>
      url.searchParams.get("page") === "2"
        ? answer([entry(14, "علي", "like")], 2, 2)
        : answer([entry(11, "منى", "like")], 1, 2),
    );
    open();
    await screen.findByRole("button", { name: /منى/ });
    await reachEnd();
    expect(await screen.findByRole("button", { name: /علي/ })).toBeInTheDocument();
    expect(row("منى")).toBeInTheDocument();
    expect(calls(spy).at(-1)!.searchParams.get("page")).toBe("2");
  });

  it("never shows a person twice", async () => {
    const errors = vi.spyOn(console, "error");
    serve((url) =>
      url.searchParams.get("page") === "2"
        ? answer([entry(11, "منى", "like"), entry(14, "علي", "like")], 2, 2)
        : answer([entry(11, "منى", "like")], 1, 2),
    );
    open();
    await screen.findByRole("button", { name: /منى/ });
    await reachEnd();
    await screen.findByRole("button", { name: /علي/ });
    expect(screen.getAllByRole("button", { name: /منى/ })).toHaveLength(1);
    expect(errors).not.toHaveBeenCalled();
  });

  it("shows the loading, empty and error states", async () => {
    let fail = true;
    const spy = serve(() =>
      fail
        ? json(404, { error: { code: "not_found", message: "العنصر غير موجود." } })
        : json(200, { data: [], meta: { total_pages: 1, total: 0, counts: { like: 0, love: 0, pray: 0 } } }),
    );
    open();
    expect(screen.getByLabelText(S.loading)).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("العنصر غير موجود.");
    expect(screen.queryByRole("tab")).toBeNull();
    fail = false;
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: S.retry }));
    expect(await screen.findByText(S.reactionsEmpty)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("closes, then opens the profile, when a person is picked", async () => {
    serve();
    const { onClose, onOpenProfile } = open();
    const saeed = await screen.findByRole("button", { name: /سعيد/ });
    await pushed();
    fireEvent.click(saeed);
    // Not before our history entry is gone.
    expect(onOpenProfile).not.toHaveBeenCalled();
    await waitFor(() => expect(onOpenProfile).toHaveBeenCalledWith(12));
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onOpenProfile.mock.invocationCallOrder[0]);
  });

  it("closes on Escape", async () => {
    serve();
    const { onClose, onOpenProfile } = open();
    await pushed();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onOpenProfile).not.toHaveBeenCalled();
  });

  it("closes on the phone's Back button", async () => {
    serve();
    const { onClose } = open();
    await pushed();
    act(() => history.back());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("is a bottom sheet on a phone", () => {
    serve();
    open();
    expect(screen.getByTestId("sheet-handle")).toBeInTheDocument();
  });

  it("is a centred dialog from 640px up", async () => {
    window.matchMedia = (query: string) =>
      ({
        matches: query === "(min-width: 640px)",
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList;
    serve();
    open();
    expect(screen.getByRole("dialog", { name: S.reactionsTitle })).toBeInTheDocument();
    expect(screen.queryByTestId("sheet-handle")).toBeNull();
  });
});
