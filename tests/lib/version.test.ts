import { describe, expect, it } from "vitest";
import { platformFor } from "../../src/lib/version";

// The app type the server gets (Device::APP_PLATFORMS): "ios" on an iPhone or iPad, "web" elsewhere.
describe("platformFor", () => {
  it("is ios on an iPhone, whatever the browser", () => {
    const safari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
    const chrome =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0 Mobile/15E148 Safari/604.1";
    expect(platformFor(safari)).toBe("ios");
    expect(platformFor(chrome)).toBe("ios");
  });

  it("is ios on an iPad that asks for the desktop site", () => {
    const ipad =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
    expect(platformFor(ipad, 5)).toBe("ios");
    // The same UA without touch is a Mac.
    expect(platformFor(ipad, 0)).toBe("web");
  });

  it("is web on an Android phone's browser and on a computer", () => {
    const android =
      "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
    const windows =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
    expect(platformFor(android, 5)).toBe("web");
    expect(platformFor(windows)).toBe("web");
  });
});
