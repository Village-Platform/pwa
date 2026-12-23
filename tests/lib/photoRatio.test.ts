import { describe, expect, it } from "vitest";
import { POST_PHOTO_FALLBACK, postPhotoRatio } from "@/lib/photoRatio";

describe("postPhotoRatio", () => {
  it("keeps the photo's own ratio within 4:5 and 1.91:1", () => {
    expect(postPhotoRatio(1080, 1350)).toBe(0.8);
    expect(postPhotoRatio(1080, 1920)).toBe(0.8);
    expect(postPhotoRatio(1910, 1000)).toBe(1.91);
    expect(postPhotoRatio(3000, 1000)).toBe(1.91);
    expect(postPhotoRatio(1200, 1000)).toBe(1.2);
  });

  it.each([
    [undefined, 100],
    [100, undefined],
    [null, null],
    [0, 100],
    [100, 0],
    [100, -1],
  ])("falls back to 4:3 for %s x %s", (width, height) => {
    expect(postPhotoRatio(width, height)).toBe(4 / 3);
    expect(POST_PHOTO_FALLBACK).toBe(4 / 3);
  });
});
