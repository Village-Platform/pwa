import { beforeEach, describe, expect, it, vi } from "vitest";
import { Api } from "@/api/endpoints";
import { session } from "@/lib/session";
import { json, sent, testUser } from "../helpers";

beforeEach(() => {
  vi.restoreAllMocks();
  session.signIn({ token: "t", user: testUser() });
});

const answer = (body: unknown) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, body));

describe("search API", () => {
  it("asks for everything at once, with the words trimmed", async () => {
    const spy = answer({ data: {} });
    await Api.search(" قهوة ");
    const { url } = sent(spy);
    expect(url.pathname).toMatch(/\/search$/);
    expect(url.searchParams.get("q")).toBe("قهوة");
  });

  it("searches the articles only when there are words", async () => {
    const spy = answer({ data: [] });
    await Api.articles({ q: " كهربا " });
    expect(sent(spy).url.searchParams.get("q")).toBe("كهربا");
    await Api.articles({ q: "  " });
    expect(sent(spy).url.searchParams.has("q")).toBe(false);
    await Api.articles();
    expect(sent(spy).url.searchParams.has("q")).toBe(false);
  });
});
