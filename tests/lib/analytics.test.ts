import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const logEvent = vi.fn();
const setUserId = vi.fn();
const setUserProperties = vi.fn();

vi.mock("@/lib/firebase", () => ({
  firebaseConfigured: true,
  firebaseConfig: { measurementId: "G-TEST" },
  firebaseApp: () => Promise.resolve({ name: "test-app" }),
}));
vi.mock("firebase/analytics", () => ({
  isSupported: () => Promise.resolve(true),
  getAnalytics: () => ({ name: "analytics" }),
  logEvent: (...args: unknown[]) => logEvent(...args),
  setUserId: (...args: unknown[]) => setUserId(...args),
  setUserProperties: (...args: unknown[]) => setUserProperties(...args),
}));

// Vitest runs as a dev build; Analytics only starts in a production build that uses the production API.
const PRODUCTION = "https://aghour.dorfsys.com/api/v1/";
vi.stubEnv("DEV", false);
vi.stubEnv("VITE_API_URL", PRODUCTION);
const { reportError, setAnalyticsUser, track, trackScreen } = await import("@/lib/analytics");
vi.unstubAllEnvs();

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  logEvent.mockClear();
  setUserId.mockClear();
  setUserProperties.mockClear();
});

describe("analytics", () => {
  it("sends events with their parameters", async () => {
    track("search", { search_term: "صيدلية" });
    await flush();
    expect(logEvent).toHaveBeenCalledWith({ name: "analytics" }, "search", { search_term: "صيدلية" });
  });

  it("names screens by route, with ids grouped", async () => {
    trackScreen("/firms/42/edit");
    await flush();
    expect(logEvent).toHaveBeenCalledWith(expect.anything(), "screen_view", {
      firebase_screen: "/firms/:id/edit",
      firebase_screen_class: "/firms/:id/edit",
    });
  });

  it("reports errors as GA4 exception events, within the 100-character limit", async () => {
    reportError(new TypeError("x".repeat(300)), { fatal: true });
    await flush();
    const [, event, params] = logEvent.mock.calls.at(-1)!;
    expect(event).toBe("exception");
    expect(params.fatal).toBe(true);
    expect(params.description.length).toBeLessThanOrEqual(100);
    expect(params.description).toMatch(/^TypeError: x+/);
  });

  it("tags the user by id only, and clears it on sign-out", async () => {
    setAnalyticsUser(7, "firm_admin");
    await flush();
    expect(setUserId).toHaveBeenLastCalledWith(expect.anything(), "7");
    expect(setUserProperties).toHaveBeenLastCalledWith(expect.anything(), { role: "firm_admin" });
    setAnalyticsUser(null);
    await flush();
    expect(setUserId).toHaveBeenLastCalledWith(expect.anything(), null);
  });
});

describe("where analytics runs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function eventsSentFrom({ dev, api }: { dev: boolean; api: string }) {
    vi.resetModules();
    vi.stubEnv("DEV", dev);
    vi.stubEnv("VITE_API_URL", api);
    const analytics = await import("@/lib/analytics");
    analytics.track("login");
    analytics.setAnalyticsUser(7, "user");
    await flush();
    return logEvent.mock.calls.length + setUserId.mock.calls.length;
  }

  it("sends from a production build on the production API", async () => {
    expect(await eventsSentFrom({ dev: false, api: PRODUCTION })).toBe(2);
    logEvent.mockClear();
    setUserId.mockClear();
    // No VITE_API_URL: the client falls back to production.
    expect(await eventsSentFrom({ dev: false, api: "" })).toBe(2);
  });

  it.each([
    ["staging", false, "https://aghour-staging.dorfsys.com/api/v1/"],
    ["a local server", false, "http://localhost:3000/api/v1/"],
    ["the dev server, even on the production API", true, PRODUCTION],
  ])("sends nothing from %s", async (_name, dev, api) => {
    expect(await eventsSentFrom({ dev, api })).toBe(0);
  });
});
