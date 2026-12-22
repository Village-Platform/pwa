export const POST_PHOTO_TALLEST = 4 / 5;
export const POST_PHOTO_WIDEST = 1.91;
export const POST_PHOTO_FALLBACK = 4 / 3;

/** width/height clamped to 0.8..1.91; the fallback when either is missing or <= 0. */
export function postPhotoRatio(width?: number | null, height?: number | null): number {
  if (!width || !height || width < 0 || height < 0) return POST_PHOTO_FALLBACK;
  return Math.min(POST_PHOTO_WIDEST, Math.max(POST_PHOTO_TALLEST, width / height));
}
