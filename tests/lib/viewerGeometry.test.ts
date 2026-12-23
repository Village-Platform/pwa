import { describe, expect, it } from "vitest";
import {
  VIEWER_DOUBLE_TAP_ZOOM,
  VIEWER_MAX_ZOOM,
  atHorizontalEdge,
  clampPan,
  dismissAlpha,
  doubleTap,
  fittedSize,
  lockAxis,
  pageDrag,
  shouldDismiss,
  zoomAround,
  type Point,
} from "@/lib/viewerGeometry";

// A phone screen with a 4:3 photo: shown 400 × 300, with bars above and below.
const container = { width: 400, height: 800 };
const fitted = { width: 400, height: 300 };
const centred = { x: 0, y: 0 };

/** Where the photo point shown at `at` (container coordinates) is, in unzoomed pixels from its centre. */
const photoPoint = (at: Point, zoom: number, pan: Point) => ({
  x: (at.x - container.width / 2 - pan.x) / zoom,
  y: (at.y - container.height / 2 - pan.y) / zoom,
});

describe("fittedSize", () => {
  it("fits a wide photo to the width and a tall one to the height", () => {
    expect(fittedSize(container, { width: 4000, height: 3000 })).toEqual(fitted);
    expect(fittedSize(container, { width: 1000, height: 4000 })).toEqual({ width: 200, height: 800 });
  });

  it("scales a small photo up", () => {
    expect(fittedSize(container, { width: 40, height: 30 })).toEqual(fitted);
  });

  it("is empty before the sizes are known", () => {
    expect(fittedSize(container, { width: 0, height: 0 })).toEqual({ width: 0, height: 0 });
  });
});

describe("clampPan", () => {
  it("stops at the photo's edges at 2x", () => {
    // Shown 800 × 600: 200px to spare sideways, shorter than the screen.
    expect(clampPan({ x: 999, y: 50 }, 2, container, fitted)).toEqual({ x: 200, y: 0 });
    expect(clampPan({ x: -999, y: -50 }, 2, container, fitted)).toEqual({ x: -200, y: 0 });
    expect(clampPan({ x: 120, y: 0 }, 2, container, fitted)).toEqual({ x: 120, y: 0 });
    // At 4x it is 1600 × 1200.
    expect(clampPan({ x: 0, y: -999 }, 4, container, fitted)).toEqual({ x: 0, y: -200 });
  });

  it("is centred at 1x", () => {
    expect(clampPan({ x: -30, y: 70 }, 1, container, fitted)).toEqual(centred);
  });
});

describe("zoomAround", () => {
  it("uses the viewer's zoom limits", () => {
    expect([VIEWER_MAX_ZOOM, VIEWER_DOUBLE_TAP_ZOOM]).toEqual([4, 2.5]);
  });

  it("stays between 1x and 4x", () => {
    expect(zoomAround(3, centred, 10, { x: 200, y: 400 }, container, fitted).zoom).toBe(4);
    expect(zoomAround(2, { x: 150, y: 0 }, 0.1, { x: 10, y: 10 }, container, fitted)).toEqual({
      zoom: 1,
      pan: centred,
    });
  });

  it("keeps the point under the fingers in place", () => {
    const focal = { x: 300, y: 450 };
    const before = { zoom: 3, pan: { x: 40, y: -20 } };
    const after = zoomAround(before.zoom, before.pan, 1.2, focal, container, fitted);
    expect(after.zoom).toBeCloseTo(3.6);
    const was = photoPoint(focal, before.zoom, before.pan);
    const is = photoPoint(focal, after.zoom, after.pan);
    expect(Math.abs(is.x - was.x) * after.zoom).toBeLessThan(0.5);
    expect(Math.abs(is.y - was.y) * after.zoom).toBeLessThan(0.5);
  });

  it("keeps the point in place when the limit cuts the factor short", () => {
    const focal = { x: 250, y: 420 };
    const after = zoomAround(3, centred, 10, focal, container, fitted);
    const is = photoPoint(focal, after.zoom, after.pan);
    expect(is.x * after.zoom).toBeCloseTo(photoPoint(focal, 3, centred).x * 4);
  });
});

