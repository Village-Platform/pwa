// How to install the app on an iPhone/iPad, by browser. iOS has no install prompt: the page is added
// with the browser's Share sheet → "Add to Home Screen". Safari always could; since iOS 16.4 Chrome,
// Edge and Firefox can too (each through its own menu). In-app browsers (Facebook, Instagram, TikTok…)
// can't add to the Home Screen, so those users are sent to Safari.

export type IosBrowser = "safari" | "chrome" | "edge" | "firefox" | "other" | "inapp" | "old";

export const isIosUa = (ua: string, maxTouchPoints = 0): boolean =>
  /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && maxTouchPoints > 1);

/** iOS major.minor from the UA ("OS 17_4 like Mac OS X", or Safari's "Version/17.4"), or null. */
export function iosVersion(ua: string): number | null {
  const m = ua.match(/OS (\d+)[_.](\d+)/) || ua.match(/Version\/(\d+)\.(\d+)/);
  return m ? Number(m[1]) + Number(m[2]) / 100 : null;
}

const IN_APP =
  /FBAN|FBAV|FBIOS|FB_IAB|Instagram|Line\/|Snapchat|musical_ly|BytedanceWebview|TikTok|Twitter|LinkedInApp|Pinterest|GSA\/|MicroMessenger/;

/** Which set of install steps an iOS browser gets. Call only for iOS user agents. */
export function iosBrowser(ua: string): IosBrowser {
  if (IN_APP.test(ua)) return "inapp";
  const kind: IosBrowser = /CriOS/.test(ua)
    ? "chrome"
    : /EdgiOS/.test(ua)
      ? "edge"
      : /FxiOS/.test(ua)
        ? "firefox"
        : /OPiOS|OPT\/|DuckDuckGo|YaBrowser|UCBrowser/.test(ua)
          ? "other"
          : /Safari\//.test(ua)
            ? "safari"
            : // A WebView without "Safari/" in its UA is an app's embedded browser.
              "inapp";
  // Before iOS 16.4 only Safari could add a page to the Home Screen.
  const v = iosVersion(ua);
  if (kind !== "safari" && v !== null && v < 16.04) return "old";
  return kind;
}
