import { describe, expect, it } from "vitest";
import { bannerDescription, bannerPath, bannerTarget, mayAutoplayVideo } from "@/lib/bannerTarget";

// Ported from Android BannerTargetTest.kt and BannerMediaTest.kt.
describe("bannerTarget", () => {
  it("opens web links in the browser", () => {
    expect(bannerTarget("https://aghour.example/x")).toEqual({ kind: "web", url: "https://aghour.example/x" });
    expect(bannerTarget(" http://a.b ")).toEqual({ kind: "web", url: "http://a.b" });
  });

  it("reads app screens by kind and id", () => {
    expect(bannerTarget("firm:12")).toEqual({ kind: "firm", id: 12 });
    expect(bannerTarget("article:5")).toEqual({ kind: "article", id: 5 });
    expect(bannerTarget("listing:7")).toEqual({ kind: "listing", id: 7 });
    expect(bannerTarget("category:3")).toEqual({ kind: "category", id: 3 });
  });

  it("leaves anything else untappable", () => {
    for (const d of [
      null,
      undefined,
      "",
      "  ",
      "firm:",
      "firm:abc",
      "market",
      "/firms",
      "javascript:alert(1)",
      "shop:1",
    ]) {
      expect(bannerTarget(d), String(d)).toBeNull();
    }
  });
});

describe("bannerPath", () => {
  it("maps screens to the web app's routes", () => {
    expect(bannerPath({ kind: "firm", id: 12 })).toBe("/firms/12");
    expect(bannerPath({ kind: "article", id: 5 })).toBe("/news/5");
    expect(bannerPath({ kind: "category", id: 3 })).toBe("/explore?category=3");
  });

  it("opens a listing in the market, and has no path for a web link", () => {
    expect(bannerPath({ kind: "listing", id: 7 })).toBe("/market/7");
    expect(bannerPath({ kind: "web", url: "https://a.b" })).toBeNull();
  });
});

describe("bannerDescription", () => {
  it("treats a blank description as none", () => {
    expect(bannerDescription("  خصم ٢٠٪ ")).toBe("خصم ٢٠٪");
    expect(bannerDescription("   ")).toBeNull();
    expect(bannerDescription(null)).toBeNull();
  });
});

describe("mayAutoplayVideo", () => {
  it("plays by itself only on Wi-Fi without Data Saver", () => {
    expect(mayAutoplayVideo("/v", { type: "wifi", saveData: false }, false)).toBe(true);
    expect(mayAutoplayVideo("/v", { type: "ethernet" }, false)).toBe(true);
    expect(mayAutoplayVideo("/v", { type: "cellular" }, false)).toBe(false);
    expect(mayAutoplayVideo("/v", { type: "wifi", saveData: true }, false)).toBe(false);
  });

  it("treats an unknown network (iOS) as mobile data", () => {
    expect(mayAutoplayVideo("/v", undefined, false)).toBe(false);
    expect(mayAutoplayVideo("/v", null, false)).toBe(false);
    expect(mayAutoplayVideo("/v", {}, false)).toBe(false);
  });

  it("never plays without a video or with reduced motion", () => {
    expect(mayAutoplayVideo(null, { type: "wifi" }, false)).toBe(false);
    expect(mayAutoplayVideo("  ", { type: "wifi" }, false)).toBe(false);
    expect(mayAutoplayVideo("/v", { type: "wifi" }, true)).toBe(false);
  });
});
