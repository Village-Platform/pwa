import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ImageViewer from "@/components/ImageViewer";
import { S } from "@/lib/strings";

// Lets the delayed history push (or a queued popstate) happen.
const tick = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const dialog = () => screen.getByRole("dialog", { name: S.viewPhoto });
const closeButton = () => screen.getByRole("button", { name: S.close });
const photo = (i = 0) => dialog().querySelectorAll("img")[i];
/** The row that slides sideways between photos. */
const track = () => dialog().querySelector<HTMLElement>("[dir=rtl]")!;
const counter = (i: number, n: number) => screen.queryByText(S.imageCounter(i, n));

type PointerType = "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel";

/** Speed decides what a release does, so each event carries its own time. */
let now = 0;
function pointer(type: PointerType, x: number, y: number, { id = 1, after = 100 } = {}) {
  now += after;
  const event = createEvent[type](photo(), { pointerId: id, pointerType: "touch", clientX: x, clientY: y });
  Object.defineProperty(event, "timeStamp", { value: now });
  fireEvent(photo(), event);
}

/** A drag from the middle of the screen that rests before the finger lifts, so it is not a fling. */
function drag(dx: number, dy: number) {
  pointer("pointerDown", 200, 400);
  pointer("pointerMove", 200 + dx, 400 + dy);
  pointer("pointerUp", 200 + dx, 400 + dy, { after: 300 });
}

function tap(x: number, y: number, after = 1000) {
  pointer("pointerDown", x, y, { after });
  pointer("pointerUp", x, y, { after: 30 });
}

async function open(urls = ["/a"], start?: number) {
  const onClose = vi.fn();
  const view = render(<ImageViewer urls={urls} start={start} onClose={onClose} />);
  await tick();
  return { onClose, ...view };
}

