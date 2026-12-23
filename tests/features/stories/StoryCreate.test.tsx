import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { StoriesMeta } from "@/api/types";
import ToastHost from "@/components/Toast.jsx";
import StoryCreate from "@/features/stories/StoryCreate";
import { track } from "@/lib/analytics";
import { clockTime } from "@/lib/format";
import { session } from "@/lib/session";
import { __setStoriesForTest } from "@/lib/stories/store";
import { S } from "@/lib/strings";
import { FakeXhr, json, testUser } from "../../helpers";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

const picture = new Blob(["x"], { type: "image/jpeg" });
const editor = vi.fn();
vi.mock("@/components/ImageEditorDialog", () => ({
  ImageEditorDialog: (props: { onConfirm: (blob: Blob) => void; onCancel: () => void }) => {
    editor(props);
    return (
      <div>
        <button onClick={() => props.onConfirm(picture)}>editor done</button>
        <button onClick={props.onCancel}>editor cancel</button>
      </div>
    );
  },
}));

// Lets the guard's delayed push, or a queued popstate, happen.
const tick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

function Start() {
  const nav = useNavigate();
  return <button onClick={() => nav("/stories/new")}>home page</button>;
}

let meta: StoriesMeta;
let fetchSpy: MockInstance<typeof fetch>;

beforeEach(() => {
  meta = { can_post: true, next_post_at: null };
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [], meta }));
  FakeXhr.install();
  URL.createObjectURL = vi.fn(() => "blob:picked");
  URL.revokeObjectURL = vi.fn();
  history.replaceState({ idx: 0 }, "", "/");
  session.signIn({ token: "t", user: testUser() });
});

afterEach(async () => {
  cleanup();
  await tick();
  vi.restoreAllMocks();
  vi.mocked(track).mockClear();
  editor.mockClear();
  session.clear();
});

async function open({ direct = false } = {}) {
  __setStoriesForTest({ data: [], meta });
  if (direct) history.replaceState({ idx: 0 }, "", "/stories/new");
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/stories/new" element={<StoryCreate />} />
      </Routes>
      <ToastHost />
    </BrowserRouter>,
  );
  if (!direct) fireEvent.click(screen.getByText("home page"));
  await tick();
}

const box = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const type = async (value: string) => {
  fireEvent.change(box(), { target: { value } });
  await tick();
};
const click = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await tick();
};
const back = async () => {
  act(() => history.back());
  await tick();
};
const postButton = () => screen.getByRole("button", { name: S.storyPost }) as HTMLButtonElement;
const frame = () => screen.getByTestId("story-preview").firstElementChild as HTMLElement;
const onHome = () => screen.queryByText("home page") !== null;
const leaveDialog = () => screen.queryByRole("dialog", { name: S.storyLeaveTitle });
const reply = (status: number, body?: unknown) => (FakeXhr.reply = (xhr) => xhr.respond(status, body));
const created = () => reply(201, { data: { id: 5 } });

async function addPhoto() {
  fireEvent.change(screen.getByTestId("story-photo-input"), {
    target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] },
  });
  await tick();
  await click("editor done");
}

