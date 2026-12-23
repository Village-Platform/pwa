import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetGuestBackoffForTest, api, ApiError, installationId, upload } from "@/api/client";
import { S } from "@/lib/strings";
import { session } from "@/lib/session";
import { APP_VERSION } from "@/lib/version";
import { FakeXhr, json, sent, testUser } from "../helpers";

describe("api client", () => {
  beforeEach(() => {
    session.clear();
    session.setGuestToken(null);
    __resetGuestBackoffForTest();
    vi.restoreAllMocks();
  });

  it("keeps one installation id per browser", () => {
    expect(installationId()).toBe(installationId());
  });

  it("fetches a guest token once and sends it with the installation id", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(200, { data: { token: "guest-1" } }))
      .mockImplementation(async () => json(200, { data: [] }));
    await Promise.all([api("firms"), api("categories")]);
    const guestCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes("auth/guest"));
    expect(guestCalls).toHaveLength(1);
    const call = fetchMock.mock.calls.findIndex(([url]) => String(url).includes("/firms"));
    const { init } = sent(fetchMock, call);
    expect(init.headers.Authorization).toBe("Bearer guest-1");
    expect(init.headers["X-Installation-Id"]).toBe(installationId());
    expect(init.headers["X-App-Platform"]).toBe("web");
    // Feature-flag platform rules match on X-Platform (backend FeatureFlags::Context).
    expect(init.headers["X-Platform"]).toBe("web");
    expect(init.headers["X-App-Version"]).toBe(APP_VERSION);
  });

  it("signs out when a user token gets a 401", async () => {
    session.signIn({ token: "user-1", user: testUser() });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(401, { error: { code: "unauthorized", message: "x" } }),
    );
    await expect(api("me")).rejects.toMatchObject({ status: 401 });
    expect(session.get().token).toBeNull();
  });

  it("refreshes an expired guest token and retries once", async () => {
    session.setGuestToken("old");
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(401, { error: { message: "expired" } }))
      .mockResolvedValueOnce(json(200, { data: { token: "new" } }))
      .mockResolvedValueOnce(json(200, { data: [] }));
    await expect(api("firms")).resolves.toEqual({ data: [] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the guest token when a guest must sign in (backend#372)", async () => {
    session.setGuestToken("guest-1");
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(401, { error: { code: "sign_in_required", message: "سجّل دخولك" } }));
    await expect(api("firms")).rejects.toMatchObject({ status: 401, code: "sign_in_required" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(session.get().guestToken).toBe("guest-1");
  });

  it("passes the server's message and code through ApiError", async () => {
    session.signIn({ token: "t", user: testUser() });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(422, { error: { code: "subscription_required", message: "اشترك أولًا" } }),
    );
    const err = (await api("firms", { method: "POST", body: {} }).catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("subscription_required");
    expect(err.message).toBe("اشترك أولًا");
  });

  it("turns a network failure into an ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fail"));
    session.signIn({ token: "t", user: testUser() });
    await expect(api("firms")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("api client uploads", () => {
  it("sends FormData as multipart without forcing a JSON content type", async () => {
    session.signIn({ token: "t", user: testUser() });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(201, { data: {} }));
    const body = new FormData();
    body.append("subscription[notes]", "hi");
    await api("subscriptions", { method: "POST", body });
    const { init } = sent(fetchMock, 0);
    expect(init.body).toBe(body);
    expect(init.headers["Content-Type"]).toBeUndefined();
  });
});

describe("api client robustness", () => {
  beforeEach(() => {
    session.clear();
    session.setGuestToken(null);
    __resetGuestBackoffForTest();
    vi.restoreAllMocks();
  });

  it("gives every request a timeout, and says so when it fires", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("slow", "TimeoutError"));
    await expect(api("firms")).rejects.toMatchObject({ message: S.timeoutError });
    expect(sent(spy).init.signal).toBeInstanceOf(AbortSignal);
  });

  it("still sends the request when the guest token is rate limited, and backs off", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) =>
        String(url).includes("auth/guest")
          ? json(429, { error: { code: "rate_limited", message: "x" } })
          : json(200, { data: [] }),
      );
    await expect(api("firms")).resolves.toEqual({ data: [] });
    expect(sent(spy).init.headers.Authorization).toBeUndefined();
    await api("categories");
    const guestCalls = spy.mock.calls.filter(([url]) => String(url).includes("auth/guest"));
    expect(guestCalls).toHaveLength(1); // no second try within the back-off window
  });

  it("does not sign out a user who signed in again while a request was running", async () => {
    session.signIn({ token: "old", user: testUser({ id: 1 }) });
    let answer: (r: Response) => void = () => {};
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((r) => (answer = r)));
    const pending = api("me");
    session.signIn({ token: "new", user: testUser({ id: 2 }) });
    answer(json(401, { error: { code: "unauthorized", message: "x" } }));
    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(session.get().token).toBe("new");
  });

  it("treats a 200 page that is not JSON as an error", async () => {
    session.signIn({ token: "t", user: testUser() });
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response("<html>login to wifi</html>", { status: 200 }),
    );
    await expect(api("firms")).rejects.toMatchObject({ message: S.genericError });
  });

  it("accepts an empty successful reply", async () => {
    session.signIn({ token: "t", user: testUser() });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("", { status: 200 }));
    await expect(api("notifications/1/read", { method: "PATCH" })).resolves.toBeNull();
  });

  it("sends an array query as the key repeated in order, and an empty array not at all", async () => {
    session.setGuestToken("g");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await api("firms", { query: { "f[category_id_in][]": [3, 1], q: "x" } });
    await api("firms", { query: { "f[category_id_in][]": [] } });
    const [first, second] = fetchMock.mock.calls.map(([u]) => new URL(String(u)));
    expect(first.searchParams.getAll("f[category_id_in][]")).toEqual(["3", "1"]);
    expect(first.search).toContain("f%5Bcategory_id_in%5D%5B%5D=3&f%5Bcategory_id_in%5D%5B%5D=1");
    expect(first.searchParams.get("q")).toBe("x");
    expect(second.searchParams.has("f[category_id_in][]")).toBe(false);
  });
});