describe("doubleTap", () => {
  it("zooms to 2.5x at the tap, then back to 1x", () => {
    const tap = { x: 260, y: 400 };
    const zoomed = doubleTap(1, centred, tap, container, fitted);
    expect(zoomed).toEqual({ zoom: 2.5, pan: { x: -90, y: 0 } });
    expect(doubleTap(zoomed.zoom, zoomed.pan, tap, container, fitted)).toEqual({ zoom: 1, pan: centred });
  });

  it("zooms in after a pinch that came back to almost 1x", () => {
    const zoomed = doubleTap(1.0000001, centred, { x: 260, y: 400 }, container, fitted);
    expect(zoomed.zoom).toBeCloseTo(2.5);
    expect(zoomed.pan.x).toBeCloseTo(-90);
  });

  it("goes back to 1x from any other zoom", () => {
    expect(doubleTap(1.3, { x: 20, y: 0 }, centred, container, fitted)).toEqual({ zoom: 1, pan: centred });
  });
});

describe("atHorizontalEdge", () => {
  it("is always true at 1x", () => {
    expect(atHorizontalEdge(centred, 10, 1, container, fitted)).toBe(true);
    expect(atHorizontalEdge(centred, -10, 1, container, fitted)).toBe(true);
  });

  it("is true whatever the drag when there is no room to pan, give or take rounding", () => {
    expect(atHorizontalEdge(centred, 0, 1, container, fitted)).toBe(true);
    expect(atHorizontalEdge(centred, 0, 1.0000001, container, fitted)).toBe(true);
  });

  it("is false in the middle of a zoomed photo", () => {
    expect(atHorizontalEdge(centred, 10, 3, container, fitted)).toBe(false);
    expect(atHorizontalEdge(centred, -10, 3, container, fitted)).toBe(false);
  });

  it("is true only for a drag past the edge it is at", () => {
    // Shown 1200 wide at 3x: pan runs from -400 to 400.
    expect(atHorizontalEdge({ x: 400, y: 0 }, 10, 3, container, fitted)).toBe(true);
    expect(atHorizontalEdge({ x: 400, y: 0 }, -10, 3, container, fitted)).toBe(false);
    expect(atHorizontalEdge({ x: -400, y: 0 }, -10, 3, container, fitted)).toBe(true);
    expect(atHorizontalEdge({ x: -400, y: 0 }, 10, 3, container, fitted)).toBe(false);
  });
});

describe("dismissAlpha", () => {
  it("fades from 1 to 0.2 over half the height, either way", () => {
    expect(dismissAlpha(0, 800)).toBe(1);
    expect(dismissAlpha(200, 800)).toBeCloseTo(0.6);
    expect(dismissAlpha(400, 800)).toBeCloseTo(0.2);
    expect(dismissAlpha(-400, 800)).toBeCloseTo(0.2);
    expect(dismissAlpha(900, 800)).toBeCloseTo(0.2);
  });

  it("is opaque before the height is known", () => {
    expect(dismissAlpha(0, 0)).toBe(1);
  });
});

describe("shouldDismiss", () => {
  // 18% of 800 is 144px.
  it("springs back after a short slow drag", () => {
    expect(shouldDismiss(100, 0.2, 800)).toBe(false);
    expect(shouldDismiss(-144, -0.9, 800)).toBe(false);
  });

  it("closes after a long drag up or down", () => {
    expect(shouldDismiss(200, 0, 800)).toBe(true);
    expect(shouldDismiss(-200, 0, 800)).toBe(true);
  });

  it("closes on a short fling in the drag's direction", () => {
    expect(shouldDismiss(40, 1.5, 800)).toBe(true);
    expect(shouldDismiss(-40, -1.5, 800)).toBe(true);
  });

  it("ignores a fling against the drag", () => {
    expect(shouldDismiss(40, -1.5, 800)).toBe(false);
    expect(shouldDismiss(-40, 1.5, 800)).toBe(false);
  });
});

describe("lockAxis", () => {
  it("waits for 8px of travel", () => {
    expect(lockAxis(0, 0)).toBeNull();
    expect(lockAxis(3, 4)).toBeNull();
    expect(lockAxis(8, 0)).toBe("x");
  });

  it("takes the larger axis", () => {
    expect(lockAxis(12, 3)).toBe("x");
    expect(lockAxis(-12, 3)).toBe("x");
    expect(lockAxis(3, -12)).toBe("y");
  });
});

describe("pageDrag", () => {
  it("follows the finger only to the side the drag started toward", () => {
    expect(pageDrag(80, 1)).toBe(80);
    expect(pageDrag(-80, 1)).toBe(0);
    expect(pageDrag(-80, -1)).toBe(-80);
    expect(pageDrag(80, -1)).toBe(0);
    expect(pageDrag(0, -1)).toBe(0);
  });
});
