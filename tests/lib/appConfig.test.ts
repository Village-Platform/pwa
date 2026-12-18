import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { AppConfig } from "@/api/types";
import { testUser } from "../helpers";

// Each call to the fake API is held until the test resolves or rejects it, and records the token
// the client would have sent.
interface Call {
  token: string | null;
  resolve: (c: AppConfig) => void;
  reject: (e: Error) => void;
}
let calls: Call[] = [];
vi.mock("@/api/endpoints", () => ({
  Api: {
    appConfig: () =>
      new Promise((resolve, reject) => {
        calls.push({
          token: localStorage.getItem("aghour.token"),
          resolve: (data) => resolve({ data }),
          reject,
        });
      }),
  },
}));

const flags = (features: Record<string, boolean>): AppConfig => ({ features });
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

// Fresh store and session for each test, as on a page load, with what localStorage holds now.
async function load() {
  vi.resetModules();
  const { session } = await import("@/lib/session");
  const store = await import("@/lib/appConfig");
  return { session, ...store };
}

beforeEach(() => {
  calls = [];
  localStorage.clear();
  vi.stubEnv("DEV", false);
});
afterEach(() => vi.unstubAllEnvs());

describe("app config refresh", () => {
  it("fetches at most every 5 minutes in production", async () => {
    const { refreshAppConfig } = await load();
    const first = refreshAppConfig();
    calls[0].resolve(flags({ a: true }));
    await first;
    await refreshAppConfig();
    expect(calls).toHaveLength(1);
  });

  it("fetches every time in dev", async () => {
    vi.stubEnv("DEV", true);
    const { refreshAppConfig } = await load();
    const first = refreshAppConfig();
    calls[0].resolve(flags({ a: true }));
    await first;
    refreshAppConfig();
    expect(calls).toHaveLength(2);
  });

  it("refetches at once with the new token after a sign-in", async () => {
    const { session, startAppConfig, refreshAppConfig } = await load();
    startAppConfig();
    calls[0].resolve(flags({ food: false }));
    await settle();
    await refreshAppConfig();
    expect(calls).toHaveLength(1);

    session.signIn({ token: "user-token", user: testUser() });
    expect(calls).toHaveLength(2);
    expect(calls[1].token).toBe("user-token");
  });

  it("keeps the newer caller's answer when an older one lands last", async () => {
    const { session, startAppConfig, useFlag } = await load();
    startAppConfig();
    session.signIn({ token: "user-token", user: testUser() });
    const { result } = renderHook(() => useFlag("food"));
    calls[1].resolve(flags({ food: true }));
    await settle();
    calls[0].resolve(flags({ food: false }));
    await settle();
    expect(result.current).toBe(true);
  });

  it("does not gate a new user with the guest's answer while theirs loads (#91)", async () => {
    const { session, startAppConfig, useFlag } = await load();
    startAppConfig();
    calls[0].resolve(flags({ food_ordering: false }));
    await settle();
    const { result } = renderHook(() => useFlag("food_ordering"));
    expect(result.current).toBe(false);
    act(() => session.signIn({ token: "user-token", user: testUser() }));
    expect(result.current).toBeNull();
    calls[1].resolve(flags({ food_ordering: true }));
    await settle();
    expect(result.current).toBe(true);
  });

  it("refetches after a sign-out and keeps the user's answer away from the guest", async () => {
    const { session, startAppConfig, useFlag } = await load();
    session.signIn({ token: "user-token", user: testUser() });
    startAppConfig();
    calls[0].resolve(flags({ food: true }));
    await settle();
    session.clear();
    expect(calls).toHaveLength(2);
    const { result } = renderHook(() => useFlag("food"));
    calls[1].reject(new Error("offline"));
    await settle();
    expect(result.current).toBe(false);
  });
});

