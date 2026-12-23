// Picture handling before upload (Android Attachments.kt): decode upright, rotate, crop, scale down and
// re-encode on a canvas. Re-encoding also drops EXIF (GPS) metadata. No library: canvas does it all.

import type { Point, Size } from "./viewerGeometry";

/** Long side of an uploaded profile picture (Android AvatarCropDialog: 512px). */
export const AVATAR_PX = 512;
/** Long side of a marketplace listing photo (used by feat/marketplace-sell). */
export const LISTING_PHOTO_PX = 1280;
/** Long side of the editor's working bitmap: keeps a 48 MP photo under Safari's canvas limit (~16.7 MP). */
export const WORKING_PX = 4096;

/** Anything a canvas can draw that knows its own size (an ImageBitmap in the app). */
export type DrawableImage = CanvasImageSource & { width: number; height: number };

/** A rectangle in the rotated picture's pixels. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EncodeOptions {
  /** The long side of the result is at most this. */
  maxPx: number;
  /** Clockwise quarter turns, in degrees: 0, 90, 180 or 270. */
  rotate?: number;
  /** The part to keep, in the rotated picture's pixels. Default: all of it. */
  crop?: Rect;
}

/**
 * The picture in `file`, turned upright from its EXIF orientation. With `maxPx`, a picture with a longer
 * side is reduced to it (never up). Null when the browser can't read it.
 */
export async function loadImage(file: Blob, maxPx?: number): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== "function") return null;
  const upright: ImageBitmapOptions = { imageOrientation: "from-image" };
  try {
    const full = await createImageBitmap(file, upright);
    if (!maxPx || Math.max(full.width, full.height) <= maxPx) return full;
    // Which side is the long one is only known after a first decode. With only the width given, the
    // browser keeps the ratio itself.
    const { width } = fitSize(full.width, full.height, maxPx);
    full.close();
    return await createImageBitmap(file, { ...upright, resizeWidth: width, resizeQuality: "high" });
  } catch {
    return null;
  }
}

/** Width and height after `rotate` degrees. */
export function rotatedSize(src: { width: number; height: number }, rotate = 0) {
  const quarter = ((rotate % 360) + 360) % 180 === 90;
  return quarter ? { width: src.height, height: src.width } : { width: src.width, height: src.height };
}

