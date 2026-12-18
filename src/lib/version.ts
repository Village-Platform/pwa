// What this build is, as the server and the About box see it.
//
// APP_VERSION is the GitHub release this build was deployed from ("1.2.0", from the tag v1.2.0); any
// other build (dev server, tests, a local build) is the package.json version with "-dev". vite.config.js
// fills it in. It goes with every API call (X-App-Version) and with the push device (app_version).
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION;

import { isIosUa } from "./install";

export type AppPlatform = "ios" | "web";

/**
 * The server's name for this client (Device::APP_PLATFORMS): "ios" on an iPhone or iPad, "web" in any
 * other browser (an Android phone's Chrome, a computer). "android" is the native app only.
 */
export const platformFor = (ua: string, maxTouchPoints = 0): AppPlatform =>
  isIosUa(ua, maxTouchPoints) ? "ios" : "web";

// Sent with the push device (platform) and every API call (X-App-Platform for the request metrics,
// X-Platform for the feature-flag rules).
export const APP_PLATFORM: AppPlatform =
  typeof navigator === "undefined" ? "web" : platformFor(navigator.userAgent, navigator.maxTouchPoints);
