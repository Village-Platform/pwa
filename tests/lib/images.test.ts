import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AVATAR_PX,
  LISTING_PHOTO_PX,
  SHAPE_RATIO,
  WORKING_PX,
  clampOffset,
  cropRect,
  encodeImage,
  fitSize,
  frameFor,
  imageFileName,
  loadImage,
  resizeFrame,
  rotatedSize,
  type CropShape,
  type CropView,
} from "@/lib/images";

/** A 2D context that records what was drawn. */
function fakeContext() {
  return {
    imageSmoothingQuality: "low",
    scale: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
  };
}

function stubCanvas(blobType: (requested: string) => string) {
  const ctx = fakeContext();
  const canvases: HTMLCanvasElement[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    canvases.push(this);
    return ctx as unknown as CanvasRenderingContext2D;
  } as never);
  const toBlob = vi
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation((cb: BlobCallback, type?: string) => cb(new Blob(["x"], { type: blobType(type ?? "") })));
  return { ctx, canvases, toBlob };
}

const bitmap = (width: number, height: number) => ({ width, height }) as unknown as ImageBitmap;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("image sizes", () => {
  it("scales the long side down to the limit and never up", () => {
    expect(fitSize(4000, 3000, LISTING_PHOTO_PX)).toEqual({ width: 1280, height: 960 });
    expect(fitSize(3000, 4000, AVATAR_PX)).toEqual({ width: 384, height: 512 });
    expect(fitSize(300, 200, AVATAR_PX)).toEqual({ width: 300, height: 200 });
  });

  it("swaps width and height on a quarter turn", () => {
    expect(rotatedSize({ width: 40, height: 30 }, 90)).toEqual({ width: 30, height: 40 });
    expect(rotatedSize({ width: 40, height: 30 }, 180)).toEqual({ width: 40, height: 30 });
    expect(rotatedSize({ width: 40, height: 30 }, 270)).toEqual({ width: 30, height: 40 });
  });
});

describe("encodeImage", () => {
  it("scales a 4000×3000 bitmap to 1280×960 as WebP", async () => {
    const { canvases, ctx } = stubCanvas((t) => t);
    const blob = await encodeImage(bitmap(4000, 3000), { maxPx: LISTING_PHOTO_PX });
    expect(blob.type).toBe("image/webp");
    expect(canvases[0].width).toBe(1280);
    expect(canvases[0].height).toBe(960);
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), -2000, -1500);
  });

  it("falls back to JPEG where the browser can't encode WebP", async () => {
    const { toBlob } = stubCanvas((t) => (t === "image/webp" ? "image/png" : t));
    const blob = await encodeImage(bitmap(100, 100), { maxPx: AVATAR_PX });
    expect(blob.type).toBe("image/jpeg");
    expect(toBlob.mock.calls.map((c) => c[1])).toEqual(["image/webp", "image/jpeg"]);
    expect(imageFileName(blob, "avatar")).toBe("avatar.jpg");
  });

  it("draws a rotated crop into a square of the limit", async () => {
    const { canvases, ctx } = stubCanvas((t) => t);
    await encodeImage(bitmap(4000, 3000), {
      maxPx: AVATAR_PX,
      rotate: 90,
      crop: { x: 0, y: 500, width: 3000, height: 3000 },
    });
    expect([canvases[0].width, canvases[0].height]).toEqual([512, 512]);
    expect(ctx.translate).toHaveBeenNthCalledWith(1, -0, -500);
    // Centre of the turned picture (3000 × 4000).
    expect(ctx.translate).toHaveBeenNthCalledWith(2, 1500, 2000);
    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 2);
  });
});

