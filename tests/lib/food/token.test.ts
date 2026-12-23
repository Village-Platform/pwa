import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CODE_NO_GUEST_CONTACT, dorfsysToken, invalidateDorfsysToken } from "@/lib/food/token";
import { checkoutStore } from "@/lib/food/checkoutStore";
import { session } from "@/lib/session";
import { json, sent, testUser } from "../../helpers";

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
let fetchSpy: ReturnType<typeof vi.spyOn>;
let n = 0;
const issue = (expires: string) =>
  fetchSpy.mockImplementation(async () => json(201, { data: { token: `t${++n}`, expires_at: expires } }));

beforeEach(() => {
  invalidateDorfsysToken();
  session.signIn({ token: "user-token", user: testUser() });
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  vi.restoreAllMocks();
  session.clear();
});

describe("DorfSys token", () => {
  it("asks our backend with the user token, once for callers that arrive together", async () => {
    issue(inMinutes(15));
    const [a, b] = await Promise.all([dorfsysToken(), dorfsysToken()]);
    expect(a).toBe(b);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const { url, init } = sent(fetchSpy);
    expect(url.pathname).toMatch(/\/dorfsys\/token$/);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer user-token");
  });

  it("reuses it while more than a minute is left, then asks again", async () => {
    issue(inMinutes(15));
    const first = await dorfsysToken();
    expect(await dorfsysToken()).toBe(first);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    invalidateDorfsysToken();
    issue(inMinutes(0.9)); // under the 60 s margin
    const short = await dorfsysToken();
    expect(short).not.toBe(first);
    expect(await dorfsysToken()).not.toBe(short);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("uses an unreadable expiry once", async () => {
    issue("tomorrow");
    await dorfsysToken();
    await dorfsysToken();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("asks again after invalidate and after another account signs in", async () => {
    issue(inMinutes(15));
    const first = await dorfsysToken();
    invalidateDorfsysToken();
    const second = await dorfsysToken();
    expect(second).not.toBe(first);
    session.signIn({ token: "other", user: testUser({ id: 2 }) });
    expect(await dorfsysToken()).not.toBe(second);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("surfaces the backend's refusal", async () => {
    fetchSpy.mockResolvedValue(
      json(403, { error: { code: "feature_unavailable", message: "الطلب من التطبيق مش متاح ليك لسه." } }),
    );
    await expect(dorfsysToken()).rejects.toMatchObject({
      code: "feature_unavailable",
      message: "الطلب من التطبيق مش متاح ليك لسه.",
    });
  });
});

describe("guest DorfSys token (backend#372)", () => {
  beforeEach(() => {
    session.clear();
    session.setGuestToken("guest-aghour");
  });

  it("needs the name and phone saved at checkout", async () => {
    await expect(dorfsysToken()).rejects.toMatchObject({ code: CODE_NO_GUEST_CONTACT });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends them with the Aghour guest token, and asks again when they change", async () => {
    issue(inMinutes(15));
    checkoutStore.saveGuestContact({ name: "منى", phone: "01001112223" });
    const first = await dorfsysToken();
    expect(await dorfsysToken()).toBe(first);
    const { init } = sent(fetchSpy);
    expect(JSON.parse(String(init.body))).toEqual({ name: "منى", phone: "01001112223" });
    expect(init.headers.Authorization).toBe("Bearer guest-aghour");
    checkoutStore.saveGuestContact({ name: "منى", phone: "01201112223" });
    expect(await dorfsysToken()).not.toBe(first);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("is not reused once the guest signs in", async () => {
    issue(inMinutes(15));
    checkoutStore.saveGuestContact({ name: "منى", phone: "01001112223" });
    const guest = await dorfsysToken();
    session.signIn({ token: "user-token", user: testUser() });
    expect(await dorfsysToken()).not.toBe(guest);
    expect(sent(fetchSpy, 1).init.body).toBeUndefined();
  });
});
