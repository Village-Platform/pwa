import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITOR_SHAPES, ImageEditorDialog } from "@/components/ImageEditorDialog";
import { encodeImage, type CropShape, type Rect } from "@/lib/images";
import { S } from "@/lib/strings";

vi.mock("@/lib/images", async (original) => ({
  ...(await original<typeof import("@/lib/images")>()),
  encodeImage: vi.fn(),
}));

// Lets the delayed history push (or a queued popstate) happen.
const tick = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const button = (name: string) => screen.getByRole("button", { name });
const stage = () => screen.getByRole("application", { name: S.cropStage });
const slider = () => screen.getByRole("slider", { name: S.zoom });
const key = (name: string, init = {}) => fireEvent.keyDown(stage(), { key: name, ...init });
const corner = (name: string) => stage().querySelector(`[data-corner="${name}"]`)!;
const picture = () => stage().querySelector("canvas")!;
const grid = () => screen.queryByTestId("crop-grid");

type PointerType = "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel";
function pointer(type: PointerType, x: number, y: number, id = 1, target: Element = stage()) {
  fireEvent(target, createEvent[type](target, { pointerId: id, pointerType: "touch", clientX: x, clientY: y }));
}
function drag(from: [number, number], to: [number, number], target?: Element) {
  pointer("pointerDown", ...from, 1, target);
  pointer("pointerMove", ...to);
  pointer("pointerUp", ...to);
}

const encode = vi.mocked(encodeImage);
const BLOB = new Blob(["webp"], { type: "image/webp" });
const closeBitmap = vi.fn();

/** Where the picture is drawn, in the stage's pixels. */
function shownPicture(): Rect {
  const { left, top, width, height } = picture().style;
  return { x: parseFloat(left), y: parseFloat(top), width: parseFloat(width), height: parseFloat(height) };
}

function expectRect(actual: Rect, expected: Rect) {
  for (const side of ["x", "y", "width", "height"] as const) expect(actual[side]).toBeCloseTo(expected[side], 3);
}

async function open(shapes: CropShape[] = EDITOR_SHAPES) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ImageEditorDialog
      file={new Blob(["x"])}
      shapes={shapes}
      maxPx={1280}
      maxBytes={4_000_000}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  await screen.findByRole("application", { name: S.cropStage });
  await tick();
  return { onConfirm, onCancel, ...view };
}

/** Confirms and answers the crop that was asked for. The save itself fails, so the editor stays open. */
async function savedCrop(): Promise<Rect> {
  encode.mockClear();
  encode.mockRejectedValueOnce(new Error("image too large"));
  fireEvent.click(button(S.confirm));
  await waitFor(() => expect(encode).toHaveBeenCalledTimes(1));
  await tick();
  return encode.mock.calls[0][1].crop!;
}