describe("upload", () => {
  beforeEach(() => {
    session.clear();
    vi.restoreAllMocks();
    FakeXhr.install();
  });

  it("sends the form with the client's headers and reports progress", async () => {
    session.signIn({ token: "user-1", user: testUser() });
    const form = new FormData();
    form.append("listing[title]", "تلاجة");
    const seen: number[] = [];
    const done = upload("listings", { form, onProgress: (p) => seen.push(p) });
    await vi.waitFor(() => expect(FakeXhr.last).toBeDefined());
    const xhr = FakeXhr.last!;
    expect(xhr.method).toBe("POST");
    expect(xhr.url).toMatch(/\/api\/v1\/listings$/);
    expect(xhr.body).toBe(form);
    expect(xhr.headers.Authorization).toBe("Bearer user-1");
    expect(xhr.headers["Accept-Language"]).toBe("ar");
    expect(xhr.headers["X-Installation-Id"]).toBe(installationId());
    expect(xhr.headers["X-App-Version"]).toBe(APP_VERSION);
    expect(xhr.headers["Content-Type"]).toBeUndefined();
    xhr.progress(50, 200);
    xhr.progress(200, 200);
    xhr.respond(201, { data: { id: 7 } });
    await expect(done).resolves.toEqual({ data: { id: 7 } });
    expect(seen).toEqual([0.25, 1]);
  });

  it("maps a limit answer to an ApiError with its code", async () => {
    session.signIn({ token: "user-1", user: testUser() });
    FakeXhr.reply = (xhr) =>
      xhr.respond(403, { error: { code: "listing_limit_reached", message: "وصلت للحد الأقصى ٥ إعلانات." } });
    const err = await upload("listings", { form: new FormData() }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 403, code: "listing_limit_reached", message: "وصلت للحد الأقصى ٥ إعلانات." });
  });

  it("says what went wrong without a network or an answer", async () => {
    session.signIn({ token: "user-1", user: testUser() });
    FakeXhr.reply = (xhr) => xhr.fail();
    await expect(upload("listings", { form: new FormData() })).rejects.toMatchObject({ message: S.networkError });
    FakeXhr.reply = (xhr) => xhr.timeOut();
    await expect(upload("listings", { form: new FormData() })).rejects.toMatchObject({ message: S.timeoutError });
  });

  it("signs out on a 401 and never sends the upload twice", async () => {
    session.signIn({ token: "user-1", user: testUser() });
    FakeXhr.reply = (xhr) => xhr.respond(401, { error: { code: "unauthorized", message: "x" } });
    await expect(upload("me/listings/3", { method: "PUT", form: new FormData() })).rejects.toMatchObject({
      status: 401,
      message: S.sessionExpired,
    });
    expect(session.get().token).toBeNull();
    expect(FakeXhr.all).toHaveLength(1);
    expect(FakeXhr.last!.method).toBe("PUT");
  });
});
