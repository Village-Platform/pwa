import { beforeEach, describe, expect, it, vi } from "vitest";
import { Api } from "@/api/endpoints";
import { session } from "@/lib/session";
import { FakeXhr, json, sent, testUser } from "../helpers";

beforeEach(() => {
  session.signIn({ token: "token", user: testUser() });
  vi.restoreAllMocks();
});

const created = { id: 5, text: "hi", background: "blue" };

describe("stories api", () => {
  it("fills a missing meta", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { data: [] }));
    expect(await Api.stories(20)).toEqual({ data: [], meta: { can_post: false, next_post_at: null } });
    expect(sent(spy).url.pathname).toBe("/api/v1/stories");
    expect(sent(spy).url.search).toBe("?limit=20");
  });

  it("asks for the page after a cursor", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { data: [] }));
    await Api.stories(20, 31);
    expect(sent(spy).url.search).toBe("?limit=20&before=31");
  });

  it("posts a story as multipart with the image", async () => {
    FakeXhr.install();
    FakeXhr.reply = (xhr) => xhr.respond(201, { data: created });
    const image = new Blob(["x"], { type: "image/webp" });
    expect(await Api.createStory({ text: " hi ", background: "blue", image })).toEqual(created);
    const xhr = FakeXhr.last!;
    expect(xhr.method).toBe("POST");
    expect(new URL(xhr.url).pathname).toBe("/api/v1/stories");
    expect(xhr.body!.get("story[text]")).toBe("hi");
    expect(xhr.body!.get("story[background]")).toBe("blue");
    expect((xhr.body!.get("story[image]") as File).name).toBe("story.webp");
  });

  it("sends no image part for a text story", async () => {
    FakeXhr.install();
    FakeXhr.reply = (xhr) => xhr.respond(201, { data: created });
    await Api.createStory({ text: "hi", background: "green" });
    expect(FakeXhr.last!.body!.has("story[image]")).toBe(false);
  });

  it("deletes a story", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    await Api.deleteStory(5);
    expect(sent(spy).init.method).toBe("DELETE");
    expect(sent(spy).url.pathname).toBe("/api/v1/stories/5");
  });

  it("reports a story", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status: 201 }));
    await Api.reportStory(5, "spam", " why ");
    expect(sent(spy).url.pathname).toBe("/api/v1/stories/5/report");
    expect(JSON.parse(sent(spy).init.body as string)).toEqual({ reason: "spam", note: "why" });
    await Api.reportStory(5, "other", "  ");
    expect(JSON.parse(sent(spy).init.body as string)).toEqual({ reason: "other" });
  });
});
