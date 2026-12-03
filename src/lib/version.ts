// What this build is, as the server and the About box see it.
//
// APP_VERSION is the GitHub release this build was deployed from ("1.2.0", from the tag v1.2.0); any
// other build (dev server, tests, a local build) is the package.json version with "-dev". vite.config.js
// fills it in. It goes with every API call (X-App-Version) and with the push device (app_version).
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION;

// The server's name for this client. The PWA is the iPhone app (Android has the native app), so it is
// "ios" for device registration and request metrics (Device::APP_PLATFORMS, Observability::Requests).
export const APP_PLATFORM = "ios";