describe("encodeImage with maxBytes", () => {
  /** A canvas whose encoded size in bytes comes from `size`; records what each attempt asked for. */
  function stubSizes(size: (attempt: number) => number, type?: string) {
    const { canvases, toBlob } = stubCanvas((t) => t);
    const attempts: { width: number; type: string; quality: number }[] = [];
    toBlob.mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback, asked?: string, quality?: unknown) {
      attempts.push({ width: this.width, type: asked ?? "", quality: quality as number });
      cb(new Blob([new Uint8Array(size(attempts.length))], { type: type && asked === "image/webp" ? type : asked }));
    });
    return { canvases, attempts };
  }

  it("lowers the quality until the picture fits", async () => {
    const { attempts } = stubSizes((n) => (n <= 2 ? 200 : 50));
    const blob = await encodeImage(bitmap(4000, 3000), { maxPx: 1280, maxBytes: 100 });
    expect(blob.size).toBe(50);
    expect(attempts.map((a) => [a.width, a.quality])).toEqual([
      [1280, 0.85],
      [1280, 0.75],
      [1280, 0.65],
    ]);
  });

  it("takes a picture of exactly the limit", async () => {
    const { attempts } = stubSizes(() => 100);
    expect((await encodeImage(bitmap(400, 400), { maxPx: 1280, maxBytes: 100 })).size).toBe(100);
    expect(attempts).toHaveLength(1);
  });

  it("then shrinks the picture by 0.85 a step", async () => {
    const { attempts } = stubSizes((n) => (n <= 4 ? 200 : 50));
    await encodeImage(bitmap(4000, 3000), { maxPx: 1000, maxBytes: 100 });
    expect(attempts.slice(3).map((a) => [a.width, a.quality])).toEqual([
      [850, 0.65],
      [723, 0.65],
    ]);
  });

  it("shrinks from the picture's own size when that is under maxPx", async () => {
    const { attempts } = stubSizes((n) => (n <= 3 ? 200 : 50));
    await encodeImage(bitmap(600, 400), { maxPx: 1280, maxBytes: 100 });
    expect(attempts.at(-1)?.width).toBe(510);
  });

  it("throws when it can't fit at 320px or more", async () => {
    const { attempts } = stubSizes(() => 200);
    await expect(encodeImage(bitmap(4000, 3000), { maxPx: 1280, maxBytes: 100 })).rejects.toThrow("image too large");
    const last = attempts.at(-1)!.width;
    expect(last).toBeGreaterThanOrEqual(320);
    expect(last * 0.85).toBeLessThan(320);
  });

  it("stays with JPEG on the retries where the browser can't encode WebP", async () => {
    const { attempts } = stubSizes((n) => (n <= 2 ? 200 : 50), "image/png");
    const blob = await encodeImage(bitmap(400, 400), { maxPx: 1280, maxBytes: 100 });
    expect(blob.type).toBe("image/jpeg");
    expect(attempts.map((a) => [a.type, a.quality])).toEqual([
      ["image/webp", 0.85],
      ["image/jpeg", 0.85],
      ["image/jpeg", 0.75],
    ]);
  });
});

describe("loadImage", () => {
  it("is null for a file the browser can't decode", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new DOMException("bad", "InvalidStateError")));
    expect(await loadImage(new Blob(["not an image"]))).toBeNull();
  });

  it("decodes upright from the EXIF orientation", async () => {
    const decode = vi.fn().mockResolvedValue(bitmap(10, 20));
    vi.stubGlobal("createImageBitmap", decode);
    const file = new Blob(["x"], { type: "image/jpeg" });
    expect(await loadImage(file)).toEqual({ width: 10, height: 20 });
    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: "from-image" });
  });

  it("decodes a big picture again at the cap, keeping the ratio, and closes the first", async () => {
    const full = { width: 6048, height: 8064, close: vi.fn() };
    const small = { width: 3072, height: 4096, close: vi.fn() };
    const decode = vi.fn().mockResolvedValueOnce(full).mockResolvedValueOnce(small);
    vi.stubGlobal("createImageBitmap", decode);
    const file = new Blob(["x"]);
    expect(await loadImage(file, WORKING_PX)).toBe(small);
    expect(decode).toHaveBeenLastCalledWith(file, {
      imageOrientation: "from-image",
      resizeWidth: 3072,
      resizeQuality: "high",
    });
    expect(full.close).toHaveBeenCalled();
    expect(small.close).not.toHaveBeenCalled();
  });

  it("never upscales", async () => {
    const full = { width: 800, height: 600, close: vi.fn() };
    const decode = vi.fn().mockResolvedValue(full);
    vi.stubGlobal("createImageBitmap", decode);
    expect(await loadImage(new Blob(["x"]), WORKING_PX)).toBe(full);
    expect(decode).toHaveBeenCalledTimes(1);
    expect(full.close).not.toHaveBeenCalled();
  });

  it("is null, with the first bitmap closed, when the reduced decode fails", async () => {
    const full = { width: 8000, height: 6000, close: vi.fn() };
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValueOnce(full).mockRejectedValue(new Error("memory")));
    expect(await loadImage(new Blob(["x"]), WORKING_PX)).toBeNull();
    expect(full.close).toHaveBeenCalled();
  });
});

