/**
 * Maths for the full-screen photo viewer. The same rules as Android's ViewerGeometry.kt.
 *
 * `pan` is the photo's offset in CSS pixels from the centred position. `zoom` multiplies the fitted size.
 * `focal` and `tap` are measured from the container's top left corner. Nothing is mirrored for RTL.
 */
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export const VIEWER_MAX_ZOOM = 4;
export const VIEWER_DOUBLE_TAP_ZOOM = 2.5;

const DISMISS_DISTANCE = 0.18; // of the height
const DISMISS_VELOCITY = 0.9; // px/ms
const MIN_DISMISS_ALPHA = 0.2;
const AXIS_LOCK_PX = 8;
/** Rounding slack when deciding that a pan has reached an edge. */
const EDGE_SLACK_PX = 0.5;
/** A pinch back to 1x can end a hair above it. */
const ZOOMED_FROM = 1.01;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** How far the photo can move from the centre along one axis. */
const panLimit = (shown: number, available: number) => Math.max(0, (shown - available) / 2);

/** Size of a photo fitted inside the container (object-fit: contain). */
export function fittedSize(container: Size, photo: Size): Size {
  if (photo.width <= 0 || photo.height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(container.width / photo.width, container.height / photo.height);
  return { width: photo.width * scale, height: photo.height * scale };
}

/** Keeps the scaled photo covering the container, or centred on an axis where it is smaller. */
export function clampPan(pan: Point, zoom: number, container: Size, fitted: Size): Point {
  const x = panLimit(fitted.width * zoom, container.width);
  const y = panLimit(fitted.height * zoom, container.height);
  // `+ 0` turns -0 into 0.
  return { x: clamp(pan.x, -x, x) + 0, y: clamp(pan.y, -y, y) + 0 };
}

/** New zoom (1 to 4) and pan so the point under `focal` stays under it, as far as the edges allow. */
export function zoomAround(
  zoom: number,
  pan: Point,
  factor: number,
  focal: Point,
  container: Size,
  fitted: Size,
): { zoom: number; pan: Point } {
  const next = clamp(zoom * factor, 1, VIEWER_MAX_ZOOM);
  const ratio = next / zoom;
  const fromCentre = { x: focal.x - container.width / 2, y: focal.y - container.height / 2 };
  const moved = {
    x: fromCentre.x - (fromCentre.x - pan.x) * ratio,
    y: fromCentre.y - (fromCentre.y - pan.y) * ratio,
  };
  return { zoom: next, pan: clampPan(moved, next, container, fitted) };
}

export const isZoomed = (zoom: number) => zoom > ZOOMED_FROM;

/** From 1x to 2.5x at the tap point; from anything else back to 1x, centred. */
export function doubleTap(
  zoom: number,
  pan: Point,
  tap: Point,
  container: Size,
  fitted: Size,
): { zoom: number; pan: Point } {
  if (isZoomed(zoom)) return { zoom: 1, pan: { x: 0, y: 0 } };
  return zoomAround(zoom, pan, VIEWER_DOUBLE_TAP_ZOOM / zoom, tap, container, fitted);
}

/** True when a horizontal drag of `dx` can't pan further, so paging should take it. */
export function atHorizontalEdge(pan: Point, dx: number, zoom: number, container: Size, fitted: Size): boolean {
  const limit = panLimit(fitted.width * zoom, container.width);
  if (limit <= EDGE_SLACK_PX) return true;
  if (dx > 0) return pan.x >= limit - EDGE_SLACK_PX;
  if (dx < 0) return pan.x <= EDGE_SLACK_PX - limit;
  return false;
}

/** 1 at rest, 0.2 at half the height or more. */
export function dismissAlpha(dragY: number, height: number): number {
  if (height <= 0) return 1;
  const progress = Math.min(1, Math.abs(dragY) / (height / 2));
  return 1 - (1 - MIN_DISMISS_ALPHA) * progress;
}

/** |dragY| > 18% of height, or |velocityY| > 0.9 px/ms in the drag's direction. */
export function shouldDismiss(dragY: number, velocityY: number, height: number): boolean {
  const flung = Math.abs(velocityY) > DISMISS_VELOCITY && Math.sign(velocityY) === Math.sign(dragY);
  return flung || Math.abs(dragY) > DISMISS_DISTANCE * height;
}

/** Which gesture a first move starts: needs 8 px of travel; the larger axis wins. */
export function lockAxis(dx: number, dy: number): "x" | "y" | null {
  if (Math.hypot(dx, dy) < AXIS_LOCK_PX) return null;
  return Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
}

/**
 * A sideways drag that pages keeps to the side it started toward (`side`: 1 right, -1 left): pulled back
 * past where it began, it stops there instead of turning to the other side.
 */
export function pageDrag(dx: number, side: number): number {
  return dx * side > 0 ? dx : 0;
}
