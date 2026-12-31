import type { Analytics } from "firebase/analytics";
import { API_BASE } from "../api/client";
import { firebaseApp, firebaseConfig } from "./firebase";

// Usage analytics and error reporting through Firebase Analytics (Google Analytics 4), the web side of
// what the Android app sends to Firebase Analytics and Crashlytics. Crashlytics has no web SDK, so errors
// are sent as GA4 "exception" events.
//
// Every function is safe to call at any time: before Firebase starts, without a config, or where the
// browser does not support Analytics, they do nothing (and log in development).

/** Event names. Keep them in snake_case (GA4 rule) and stable: dashboards are built on them. */
export type AnalyticsEvent =
  | "screen_view"
  | "login"
  | "sign_up"
  | "search"
  | "share"
  | "contact_firm"
  | "notification_open"
  | "firm_submit"
  | "article_submit"
  | "push_enable"
  | "update_offered"
  | "support_opened"
  | "support_action"
  | "contact_us"
  | "support_prompt"
  | "market_opened"
  | "listing_viewed"
  | "listing_contact"
  | "listing_created"
  | "listing_sold"
  /** Food ordering opened; `entry`: home_card | home_order | home_cart | explore | search | firm | qr (a printed code). */
  | "food_opened"
  /** The food funnel, as Android sends it. `view_menu`: a restaurant's menu loaded, once per visit. */
  | "view_menu"
  | "add_to_cart"
  | "begin_checkout"
  | "purchase"
  /** An attempt that did not end in an order; `reason`: not_sent | unclear | rejected, `code`: the server's. */
  | "food_order_failed"
  /** An order's rating card appeared, its rating was sent, or «مش دلوقتي» folded it (aghour#441). */
  | "rating_shown"
  | "rating_sent"
  | "rating_dismissed"
  /** A story went up; `has_image`: with a photo. */
  | "story_posted"
  /** The story viewer opened, once per visit; `own`: on the user's own story. */
  | "story_opened"
  /** The user guide closed; `result`: finished | skipped, `page`: the page it closed on, `source`: start | settings. */
  | "guide_closed"
  | "exception";

export type EventParams = Record<string, string | number | boolean | undefined>;

// Only a production build on the production API sends anything: the dev server, staging and local servers
// stay silent, like the Android app's debug builds. If the production API moves, change this too.
const sendsAnalytics = !import.meta.env.DEV && API_BASE.startsWith("https://aghour.dorfsys.com/");

let analyticsPromise: Promise<Analytics | null> | null = null;

function analytics(): Promise<Analytics | null> {
  if (!sendsAnalytics || !firebaseConfig.measurementId) return Promise.resolve(null);
  analyticsPromise ??= firebaseApp()
    .then(async (app) => {
      if (!app) return null;
      const { getAnalytics, isSupported } = await import("firebase/analytics");
      return (await isSupported()) ? getAnalytics(app) : null;
    })
    .catch(() => null);
  return analyticsPromise;
}

/** Starts Analytics early so the first screen view is counted. */
export function initAnalytics() {
  void analytics();
}

export function track(event: AnalyticsEvent, params: EventParams = {}) {
  if (import.meta.env.DEV && import.meta.env.MODE !== "test") console.debug("[analytics]", event, params);
  void analytics().then(async (a) => {
    if (!a) return;
    const { logEvent } = await import("firebase/analytics");
    // Firebase's typings only list its own event names; ours are custom events, which GA4 accepts.
    (logEvent as (a: Analytics, e: string, p?: EventParams) => void)(a, event, params);
  });
}

/** What a food event is worth, in GA4's own parameters. */
export const orderValue = (restaurantSlug: string, cents: number): EventParams => ({
  restaurant_slug: restaurantSlug,
  value: cents / 100,
  currency: "EGP",
});

/** One event per screen, with the route as its name (ids replaced so screens group together). */
export function trackScreen(pathname: string) {
  const screen = pathname.replace(/\/\d+(?=\/|$)/g, "/:id") || "/";
  track("screen_view", { firebase_screen: screen, firebase_screen_class: screen });
}

/** Ties events to the signed-in user (their numeric id, never personal data); null when signed out. */
export function setAnalyticsUser(userId: number | null, role?: string) {
  void analytics().then(async (a) => {
    if (!a) return;
    const { setUserId, setUserProperties } = await import("firebase/analytics");
    setUserId(a, userId == null ? null : String(userId));
    setUserProperties(a, { role: role ?? "guest" });
  });
}

/** Sends an error as a GA4 "exception" event. GA4 limits a parameter to 100 characters. */
export function reportError(error: unknown, { fatal = false }: { fatal?: boolean } = {}) {
  const err = error instanceof Error ? error : new Error(String(error));
  const description = `${err.name}: ${err.message}`.slice(0, 100);
  track("exception", { description, fatal, screen: location.pathname.slice(0, 100) });
}

let errorReportingInstalled = false;

/** Reports uncaught errors and unhandled promise rejections (render errors come from the ErrorBoundary). */
export function installErrorReporting() {
  if (errorReportingInstalled) return;
  errorReportingInstalled = true;
  window.addEventListener("error", (e) => reportError(e.error ?? e.message, { fatal: true }));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
}
