// Picture handling before upload (Android Attachments.kt): decode upright, rotate, crop, scale down and
// re-encode on a canvas. Re-encoding also drops EXIF (GPS) metadata. No library: canvas does it all.

/** Long side of an uploaded profile picture (Android AvatarCropDialog: 512px). */
export const AVATAR_PX = 512;
/** Long side of a marketplace listing photo (used by feat/marketplace-sell). */
export const LISTING_PHOTO_PX = 1280;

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

/** The picture in `file`, turned upright from its EXIF orientation. Null when the browser can't read it. */
export async function loadImage(file: Blob): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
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

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));

/**
 * The picture as an upload-ready WebP, or JPEG where the browser can't encode WebP (older Safari
 * answers a WebP request with a PNG). Rejects when the canvas can't draw.
 */
export async function encodeImage(src: DrawableImage, options: EncodeOptions): Promise<Blob> {
  const canvas = document.createElement("canvas");
  if (!drawImage(canvas, src, options)) throw new Error("canvas unavailable");
  const webp = await toBlob(canvas, "image/webp");
  if (webp?.type === "image/webp") return webp;
  const jpeg = await toBlob(canvas, "image/jpeg");
  if (!jpeg) throw new Error("encode failed");
  return jpeg;
}

/** File name for an encoded picture, so the multipart part has a matching extension. */
export const imageFileName = (blob: Blob, base: string) => `${base}.${blob.type === "image/webp" ? "webp" : "jpg"}`;

/**
 * The crop dialog's geometry (Android AvatarCropDialog). The picture (already rotated, `width` ×
 * `height`) is shown to cover a square `frame` px wide at `zoom` (1–4), moved by `offset` px from centered.
 */
export interface CropView {
  width: number;
  height: number;
  frame: number;
  zoom: number;
  offset: { x: number; y: number };
}

/** Display scale of the picture: covers the frame at zoom 1. */
export const cropScale = ({ width, height, frame, zoom }: CropView) => Math.max(frame / width, frame / height) * zoom;

/** `offset` held so the picture always covers the frame. */
export function clampOffset(view: CropView) {
  const scale = cropScale(view);
  const maxX = Math.max(0, (view.width * scale - view.frame) / 2);
  const maxY = Math.max(0, (view.height * scale - view.frame) / 2);
  const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));
  return { x: clamp(view.offset.x, maxX), y: clamp(view.offset.y, maxY) };
}

/** The square of the picture inside the frame, in picture pixels. */
export function cropSquare(view: CropView): Rect {
  const scale = cropScale(view);
  const offset = clampOffset(view);
  const size = Math.min(view.frame / scale, view.width, view.height);
  const cx = view.width / 2 - offset.x / scale;
  const cy = view.height / 2 - offset.y / scale;
  const x = Math.min(Math.max(0, cx - size / 2), view.width - size);
  const y = Math.min(Math.max(0, cy - size / 2), view.height - size);
  return { x, y, width: size, height: size };
}