describe("saved config", () => {
  const save = (owner: string) =>
    localStorage.setItem("aghour.appConfig", JSON.stringify({ config: flags({ food: true }), at: Date.now(), owner }));

  it("is used for the same user", async () => {
    save("1");
    localStorage.setItem("aghour.user", JSON.stringify(testUser({ id: 1 })));
    const { useFlag } = await load();
    expect(renderHook(() => useFlag("food")).result.current).toBe(true);
  });

  it("is not used for a guest", async () => {
    save("1");
    const { useFlag } = await load();
    expect(renderHook(() => useFlag("food")).result.current).toBeNull();
  });

  it("is not used for another user", async () => {
    save("1");
    localStorage.setItem("aghour.user", JSON.stringify(testUser({ id: 2 })));
    const { useFlag, refreshAppConfig } = await load();
    expect(renderHook(() => useFlag("food")).result.current).toBeNull();
    refreshAppConfig();
    expect(calls).toHaveLength(1);
  });

  it("moves the old global flags over as the guest's, once", async () => {
    localStorage.setItem("aghour.features", JSON.stringify({ features: { food: true }, at: Date.now() }));
    const { useFlag, refreshAppConfig } = await load();
    expect(renderHook(() => useFlag("food")).result.current).toBe(true);
    expect(localStorage.getItem("aghour.features")).toBeNull();
    refreshAppConfig();
    expect(calls).toHaveLength(1);
  });

  it("keeps the whole answer", async () => {
    const { refreshAppConfig, useAppConfig, appConfigValue, useContact } = await load();
    const p = refreshAppConfig();
    calls[0].resolve({
      features: { food: 1 as unknown as boolean },
      contact: { facebook_url: "https://fb.test/x", whatsapp: "201000000000" },
      dorfsys_api_url: "https://dorfsys.test",
    });
    await p;
    expect(appConfigValue("dorfsys_api_url")).toBe("https://dorfsys.test");
    expect(renderHook(() => useContact()).result.current?.whatsapp).toBe("201000000000");
    expect(renderHook(() => useAppConfig()).result.current?.features.food).toBe(false);
    expect(JSON.parse(localStorage.getItem("aghour.appConfig")!).owner).toBe("guest");
  });
});

describe("failures", () => {
  it("keep the previous config and retry on the next chance", async () => {
    const { refreshAppConfig, useFlag } = await load();
    const ok = refreshAppConfig();
    calls[0].resolve(flags({ food: true }));
    await ok;
    const bad = refreshAppConfig(true);
    calls[1].reject(new Error("offline"));
    await bad;
    expect(renderHook(() => useFlag("food")).result.current).toBe(true);
    refreshAppConfig();
    expect(calls).toHaveLength(3);
  });

  it("with nothing saved turn every flag off", async () => {
    const { refreshAppConfig, useFlag } = await load();
    const { result } = renderHook(() => useFlag("x"));
    expect(result.current).toBeNull();
    const p = refreshAppConfig();
    calls[0].reject(new Error("offline"));
    await act(() => p);
    expect(result.current).toBe(false);
  });
});

describe("support and contact availability", () => {
  const support = (over = {}) => ({ instapay: null, instapay_link: null, vodafone_cash: null, message: null, ...over });

  it("needs an InstaPay or Vodafone Cash account", async () => {
    const { supportAvailable } = await load();
    expect(supportAvailable(null)).toBeNull();
    expect(supportAvailable(undefined)).toBeNull();
    expect(supportAvailable(support({ instapay: " ", message: "x", instapay_link: "https://ipn.eg/x" }))).toBeNull();
    expect(supportAvailable(support({ vodafone_cash: "01012345678", instapay: "" }))).toEqual(
      support({ vodafone_cash: "01012345678" }),
    );
    expect(supportAvailable(support({ instapay: " a@instapay ", message: "  " }))?.instapay).toBe("a@instapay");
  });

  it("needs a Facebook page or a WhatsApp number", async () => {
    const { contactAvailable } = await load();
    expect(contactAvailable(null)).toBeNull();
    expect(contactAvailable({ facebook_url: " ", whatsapp: "" })).toBeNull();
    expect(contactAvailable({ facebook_url: "", whatsapp: "010" })).toEqual({ facebook_url: null, whatsapp: "010" });
    expect(contactAvailable({ facebook_url: "https://fb.test", whatsapp: null })?.facebook_url).toBe("https://fb.test");
  });
});
