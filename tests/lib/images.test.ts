import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AVATAR_PX,
  LISTING_PHOTO_PX,
  clampOffset,
  cropSquare,
  encodeImage,
  fitSize,
  imageFileName,
  loadImage,
  rotatedSize,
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
});

describe("crop geometry", () => {
  // 1000 × 500 picture under a 250px frame: at zoom 1 it is shown 500 × 250.
  const view = { width: 1000, height: 500, frame: 250, zoom: 1, offset: { x: 0, y: 0 } };

  it("keeps the centred square by default", () => {
    expect(cropSquare(view)).toEqual({ x: 250, y: 0, width: 500, height: 500 });
  });

  it("stops the picture from leaving the frame", () => {
    expect(clampOffset({ ...view, offset: { x: 999, y: 40 } })).toEqual({ x: 125, y: 0 });
    // Dragged fully right: the left edge of the picture is under the frame.
    expect(cropSquare({ ...view, offset: { x: 999, y: 0 } }).x).toBe(0);
  });

  it("crops a smaller square when zoomed in", () => {
    expect(cropSquare({ ...view, zoom: 2 })).toEqual({ x: 375, y: 125, width: 250, height: 250 });
  });
});