describe("ImageViewer", () => {
  beforeEach(() => {
    now = 1000;
    history.replaceState({ page: 1 }, "");
    // jsdom has no layout, no pointer capture and loads no images: a phone screen with 4:3 photos.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 800));
    Element.prototype.setPointerCapture = () => {};
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(4000);
    vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(3000);
  });

  afterEach(async () => {
    // Unmounting queues a history.back(): let it land here, not in the next test.
    cleanup();
    await tick();
    vi.restoreAllMocks();
    Reflect.deleteProperty(Element.prototype, "setPointerCapture");
  });

  it("shows one picture without a counter", async () => {
    await open();
    expect(dialog().querySelectorAll("img")).toHaveLength(1);
    expect(counter(1, 1)).not.toBeInTheDocument();
  });

  it.each([
    ["the close button", () => fireEvent.click(closeButton())],
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["a swipe down", () => drag(0, 200)],
    ["a swipe up", () => drag(0, -200)],
  ])("closes once with %s and leaves no history entry", async (_name, close) => {
    const { onClose } = await open();
    expect(history.state).toEqual({ page: 1, imageViewer: expect.any(String) });
    close();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await tick(250);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(history.state).toEqual({ page: 1 });
  });

  it("closes once when the close button is used while a swipe is animating out", async () => {
    const { onClose } = await open();
    drag(0, 200);
    fireEvent.click(closeButton());
    await tick(250);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes with the phone's back button", async () => {
    const { onClose } = await open();
    act(() => history.back());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("springs back after a 20px drag", async () => {
    const { onClose } = await open();
    drag(0, 20);
    await tick(250);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not close on a cancelled drag", async () => {
    const { onClose } = await open();
    pointer("pointerDown", 200, 400);
    pointer("pointerMove", 200, 700);
    pointer("pointerCancel", 200, 700);
    await tick(250);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("goes back at once, with no transitions, when the user asked for less motion", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const { onClose } = await open();
    const back = vi.spyOn(history, "back");
    expect(photo().style.transition).toBe("none");
    drag(0, 200);
    expect(back).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("counts from the start index, kept within the list", async () => {
    const { unmount } = await open(["/a", "/b", "/c"], 1);
    expect(counter(2, 3)).toBeInTheDocument();
    unmount();
    await tick();
    await open(["/a", "/b", "/c"], 9);
    expect(counter(3, 3)).toBeInTheDocument();
  });

  it("pages with the arrow keys: the next photo is to the left", async () => {
    await open(["/a", "/b"]);
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(counter(1, 2)).toBeInTheDocument();
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(counter(2, 2)).toBeInTheDocument();
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(counter(2, 2)).toBeInTheDocument();
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(counter(1, 2)).toBeInTheDocument();
  });

  it("pages with a sideways swipe, not with a short or impossible one", async () => {
    const { onClose } = await open(["/a", "/b"]);
    drag(-200, 0);
    drag(40, 0);
    expect(counter(1, 2)).toBeInTheDocument();
    drag(200, 60);
    expect(counter(2, 2)).toBeInTheDocument();
    drag(-200, 0);
    expect(counter(1, 2)).toBeInTheDocument();
    await tick(250);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pages on a short fling", async () => {
    await open(["/a", "/b"]);
    pointer("pointerDown", 200, 400);
    pointer("pointerMove", 240, 400, { after: 30 });
    pointer("pointerUp", 250, 400, { after: 10 });
    expect(counter(2, 2)).toBeInTheDocument();
  });

  it("zooms on a double tap, then drags the photo instead of closing, and zooms back out", async () => {
    const { onClose } = await open();
    tap(200, 400);
    tap(200, 400, 100);
    expect(photo().style.transform).toBe("translate(0px) scale(2.5)");
    drag(100, 200);
    // Shown 1000 × 750: 300px to spare sideways, none up or down.
    expect(photo().style.transform).toBe("translate(100px) scale(2.5)");
    tap(200, 400);
    tap(200, 400, 100);
    expect(photo().style.transform).toBe("translate(0px) scale(1)");
    await tick(350);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pages from a zoomed photo only at its edge, and resets the zoom", async () => {
    await open(["/a", "/b"]);
    tap(200, 400);
    tap(200, 400, 100);
    drag(500, 0);
    expect(counter(1, 2)).toBeInTheDocument();
    expect(photo().style.transform).toBe("translate(300px) scale(2.5)");
    drag(200, 0);
    expect(counter(2, 2)).toBeInTheDocument();
    expect(photo(0).style.transform).toBe("translate(0px) scale(1)");
    expect(photo(1).style.transform).toBe("translate(0px) scale(1)");
  });

  it("pinches, and the second finger cancels a closing swipe", async () => {
    const { onClose } = await open();
    pointer("pointerDown", 150, 400);
    pointer("pointerMove", 150, 600);
    pointer("pointerDown", 250, 600, { id: 2 });
    pointer("pointerMove", 350, 600, { id: 2 });
    expect(photo().style.transform).toMatch(/scale\(2\)$/);
    pointer("pointerUp", 350, 600, { id: 2 });
    pointer("pointerUp", 150, 600);
    await tick(250);
    expect(onClose).not.toHaveBeenCalled();
    expect(photo().style.transform).toMatch(/scale\(2\)$/);
  });

  it("ignores the finger left over from a pinch that ended at 1x", async () => {
    const { onClose } = await open();
    pointer("pointerDown", 150, 400);
    pointer("pointerDown", 250, 400, { id: 2 });
    pointer("pointerUp", 250, 400, { id: 2 });
    pointer("pointerMove", 150, 700);
    pointer("pointerUp", 150, 700);
    await tick(250);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("zooms with ctrl + wheel and keeps the browser from zooming the page", async () => {
    await open();
    // fireEvent returns false when the default was prevented.
    expect(fireEvent.wheel(photo(), { deltaY: -50, ctrlKey: true, clientX: 200, clientY: 400 })).toBe(false);
    expect(photo().style.transform).toMatch(/scale\(1\.6/);
    expect(fireEvent.wheel(photo(), { deltaY: -50 })).toBe(true);
  });

  it("hides and shows the controls on a tap, keeping them for screen readers", async () => {
    await open(["/a", "/b"]);
    const bar = closeButton().parentElement;
    tap(200, 400);
    await waitFor(() => expect(bar).toHaveClass("opacity-0"));
    expect(closeButton()).toBeInTheDocument();
    tap(200, 400);
    await waitFor(() => expect(bar).not.toHaveClass("opacity-0"));
  });

  describe("on an entry an earlier viewer left behind, as after a reload", () => {
    it.each([
      ["the close button", () => fireEvent.click(closeButton())],
      ["a swipe down", () => drag(0, 200)],
      ["the phone's back button", () => act(() => history.back())],
    ])("still closes once with %s", async (_name, close) => {
      history.replaceState({ page: 1, imageViewer: true }, "");
      const { onClose } = await open();
      close();
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      await tick(250);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps a reversed page drag on the side it started toward", async () => {
    await open(["/a", "/b", "/c"], 1);
    pointer("pointerDown", 200, 400);
    pointer("pointerMove", 300, 400);
    pointer("pointerMove", 0, 400);
    expect(track().style.transform).toBe("translateX(calc(100% + 0px))");
    pointer("pointerUp", 0, 400, { after: 10 });
    expect(counter(2, 3)).toBeInTheDocument();
  });

  it("moves the row of photos with a sideways drag", async () => {
    await open(["/a", "/b"]);
    pointer("pointerDown", 200, 400);
    pointer("pointerMove", 300, 400);
    expect(track().style.transform).toBe("translateX(calc(0% + 100px))");
    pointer("pointerUp", 200, 400, { after: 300 });
    expect(track().style.transform).toBe("translateX(calc(0% + 0px))");
  });

  it("puts the photo and the backdrop back when a pinch cancels a swipe down", async () => {
    await open();
    const lifted = photo().closest<HTMLElement>("[dir=rtl]")!.parentElement!;
    const backdrop = dialog().firstElementChild as HTMLElement;
    pointer("pointerDown", 150, 400);
    pointer("pointerMove", 150, 600);
    expect(lifted.style.transform).toBe("translateY(200px)");
    expect(Number(backdrop.style.opacity)).toBeLessThan(1);
    pointer("pointerDown", 250, 600, { id: 2 });
    expect(lifted.style.transform).toBe("translateY(0px)");
    expect(backdrop.style.opacity).toBe("1");
  });

  it("goes on panning with the finger left over from a pinch", async () => {
    await open();
    pointer("pointerDown", 150, 400);
    pointer("pointerDown", 250, 400, { id: 2 });
    pointer("pointerMove", 350, 400, { id: 2 });
    pointer("pointerUp", 350, 400, { id: 2 });
    // Twice the size, and 50px along with the point between the fingers.
    expect(photo().style.transform).toBe("translate(50px) scale(2)");
    pointer("pointerMove", 200, 400);
    expect(photo().style.transform).toBe("translate(100px) scale(2)");
  });

  it.each([
    ["a drag", () => pointer("pointerMove", 100, 300, { id: 1 })],
    ["a pinch", () => pointer("pointerDown", 300, 300, { id: 2 })],
  ])("drops a tap that was waiting when %s starts", async (_name, start) => {
    await open();
    tap(200, 400);
    pointer("pointerDown", 100, 100, { after: 50 });
    start();
    await tick(350);
    expect(closeButton().parentElement).not.toHaveClass("opacity-0");
  });

  it("keeps every touch and trackpad pinch inside the viewer, the close button included", async () => {
    const onTouchStart = vi.fn();
    render(
      <div onTouchStart={onTouchStart}>
        <ImageViewer urls={["/a"]} onClose={vi.fn()} />
      </div>,
    );
    await tick();
    expect(dialog()).toHaveClass("touch-none");
    fireEvent.touchStart(closeButton());
    expect(onTouchStart).not.toHaveBeenCalled();
    expect(fireEvent.wheel(closeButton(), { deltaY: -50, ctrlKey: true })).toBe(false);
  });

  it("stops the page behind from scrolling while it is open", async () => {
    document.body.style.overflow = "auto";
    const { unmount } = await open();
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
  });
});