describe("StoryCreate", () => {
  it("draws the typed text and the chosen colour in the frame", async () => {
    await open();
    expect(postButton()).toBeDisabled();
    await type("   ");
    expect(postButton()).toBeDisabled();
    await type("صباح الخير");
    expect(frame().querySelector("p")).toHaveTextContent("صباح الخير");
    expect(postButton()).toBeEnabled();
    expect(frame().style.background).toMatch(/#2E9E6B|46, 158, 107/i);
    fireEvent.click(screen.getByRole("radio", { name: S.storyColor("٣") }));
    expect(frame().style.background).toMatch(/#3B82F6|59, 130, 246/i);
    expect(screen.getByRole("radio", { name: S.storyColor("٣") })).toBeChecked();
    expect(screen.getByText(S.storyNotice)).toBeInTheDocument();
  });

  it("counts from 240 and cuts past 280", async () => {
    await open();
    await type("a".repeat(239));
    expect(screen.queryByTestId("story-counter")).toBeNull();
    await type("a".repeat(240));
    expect(screen.getByTestId("story-counter")).toHaveTextContent("٤٠");
    await type("a".repeat(300));
    expect(box().value).toHaveLength(280);
  });

  it("posts once for two clicks, then goes Home leaving no draft entry", async () => {
    await open();
    await type("أهلا");
    created();
    const loads = fetchSpy.mock.calls.length;
    act(() => {
      postButton().click();
      postButton().click();
    });
    await waitFor(() => expect(onHome()).toBe(true));
    expect(screen.getByRole("status")).toHaveTextContent(S.storyPosted);
    expect(FakeXhr.all).toHaveLength(1);
    expect(FakeXhr.last!.body!.get("story[text]")).toBe("أهلا");
    expect(FakeXhr.last!.body!.get("story[background]")).toBe("green");
    expect(FakeXhr.last!.body!.has("story[image]")).toBe(false);
    expect(fetchSpy.mock.calls.length).toBeGreaterThan(loads);
    expect(track).toHaveBeenCalledWith("story_posted", { has_image: false });
    await back();
    expect(onHome()).toBe(true);
    expect(leaveDialog()).toBeNull();
  });

  it("sends a photo in place of the colours, and removing it brings them back", async () => {
    await open();
    await type("صورة");
    await addPhoto();
    expect(editor).toHaveBeenLastCalledWith(
      expect.objectContaining({ shapes: ["story"], maxPx: 1920, maxBytes: 2_000_000 }),
    );
    expect(screen.queryByRole("radiogroup")).toBeNull();
    await click(S.removePhoto);
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    await addPhoto();
    created();
    await click(S.storyPost);
    expect(FakeXhr.last!.body!.get("story[image]")).toBeInstanceOf(Blob);
    expect(track).toHaveBeenCalledWith("story_posted", { has_image: true });
    await waitFor(() => expect(onHome()).toBe(true));
  });

  it("keeps the draft after a failed upload and sends it again", async () => {
    await open();
    await type("أهلا");
    await addPhoto();
    FakeXhr.reply = (xhr) => xhr.fail();
    await click(S.storyPost);
    expect(screen.getByRole("alert")).toHaveTextContent(S.storyPostFailed);
    expect(box().value).toBe("أهلا");
    expect(screen.getByRole("button", { name: S.removePhoto })).toBeInTheDocument();
    created();
    await click(S.retry);
    expect(FakeXhr.all).toHaveLength(2);
    expect(FakeXhr.last!.body!.get("story[image]")).toBeInstanceOf(Blob);
    await waitFor(() => expect(onHome()).toBe(true));
  });

  it("shows that today's story is used when the server says so at submit time", async () => {
    await open();
    await type("أهلا");
    const at = new Date(Date.now() + 3_600_000).toISOString();
    reply(403, { error: { code: "story_daily_limit", message: "x", details: { next_post_at: at } } });
    await click(S.storyPost);
    expect(screen.getByText(S.storyUsedToday(clockTime(at)))).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    await click(S.storyClose);
    expect(onHome()).toBe(true);
  });

  it("shows no form from the start when the feed says today's story is used", async () => {
    const at = new Date(Date.now() + 3_600_000).toISOString();
    meta = { can_post: false, next_post_at: at };
    await open();
    expect(screen.getByText(S.storyUsedToday(clockTime(at)))).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: S.storyPost })).toBeNull();
  });

  it("shows the server's message to a blocked user, without a retry", async () => {
    await open();
    await type("أهلا");
    reply(403, { error: { code: "stories_blocked", message: "ممنوع تنشر قصص" } });
    await click(S.storyPost);
    expect(screen.getByRole("alert")).toHaveTextContent("ممنوع تنشر قصص");
    expect(screen.queryByRole("button", { name: S.retry })).toBeNull();
  });

  it("asks before the close button drops a draft", async () => {
    await open();
    await type("مسودة");
    await click(S.storyClose);
    expect(leaveDialog()).toHaveTextContent(S.storyLeaveBody);
    await click(S.storyLeaveKeep);
    expect(leaveDialog()).toBeNull();
    expect(box().value).toBe("مسودة");
    await click(S.storyClose);
    await click(S.storyLeaveDiscard);
    expect(onHome()).toBe(true);
    expect(leaveDialog()).toBeNull();
  });

  it("leaves at once without a draft, by the button or one Back", async () => {
    await open();
    await click(S.storyClose);
    expect(onHome()).toBe(true);
    fireEvent.click(screen.getByText("home page"));
    await tick();
    await type("مسودة");
    await type("");
    await back();
    expect(onHome()).toBe(true);
    expect(leaveDialog()).toBeNull();
  });

  it("asks on the phone's Back, again after staying, and leaves without a second prompt", async () => {
    await open();
    await type("مسودة");
    await back();
    expect(leaveDialog()).toBeInTheDocument();
    await click(S.storyLeaveKeep);
    expect(box().value).toBe("مسودة");
    await back();
    expect(leaveDialog()).toBeInTheDocument();
    await click(S.storyLeaveDiscard);
    expect(onHome()).toBe(true);
    expect(leaveDialog()).toBeNull();
  });

  it("goes Home when the page was opened directly", async () => {
    await open({ direct: true });
    await type("مسودة");
    await click(S.storyClose);
    await click(S.storyLeaveDiscard);
    expect(onHome()).toBe(true);
  });

  it("drops its history entry before the editor opens, and arms again after", async () => {
    await open();
    await type("مسودة");
    fireEvent.change(screen.getByTestId("story-photo-input"), {
      target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] },
    });
    await tick();
    expect(history.state.storyDraft).toBeUndefined();
    await click("editor cancel");
    expect(history.state.storyDraft).toBeDefined();
    expect(leaveDialog()).toBeNull();
  });

  it("asks the browser to confirm closing the tab only with a draft", async () => {
    await open();
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    await type("مسودة");
    expect(unload()).toBe(true);
  });
});