describe("crop geometry", () => {
  // 1000 × 500 picture under a 250px square frame: at zoom 1 it is shown 500 × 250.
  const view: CropView = {
    width: 1000,
    height: 500,
    frame: { width: 250, height: 250 },
    zoom: 1,
    offset: { x: 0, y: 0 },
  };

  it("keeps the centred square by default", () => {
    expect(cropRect(view)).toEqual({ x: 250, y: 0, width: 500, height: 500 });
  });

  it("stops the picture from leaving the frame", () => {
    expect(clampOffset({ ...view, offset: { x: 999, y: 40 } })).toEqual({ x: 125, y: 0 });
    // Dragged fully right: the left edge of the picture is under the frame.
    expect(cropRect({ ...view, offset: { x: 999, y: 0 } }).x).toBe(0);
  });

  it("crops a smaller square when zoomed in", () => {
    expect(cropRect({ ...view, zoom: 2 })).toEqual({ x: 375, y: 125, width: 250, height: 250 });
  });

  it("covers a frame that isn't square", () => {
    // Shown 800 × 400 to cover 800 × 200: the middle half of the height.
    expect(cropRect({ ...view, frame: { width: 800, height: 200 } })).toEqual({
      x: 0,
      y: 125,
      width: 1000,
      height: 250,
    });
  });

  it("crops off centre under a frame that isn't square", () => {
    // Shown 1600 × 800 at zoom 2; the frame's centre is 200px left and 100px below the picture's.
    const frame = { width: 800, height: 200 };
    expect(cropRect({ ...view, frame, zoom: 2, offset: { x: 200, y: -100 } })).toEqual({
      x: 125,
      y: 250,
      width: 500,
      height: 125,
    });
  });

  it("has the shapes' ratios", () => {
    expect(SHAPE_RATIO).toEqual({
      free: null,
      original: null,
      square: 1,
      portrait: 4 / 5,
      wide: 16 / 9,
      story: 9 / 16,
      circle: 1,
    });
  });

  const photos = {
    tall: { width: 3024, height: 4032 },
    wide: { width: 4032, height: 2268 },
  };
  const bounds = { width: 360, height: 600 };
  const shapes: CropShape[] = ["square", "portrait", "wide", "story", "circle"];

  describe.each(Object.entries(photos))("on a %s photo", (_, photo) => {
    it.each(shapes)("crops %s in its own ratio, inside the photo", (shape) => {
      const frame = frameFor(shape, photo, bounds);
      for (const zoom of [1, 4]) {
        for (const x of [-1e6, 0, 1e6]) {
          for (const y of [-1e6, 0, 1e6]) {
            const rect = cropRect({ ...photo, frame, zoom, offset: { x, y } });
            expect(Math.abs(rect.width - rect.height * SHAPE_RATIO[shape]!)).toBeLessThanOrEqual(1);
            expect(rect.x).toBeGreaterThanOrEqual(0);
            expect(rect.y).toBeGreaterThanOrEqual(0);
            expect(rect.x + rect.width).toBeLessThanOrEqual(photo.width);
            expect(rect.y + rect.height).toBeLessThanOrEqual(photo.height);
          }
        }
      }
    });
  });

  it("fits a story frame into landscape bounds by the height", () => {
    expect(frameFor("story", photos.wide, { width: 800, height: 320 })).toEqual({ width: 180, height: 320 });
  });

  it("fits a wide frame into portrait bounds by the width", () => {
    expect(frameFor("wide", photos.tall, { width: 320, height: 600 })).toEqual({ width: 320, height: 180 });
  });

  it.each(["original", "free"] as const)("starts %s in the photo's own ratio", (shape) => {
    expect(frameFor(shape, { width: 4000, height: 3000 }, { width: 400, height: 400 })).toEqual({
      width: 400,
      height: 300,
    });
  });
});

describe("resizeFrame", () => {
  const bounds = { x: 10, y: 20, width: 300, height: 400 };
  const frame = { x: 60, y: 70, width: 200, height: 200 };

  it.each([
    ["nw", { x: 90, y: 110, width: 170, height: 160 }],
    ["ne", { x: 60, y: 110, width: 230, height: 160 }],
    ["sw", { x: 90, y: 70, width: 170, height: 240 }],
    ["se", { x: 60, y: 70, width: 230, height: 240 }],
  ] as const)("moves the %s corner and keeps the opposite one", (corner, expected) => {
    expect(resizeFrame(frame, corner, { x: 30, y: 40 }, bounds)).toEqual(expected);
  });

  it("keeps each side at least 64px", () => {
    expect(resizeFrame(frame, "se", { x: -999, y: -999 }, bounds)).toEqual({ x: 60, y: 70, width: 64, height: 64 });
    expect(resizeFrame(frame, "nw", { x: 999, y: 999 }, bounds)).toEqual({ x: 196, y: 206, width: 64, height: 64 });
  });

  it("stops at the bounds", () => {
    expect(resizeFrame(frame, "se", { x: 999, y: 999 }, bounds)).toEqual({ x: 60, y: 70, width: 250, height: 350 });
    expect(resizeFrame(frame, "nw", { x: -999, y: -999 }, bounds)).toEqual({ x: 10, y: 20, width: 250, height: 250 });
  });

  it("stays inside bounds that are smaller than 64px", () => {
    const strip = { x: 0, y: 100, width: 360, height: 36 };
    expect(resizeFrame(strip, "se", { x: -100, y: -10 }, strip)).toEqual({ x: 0, y: 100, width: 260, height: 36 });
  });
});