/** `width` × `height` scaled down (never up) so the long side is at most `maxPx`. */
export function fitSize(width: number, height: number, maxPx: number) {
  const scale = Math.min(1, maxPx / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Draws `src` rotated, cropped and scaled onto `canvas` (resizing it). The crop and the size are in the
 * rotated picture's pixels.
 */
export function drawImage(canvas: HTMLCanvasElement, src: DrawableImage, { maxPx, rotate = 0, crop }: EncodeOptions) {
  const turned = rotatedSize(src, rotate);
  const area = crop ?? { x: 0, y: 0, ...turned };
  const out = fitSize(area.width, area.height, maxPx);
  canvas.width = out.width;
  canvas.height = out.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.imageSmoothingQuality = "high";
  ctx.scale(out.width / area.width, out.height / area.height);
  ctx.translate(-area.x, -area.y);
  ctx.translate(turned.width / 2, turned.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return true;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** The qualities tried, best first, before the picture is made smaller. */
const QUALITIES = [0.85, 0.75, 0.65];
const SHRINK = 0.85;
/** A picture is not shrunk below this long side to meet a byte limit. */
const MIN_SHRUNK_PX = 320;

/**
 * The picture as an upload-ready WebP, or JPEG where the browser can't encode WebP (older Safari
 * answers a WebP request with a PNG). With `maxBytes`, lowers the quality and then the size until the
 * result fits. Rejects when the canvas can't draw, or nothing of 320px or more fits.
 */
export async function encodeImage(
  src: DrawableImage,
  { maxBytes = Infinity, ...options }: EncodeOptions & { maxBytes?: number },
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const area = options.crop ?? rotatedSize(src, options.rotate);
  // Start from the result's real long side, so that every shrink step makes it smaller.
  let maxPx = Math.min(options.maxPx, Math.max(area.width, area.height));
  let qualities = QUALITIES;
  let webpWorks = true;
  for (;;) {
    if (!drawImage(canvas, src, { ...options, maxPx })) throw new Error("canvas unavailable");
    for (const quality of qualities) {
      let blob = webpWorks ? await toBlob(canvas, "image/webp", quality) : null;
      if (blob?.type !== "image/webp") {
        webpWorks = false;
        blob = await toBlob(canvas, "image/jpeg", quality);
      }
      if (!blob) throw new Error("encode failed");
      if (blob.size <= maxBytes) return blob;
    }
    maxPx *= SHRINK;
    if (maxPx < MIN_SHRUNK_PX) throw new Error("image too large");
    qualities = QUALITIES.slice(-1);
  }
}

/** File name for an encoded picture, so the multipart part has a matching extension. */
export const imageFileName = (blob: Blob, base: string) => `${base}.${blob.type === "image/webp" ? "webp" : "jpg"}`;

export type CropShape = "free" | "original" | "square" | "portrait" | "wide" | "story" | "circle";

/** Width over height of each crop shape; null where the shape has none of its own. */
export const SHAPE_RATIO: Record<CropShape, number | null> = {
  free: null,
  original: null,
  square: 1,
  portrait: 4 / 5,
  wide: 16 / 9,
  story: 9 / 16,
  circle: 1,
};

/**
 * The crop editor's geometry. The picture (already rotated, `width` × `height`) is shown to cover `frame`
 * (screen px) at `zoom` (1–4), moved by `offset` px from centred.
 */
export interface CropView {
  width: number;
  height: number;
  frame: Size;
  zoom: number;
  offset: Point;
}

/** The largest frame of `shape` inside `bounds`. "free" and "original" take the photo's own ratio. */
export function frameFor(shape: CropShape, photo: Size, bounds: Size): Size {
  const ratio = SHAPE_RATIO[shape] ?? photo.width / photo.height;
  return bounds.width / bounds.height > ratio
    ? { width: bounds.height * ratio, height: bounds.height }
    : { width: bounds.width, height: bounds.width / ratio };
}

/** Display scale of the picture: covers the frame at zoom 1. */
export const cropScale = ({ width, height, frame, zoom }: CropView) =>
  Math.max(frame.width / width, frame.height / height) * zoom;

/** `offset` held so the picture always covers the frame. */
export function clampOffset(view: CropView): Point {
  const scale = cropScale(view);
  const maxX = Math.max(0, (view.width * scale - view.frame.width) / 2);
  const maxY = Math.max(0, (view.height * scale - view.frame.height) / 2);
  const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));
  return { x: clamp(view.offset.x, maxX), y: clamp(view.offset.y, maxY) };
}

/** The part of the picture inside the frame, in picture pixels. */
export function cropRect(view: CropView): Rect {
  const scale = cropScale(view);
  const offset = clampOffset(view);
  const width = Math.min(view.frame.width / scale, view.width);
  const height = Math.min(view.frame.height / scale, view.height);
  const cx = view.width / 2 - offset.x / scale;
  const cy = view.height / 2 - offset.y / scale;
  const x = Math.min(Math.max(0, cx - width / 2), view.width - width);
  const y = Math.min(Math.max(0, cy - height / 2), view.height - height);
  return { x, y, width, height };
}

/** A free-form frame's sides are at least this long. */
const MIN_FRAME_PX = 64;

/** One axis of `resizeFrame`: the edge at `start` (or the far one) moves by `delta`, within `lo`..`hi`. */
function resizeSide(start: number, length: number, delta: number, far: boolean, lo: number, hi: number) {
  const fixed = far ? start : start + length;
  const room = far ? hi - fixed : fixed - lo;
  // The bounds win over the minimum: a very wide photo can be shown less than 64px high.
  const next = Math.min(Math.max(length + (far ? delta : -delta), MIN_FRAME_PX), room);
  return { start: far ? fixed : fixed - next, length: next };
}

/**
 * `frame` with `corner` moved by `drag` (px from where `frame` had it); the opposite corner stays put.
 * `frame` must start inside `bounds`; the result then stays inside them.
 */
export function resizeFrame(frame: Rect, corner: "nw" | "ne" | "sw" | "se", drag: Point, bounds: Rect): Rect {
  const east = corner === "ne" || corner === "se";
  const south = corner === "sw" || corner === "se";
  const h = resizeSide(frame.x, frame.width, drag.x, east, bounds.x, bounds.x + bounds.width);
  const v = resizeSide(frame.y, frame.height, drag.y, south, bounds.y, bounds.y + bounds.height);
  return { x: h.start, y: v.start, width: h.length, height: v.length };
}
