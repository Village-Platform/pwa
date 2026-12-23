import { beforeEach, describe, expect, it, vi } from "vitest";
import { Api } from "@/api/endpoints";
import { session } from "@/lib/session";

import { json, sent, testUser } from "../helpers";

beforeEach(() => {
  session.signIn({ token: "t", user: testUser() });
  vi.restoreAllMocks();
});

const lastCall = (spy: Parameters<typeof sent>[0]) => sent(spy);

describe("review and lists", () => {
  it("rejects with a reason", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: {} }));
    await Api.rejectFirm(5, "بيانات ناقصة");
    const { url, init } = lastCall(spy);
    expect(url.pathname).toMatch(/\/firms\/5\/reject$/);
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ reason: "بيانات ناقصة" });
  });

  it("asks for pending items, own articles and unread notifications", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.pendingArticles();
    expect(lastCall(spy).url.searchParams.get("review")).toBe("pending");
    await Api.myArticles();
    expect(lastCall(spy).url.searchParams.get("mine")).toBe("true");
    await Api.notifications({ unread: true });
    expect(lastCall(spy).url.searchParams.get("unread")).toBe("true");
    await Api.notifications({});
    expect(lastCall(spy).url.searchParams.has("unread")).toBe(false);
  });
});

describe("who reacted", () => {
  it("asks for a page, with the kind only when given", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.reactions(5);
    expect(lastCall(spy).url.pathname).toMatch(/\/articles\/5\/reactions$/);
    expect(lastCall(spy).url.search).toBe("?page=1");
    await Api.reactions(5, { kind: "love", page: 2 });
    expect(lastCall(spy).url.search).toBe("?page=2&kind=love");
  });
});

describe("public article feed", () => {
  it("keeps drafts, pending, rejected and scheduled articles out (reviewers get them all)", async () => {
    const past = "2020-01-01T00:00:00Z";
    const future = "2999-01-01T00:00:00Z";
    const a = (id: number, review_status: string, published_at: string | null) => ({ id, review_status, published_at });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, {
        data: [
          a(1, "approved", past),
          a(2, "approved", null),
          a(3, "pending", past),
          a(4, "rejected", past),
          a(5, "approved", future),
          { id: 6, published_at: past },
        ],
        meta: { total_pages: 1 },
      }),
    );
    const res = await Api.articles();
    expect(res.data.map((x) => x.id)).toEqual([1, 6]);
  });
});

describe("devices", () => {
  it("registers this install with its push token, and detaches it", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: {} }));
    await Api.registerDevice({ token: "tok", platform: "ios", locale: "ar" });
    expect(lastCall(spy).init.method).toBe("PUT");
    expect(lastCall(spy).url.pathname).toMatch(/\/devices\/[^/]+$/);
    expect(JSON.parse(lastCall(spy).init.body as string)).toEqual({ token: "tok", platform: "ios", locale: "ar" });
    await Api.detachDevice();
    expect(lastCall(spy).init.method).toBe("POST");
    expect(lastCall(spy).url.pathname).toMatch(/\/detach$/);
  });
});

describe("public profiles", () => {
  it("asks for one user, their firms and their articles", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.user(7);
    expect(lastCall(spy).url.pathname).toMatch(/\/users\/7$/);
    await Api.ownerFirms(7, 2);
    let q = lastCall(spy).url.searchParams;
    expect([q.get("f[owner_id_eq]"), q.get("page"), q.get("per_page")]).toEqual(["7", "2", "20"]);
    await Api.authorArticles(7);
    q = lastCall(spy).url.searchParams;
    expect([q.get("f[author_id_eq]"), q.get("page"), q.get("per_page")]).toEqual(["7", "1", "20"]);
  });
});

describe("owner listings", () => {
  it("asks for one owner's listings", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.ownerListings(7, 2);
    const { url } = lastCall(spy);
    expect(url.pathname).toMatch(/\/listings$/);
    expect(url.search).toBe("?owner_id=7&page=2&per_page=20");
  });
});

describe("emergency directory", () => {
  it("reads GET emergency_numbers", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: { categories: [], filters: [] } }));
    const res = await Api.emergencyNumbers();
    expect(lastCall(spy).url.pathname).toMatch(/\/emergency_numbers$/);
    expect(lastCall(spy).init.method ?? "GET").toBe("GET");
    expect(res.data.categories).toEqual([]);
  });
});
