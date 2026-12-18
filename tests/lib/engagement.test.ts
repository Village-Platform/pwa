import { beforeEach, describe, expect, it, vi } from "vitest";
import { Api } from "@/api/endpoints";
import { engagement, isFavoriteNow } from "@/lib/engagement";
import { session } from "@/lib/session";
import { json, sent, testUser } from "../helpers";

const fav = (kind: "firm" | "listing", id: number, server?: boolean) =>
  isFavoriteNow(engagement.get(), kind, id, server);

beforeEach(() => {
  vi.restoreAllMocks();
  session.signIn({ token: "t", user: testUser({ id: 1 }) });
  engagement.reset();
});

describe("favorites API", () => {
  it("saves, unsaves and lists saved firms", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [] }));
    await Api.favoriteFirm(9);
    expect(sent(spy).init.method).toBe("POST");
    expect(sent(spy).url.pathname).toMatch(/\/firms\/9\/favorite$/);
    await Api.unfavoriteFirm(9);
    expect(sent(spy).init.method).toBe("DELETE");
    await Api.favoriteFirms({ page: 2 });
    const { url } = sent(spy);
    expect(url.pathname).toMatch(/\/me\/favorites\/firms$/);
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("per_page")).toBe("20");
  });
});

describe("engagement store", () => {
  it("falls back to the server's flag", () => {
    expect(fav("firm", 9, true)).toBe(true);
    expect(fav("firm", 9)).toBe(false);
  });

  it("shows the change at once, then the server's answer", async () => {
    let answer!: (r: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((r) => (answer = r)));
    const done = engagement.setFavorite("firm", 9, true);
    expect(fav("firm", 9, false)).toBe(true);
    await vi.waitFor(() => expect(answer).toBeTypeOf("function"));
    answer(json(200, { data: { firm_id: 9, is_favorite: true } }));
    await expect(done).resolves.toBe(true);
    expect(fav("firm", 9, false)).toBe(true);
  });

  it("rolls back and rethrows on failure", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(429, { error: { code: "rate_limited", message: "طلبات كثيرة" } }),
    );
    await expect(engagement.setFavorite("firm", 9, true)).rejects.toThrow("طلبات كثيرة");
    expect(engagement.get().favorites.has("firm:9")).toBe(false);
    expect(fav("firm", 9, false)).toBe(false);
  });

  it("rolls back to the previous change, not the server's flag", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(async () =>
      json(200, { data: { firm_id: 9, is_favorite: true } }),
    );
    await engagement.setFavorite("firm", 9, true);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(500, {}));
    await expect(engagement.setFavorite("firm", 9, false)).rejects.toBeTruthy();
    expect(fav("firm", 9, false)).toBe(true);
  });

  it("ignores an older reply after a newer tap", async () => {
    const answers: ((r: Response) => void)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((r) => answers.push(r)));
    const first = engagement.setFavorite("firm", 9, true);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    const second = engagement.setFavorite("firm", 9, false);
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1](json(200, { data: { firm_id: 9, is_favorite: false } }));
    await second;
    answers[0](json(500, {}));
    await expect(first).rejects.toBeTruthy();
    expect(fav("firm", 9, true)).toBe(false);
  });

  it("forgets every change when the user signs out or another signs in", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: { is_favorite: true } }));
    await engagement.setFavorite("firm", 9, true);
    session.clear();
    expect(engagement.get().favorites.size).toBe(0);

    session.signIn({ token: "t", user: testUser({ id: 1 }) });
    await engagement.setFavorite("firm", 9, true);
    session.signIn({ token: "t2", user: testUser({ id: 2 }) });
    expect(engagement.get().favorites.size).toBe(0);
  });

  it("keeps the changes when the same user is updated", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: { is_favorite: true } }));
    await engagement.setFavorite("firm", 9, true);
    session.setUser(testUser({ id: 1, name: "Omar" }));
    expect(fav("firm", 9)).toBe(true);
  });
});