describe("ImageEditor", () => {
  beforeEach(() => {
    history.replaceState({ page: 1 }, "");
    encode.mockReset().mockResolvedValue(BLOB);
    closeBitmap.mockReset();
    // jsdom has no layout, canvas or pointer capture. The frame has 400 × 400 to itself (24px margins), so
    // the 1200 × 800 picture shows at a third of its size: 400 × 267.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 448, 448));
    Element.prototype.setPointerCapture = () => {};
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 1200, height: 800, close: closeBitmap })),
    );
    const ctx = { scale() {}, translate() {}, rotate() {}, drawImage() {} };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  });

  afterEach(async () => {
    // Unmounting queues a history.back(): let it land here, not in the next test.
    cleanup();
    await tick();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, "setPointerCapture");
  });

  it("offers the shapes it is given, with the first one chosen", async () => {
    await open();
    const row = screen.getByRole("group", { name: S.cropShape });
    expect([...row.querySelectorAll("button")].map((b) => b.textContent)).toEqual(
      EDITOR_SHAPES.map((shape) => S.cropShapes[shape]),
    );
    expect(button(S.cropShapes.free)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button(S.cropShapes.square));
    expect(button(S.cropShapes.free)).toHaveAttribute("aria-pressed", "false");
    expect(button(S.cropShapes.square)).toHaveAttribute("aria-pressed", "true");
  });

  it("has no shape row and no corners for the round frame", async () => {
    await open(["circle"]);
    expect(screen.queryByRole("group", { name: S.cropShape })).not.toBeInTheDocument();
    expect(corner("se")).toBeNull();
    expectRect(await savedCrop(), { x: 200, y: 0, width: 800, height: 800 });
  });

  it.each([
    ["free", { x: 0, y: 0, width: 1200, height: 800 }],
    ["original", { x: 0, y: 0, width: 1200, height: 800 }],
    ["square", { x: 200, y: 0, width: 800, height: 800 }],
    ["portrait", { x: 280, y: 0, width: 640, height: 800 }],
    ["wide", { x: 0, y: 62.5, width: 1200, height: 675 }],
  ] as const)("saves the %s crop", async (shape, crop) => {
    const { onConfirm, onCancel } = await open();
    fireEvent.click(button(S.cropShapes[shape]));
    fireEvent.click(button(S.confirm));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(BLOB));
    expectRect(encode.mock.calls[0][1].crop!, crop);
    expect(encode).toHaveBeenCalledWith(
      expect.objectContaining({ width: 1200, height: 800 }),
      expect.objectContaining({ maxPx: 1280, maxBytes: 4_000_000, rotate: 0 }),
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(history.state).toEqual({ page: 1 });
  });

  it.each([
    ["the cancel button", () => fireEvent.click(button(S.cancel))],
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["the phone's back button", () => act(() => history.back())],
  ])("cancels with %s, saving nothing and leaving no history entry", async (_name, cancel) => {
    const { onCancel, onConfirm } = await open();
    expect(history.state).toEqual({ page: 1, imageEditor: expect.any(String) });
    cancel();
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(history.state).toEqual({ page: 1 });
    expect(encode).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps the focus on confirm while saving, and saves once", async () => {
    encode.mockReturnValue(new Promise(() => {}));
    await open();
    const confirm = button(S.confirm);
    confirm.focus();
    fireEvent.click(confirm);
    expect(confirm).toHaveAttribute("aria-disabled", "true");
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(encode).toHaveBeenCalledTimes(1);
    // Last in the dialog: Tab goes round to the first button instead of leaving.
    fireEvent.keyDown(confirm, { key: "Tab" });
    expect(button(S.cancel)).toHaveFocus();
  });

  it("drops the picture when it is cancelled while saving", async () => {
    let finish = (_: Blob) => {};
    encode.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { onCancel, onConfirm } = await open();
    fireEvent.click(button(S.confirm));
    fireEvent.click(button(S.cancel));
    await act(async () => finish(BLOB));
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("pans with the arrows, 16px a press", async () => {
    await open(["square"]);
    // The 400px frame shows 800 picture pixels: 16px on screen are 32.
    key("ArrowLeft");
    expectRect(await savedCrop(), { x: 232, y: 0, width: 800, height: 800 });
  });

  it("zooms with + and -, between 1 and 4", async () => {
    await open(["square"]);
    key("+");
    expect(Number((slider() as HTMLInputElement).value)).toBeCloseTo(1.25);
    key("-");
    key("-");
    expect(slider()).toHaveValue("1");
    for (let i = 0; i < 20; i++) key("+");
    expect(slider()).toHaveValue("4");
  });

  it("zooms with the slider around the frame's centre", async () => {
    await open(["square"]);
    fireEvent.change(slider(), { target: { value: "2" } });
    expectRect(await savedCrop(), { x: 400, y: 200, width: 400, height: 400 });
  });

  it("rotates with r, on an Arabic keyboard too, but leaves the browser's shortcuts alone", async () => {
    await open(["original"]);
    key("r");
    key("ق", { code: "KeyR" });
    key("r", { code: "KeyR", ctrlKey: true });
    await savedCrop();
    expect(encode.mock.calls[0][1].rotate).toBe(180);
  });

  it("rotates with the button and fits the turned picture", async () => {
    await open(["original"]);
    fireEvent.click(button(S.rotate));
    expectRect(await savedCrop(), { x: 0, y: 0, width: 800, height: 1200 });
    expect(encode.mock.calls[0][1].rotate).toBe(90);
  });

  it("goes back to how it opened with reset", async () => {
    await open();
    fireEvent.click(button(S.cropShapes.square));
    fireEvent.click(button(S.rotate));
    key("+");
    key("ArrowLeft");
    fireEvent.click(button(S.resetCrop));
    expect(button(S.cropShapes.free)).toHaveAttribute("aria-pressed", "true");
    expect(slider()).toHaveValue("1");
    expectRect(await savedCrop(), { x: 0, y: 0, width: 1200, height: 800 });
    expect(encode.mock.calls[0][1].rotate).toBe(0);
  });

  it("drags the picture, no further than its edge, and shows the grid meanwhile", async () => {
    await open(["square"]);
    expect(grid()).not.toBeInTheDocument();
    pointer("pointerDown", 200, 200);
    expect(grid()).toBeInTheDocument();
    pointer("pointerMove", 230, 200);
    pointer("pointerUp", 230, 200);
    expect(grid()).not.toBeInTheDocument();
    expectRect(await savedCrop(), { x: 140, y: 0, width: 800, height: 800 });
    drag([200, 200], [900, 200]);
    expect((await savedCrop()).x).toBeCloseTo(0);
  });

  it("zooms with the wheel, keeping the point under the cursor", async () => {
    await open(["original"]);
    // 100px right of the frame's left edge (at 24): picture pixel 300.
    const under = () => (124 - shownPicture().x) / (shownPicture().width / 1200);
    expect(under()).toBeCloseTo(300);
    const wheel = createEvent.wheel(stage(), { deltaY: -200, clientX: 124, clientY: 224 });
    fireEvent(stage(), wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(shownPicture().width).toBeGreaterThan(420);
    expect(under()).toBeCloseTo(300);
  });

  it("zooms around two fingers, and goes on panning with the one that stays", async () => {
    await open(["original"]);
    pointer("pointerDown", 174, 224, 1);
    pointer("pointerDown", 274, 224, 2);
    pointer("pointerMove", 124, 224, 1);
    pointer("pointerMove", 324, 224, 2);
    expectRect(shownPicture(), { x: -176, y: 224 - 800 / 3, width: 800, height: 1600 / 3 });
    pointer("pointerUp", 324, 224, 2);
    expect(grid()).toBeInTheDocument();
    pointer("pointerMove", 134, 224, 1);
    expect(shownPicture().x).toBeCloseTo(-166);
    pointer("pointerUp", 134, 224, 1);
    expect(grid()).not.toBeInTheDocument();
  });

  describe("the free frame", () => {
    it("cuts what its corner uncovers and leaves the picture where it was", async () => {
      await open();
      const before = shownPicture();
      drag([424, 357], [324, 307], corner("se"));
      expectRect(shownPicture(), before);
      expectRect(await savedCrop(), { x: 0, y: 0, width: 900, height: 650 });
    });

    it("can be cut to a zoom over 4, which zooming in keeps and zooming out lowers", async () => {
      await open();
      drag([424, 357], [24, 90], corner("se"));
      const { width } = shownPicture();
      expect(width).toBeCloseTo(400);
      expect(slider()).toHaveValue("4");
      key("+");
      expect(shownPicture().width).toBeCloseTo(width);
      key("-");
      expect(shownPicture().width).toBeCloseTo(width / 1.25);
    });

    it("moves a focused corner with the arrows, 16px a press, and not the picture", async () => {
      await open();
      const before = shownPicture();
      const handle = screen.getByRole("button", { name: S.cropCorners.se });
      handle.focus();
      expect(handle).toHaveFocus();
      fireEvent.keyDown(handle, { key: "ArrowLeft" });
      fireEvent.keyDown(handle, { key: "ArrowUp" });
      expectRect(shownPicture(), before);
      // 16px on screen are 48 picture pixels.
      expectRect(await savedCrop(), { x: 0, y: 0, width: 1152, height: 752 });
      // No further than the picture's edge.
      for (let i = 0; i < 3; i++) {
        fireEvent.keyDown(handle, { key: "ArrowRight" });
        fireEvent.keyDown(handle, { key: "ArrowDown" });
      }
      expectRect(shownPicture(), before);
      expectRect(await savedCrop(), { x: 0, y: 0, width: 1200, height: 800 });
    });

    it("has a button with its own name on each corner", async () => {
      await open();
      const names = Object.values(S.cropCorners);
      expect(new Set(names).size).toBe(4);
      for (const name of names) expect(button(name)).toBeInTheDocument();
    });

    it("stops at the picture's edge when a corner is dragged past it", async () => {
      await open();
      // A small frame in the middle, then the picture zoomed out and moved: its edges are inside the stage.
      drag([24, 91], [174, 174], corner("nw"));
      drag([424, 357], [274, 274], corner("se"));
      key("-");
      key("-");
      key("ArrowUp");
      const shown = shownPicture();
      expect(shown.x).toBeGreaterThan(24);
      expect(shown.y + shown.height).toBeLessThan(424);

      drag([274, 274], [999, 999], corner("se"));
      drag([174, 174], [-999, -999], corner("nw"));
      expectRect(shownPicture(), shown);
      expectRect(await savedCrop(), { x: 0, y: 0, width: 1200, height: 800 });
      expect(slider()).toHaveValue("1");
    });
  });

  it("keeps the crop when the window changes size", async () => {
    await open(["square"]);
    key("+");
    key("ArrowLeft");
    const before = await savedCrop();
    vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 848, 248));
    fireEvent(window, new Event("resize"));
    expectRect(await savedCrop(), before);
  });

  it("says so and stays open when the picture can't be saved", async () => {
    const { onConfirm, onCancel } = await open();
    encode.mockRejectedValueOnce(new Error("image too large"));
    fireEvent.click(button(S.confirm));
    expect(await screen.findByRole("alert")).toHaveTextContent(S.errorImageSave);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(button(S.confirm));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(BLOB));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so when the file is not a picture it can read, and can only be cancelled", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("bad")));
    const { onCancel } = await open();
    expect(await screen.findByRole("alert")).toHaveTextContent(S.errorImageUnreadable);
    expect(button(S.confirm)).toBeDisabled();
    fireEvent.click(button(S.cancel));
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
  });

  it("frees the bitmap when it closes", async () => {
    const { unmount } = await open();
    expect(closeBitmap).not.toHaveBeenCalled();
    unmount();
    expect(closeBitmap).toHaveBeenCalledTimes(1);
  });
});
