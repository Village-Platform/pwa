import { describe, expect, it } from "vitest";
import { iosBrowser, iosVersion, isIosUa } from "@/lib/install";

const iphone = (os: string, tail: string) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;

const SAFARI = iphone("17_4", "Version/17.4 Mobile/15E148 Safari/604.1");
const CHROME = iphone("17_4", "CriOS/124.0.6367.88 Mobile/15E148 Safari/604.1");
const EDGE = iphone("17_4", "Version/17.0 EdgiOS/124.2478.50 Mobile/15E148 Safari/605.1.15");
const FIREFOX = iphone("17_4", "FxiOS/125.0 Mobile/15E148 Safari/605.1.15");
const FACEBOOK = iphone("17_4", "Mobile/15E148 [FBAN/FBIOS;FBAV/460.0.0.36.106;FBBV/600000000]");
const INSTAGRAM = iphone("17_4", "Mobile/15E148 Instagram 330.0.3.17.94 (iPhone15,2; iOS 17_4; ar_EG)");
const WEBVIEW = iphone("17_4", "Mobile/15E148");
const OLD_CHROME = iphone("15_7", "CriOS/110.0 Mobile/15E148 Safari/604.1");
const IPAD_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";

describe("iosBrowser", () => {
  it.each([
    ["Safari", SAFARI, "safari"],
    ["Chrome", CHROME, "chrome"],
    ["Edge", EDGE, "edge"],
    ["Firefox", FIREFOX, "firefox"],
    ["Facebook's in-app browser", FACEBOOK, "inapp"],
    ["Instagram's in-app browser", INSTAGRAM, "inapp"],
    ["a WebView without Safari/", WEBVIEW, "inapp"],
    ["Chrome before iOS 16.4", OLD_CHROME, "old"],
    ["iPad Safari in desktop mode", IPAD_DESKTOP, "safari"],
  ])("%s → %s", (_, ua, expected) => {
    expect(iosBrowser(ua)).toBe(expected);
  });

  it("lets Safari install on any iOS version", () => {
    expect(iosBrowser(iphone("15_7", "Version/15.6 Mobile/15E148 Safari/604.1"))).toBe("safari");
  });
});

describe("iosVersion", () => {
  it("reads the OS version from the UA", () => {
    expect(iosVersion(iphone("16_4", "x"))).toBe(16.04);
    expect(iosVersion(iphone("16_10", "x"))).toBeGreaterThan(16.04);
  });
});

describe("isIosUa", () => {
  it("counts iPads that ask for the desktop site only when they have touch", () => {
    expect(isIosUa(IPAD_DESKTOP, 5)).toBe(true);
    expect(isIosUa(IPAD_DESKTOP, 0)).toBe(false);
    expect(isIosUa(SAFARI)).toBe(true);
  });
});
