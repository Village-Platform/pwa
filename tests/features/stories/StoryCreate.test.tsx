import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import App from "@/App.jsx";
import type { StoriesMeta } from "@/api/types";
import ToastHost from "@/components/Toast.jsx";
import StoryCreate from "@/features/stories/StoryCreate";
import { track } from "@/lib/analytics";
import { clockTime } from "@/lib/format";
import { session } from "@/lib/session";
import { __setStoriesForTest } from "@/lib/stories/store";
import { S } from "@/lib/strings";
import { FakeXhr, json, testUser } from "../../helpers";

vi.mock("@/lib/analytics", () => ({ track: vi.fn(), trackScreen: vi.fn() }));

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

// jsdom decodes no pictures: the whole photo as it is before any edit.
const whole = new Blob(["whole"], { type: "image/webp" });
const loadImage = vi.hoisted(() => vi.fn());
vi.mock("@/lib/images", async (original) => ({
  ...(await original<typeof import("@/lib/images")>()),
  loadImage,
  encodeImage: vi.fn(async () => whole),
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
  loadImage.mockResolvedValue({ width: 1600, height: 900, close: () => {} });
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

async function open({ direct = false, strict = false } = {}) {
  __setStoriesForTest({ data: [], meta });
  if (direct) history.replaceState({ idx: 0 }, "", "/stories/new");
  const app = (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/stories/new" element={<StoryCreate />} />
      </Routes>
      <ToastHost />
    </BrowserRouter>
  );
  render(strict ? <StrictMode>{app}</StrictMode> : app);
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
    expect(editor).not.toHaveBeenCalled();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    await click(S.removePhoto);
    expect(screen.getByRole("radiogroup", { name: S.storyBackgroundLabel })).toBeInTheDocument();
    await addPhoto();
    created();
    await click(S.storyPost);
    expect(FakeXhr.last!.body!.get("story[image]")).toBeInstanceOf(Blob);
    expect(track).toHaveBeenCalledWith("story_posted", { has_image: true });
    await waitFor(() => expect(onHome()).toBe(true));
  });

  it("edits the photo before posting, each time from the picked file, and sends the edit", async () => {
    await open();
    expect(screen.queryByRole("button", { name: S.editPhoto })).toBeNull();
    await addPhoto();
    await click(S.editPhoto);
    const first = editor.mock.lastCall![0];
    expect(first).toMatchObject({ maxPx: 1920, maxBytes: 2_000_000 });
    expect(first.shapes.slice(0, 2)).toEqual(["original", "story"]);
    expect(first.file.name).toBe("a.jpg");
    await click("editor done");
    await click(S.editPhoto);
    expect(editor.mock.lastCall![0].file).toBe(first.file);
    // Cancelling keeps the edit made before.
    await click("editor cancel");
    created();
    await click(S.storyPost);
    expect((FakeXhr.last!.body!.get("story[image]") as Blob).type).toBe("image/jpeg");
    await waitFor(() => expect(onHome()).toBe(true));
  });

  it("says a picture is unreadable and keeps the one before it", async () => {
    await open();
    await addPhoto();
    loadImage.mockResolvedValue(null);
    await addPhoto();
    expect(screen.getByRole("alert")).toHaveTextContent(S.errorImageUnreadable);
    expect(screen.getByRole("button", { name: S.editPhoto })).toBeInTheDocument();
    expect(postButton()).toBeEnabled();
  });

  it("posts a photo without text, and needs one of the two", async () => {
    await open();
    expect(box()).toHaveAttribute("placeholder", S.storyPlaceholder);
    await addPhoto();
    expect(box()).toHaveAttribute("placeholder", S.storyPhotoPlaceholder);
    expect(postButton()).toBeEnabled();
    await click(S.removePhoto);
    expect(postButton()).toBeDisabled();
    await addPhoto();
    created();
    await click(S.storyPost);
    expect(FakeXhr.last!.body!.get("story[text]")).toBe("");
    expect(FakeXhr.last!.body!.get("story[image]")).toBeInstanceOf(Blob);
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

  it("shows when the next story is allowed when the server refuses at submit time", async () => {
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

  it("shows no form from the start while the feed says the next story has to wait", async () => {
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

  it.each(["the close button", "Back"])("keeps the draft on Back while the dialog from %s is open", async (way) => {
    await open();
    await type("مسودة");
    if (way === "Back") await back();
    else await click(S.storyClose);
    expect(leaveDialog()).toBeInTheDocument();
    await back();
    expect(leaveDialog()).toBeNull();
    expect(box().value).toBe("مسودة");
    await back();
    expect(leaveDialog()).toBeInTheDocument();
    await click(S.storyLeaveDiscard);
    expect(onHome()).toBe(true);
    expect(leaveDialog()).toBeNull();
  });

  it("keeps one entry while the text is cleared and retyped at once", async () => {
    await open();
    await type("مسودة");
    const goBack = vi.spyOn(history, "back");
    fireEvent.change(box(), { target: { value: "" } });
    fireEvent.change(box(), { target: { value: "تاني" } });
    await tick();
    await type("");
    await type("تالت");
    expect(goBack).not.toHaveBeenCalled();
    expect(leaveDialog()).toBeNull();
    await type("");
    await click(S.storyClose);
    expect(onHome()).toBe(true);
    expect(leaveDialog()).toBeNull();
  });

  it("steps off a draft entry left by a reload, so one close leaves", async () => {
    history.replaceState({ idx: 0 }, "", "/");
    history.pushState({ idx: 1 }, "", "/stories/new");
    history.pushState({ idx: 1, storyDraft: "before-reload" }, "");
    __setStoriesForTest({ data: [], meta });
    render(
      <StrictMode>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Start />} />
            <Route path="/stories/new" element={<StoryCreate />} />
          </Routes>
        </BrowserRouter>
      </StrictMode>,
    );
    await tick();
    expect(history.state).toEqual({ idx: 1 });
    await click(S.storyClose);
    expect(onHome()).toBe(true);
  });

  it("arms exactly one entry under StrictMode", async () => {
    await open({ strict: true });
    const push = vi.spyOn(history, "pushState");
    await type("مسودة");
    expect(push).toHaveBeenCalledTimes(1);
    await back();
    expect(leaveDialog()).toBeInTheDocument();
    await click(S.storyLeaveDiscard);
    expect(onHome()).toBe(true);
    expect(leaveDialog()).toBeNull();
  });

  const dailyLimit = {
    error: { code: "story_daily_limit", message: "x", details: { next_post_at: "2099-01-01T00:00:00Z" } },
  };

  it("shows the upload's progress and ignores the close button while posting", async () => {
    await open();
    await type("أهلا");
    expect(screen.queryByRole("progressbar")).toBeNull();
    await click(S.storyPost);
    act(() => FakeXhr.last!.progress(1, 2));
    expect(screen.getByRole("progressbar", { name: S.storyUploading })).toHaveAttribute("aria-valuenow", "50");
    await click(S.storyClose);
    expect(leaveDialog()).toBeNull();
    expect(box().value).toBe("أهلا");
    act(() => FakeXhr.last!.respond(403, dailyLimit));
    await tick();
    expect(screen.queryByRole("progressbar")).toBeNull();
    await back();
    expect(onHome()).toBe(true);
  });

  it("stays on the page on Back while posting, and still finishes", async () => {
    await open();
    await type("أهلا");
    await click(S.storyPost);
    for (let i = 0; i < 2; i++) {
      await back();
      expect(leaveDialog()).toBeNull();
      expect(box().value).toBe("أهلا");
    }
    act(() => FakeXhr.last!.respond(201, { data: { id: 5 } }));
    await waitFor(() => expect(onHome()).toBe(true));
    expect(screen.getByRole("status")).toHaveTextContent(S.storyPosted);
  });

  it("makes room for the keyboard and keeps the frame readable", async () => {
    vi.stubGlobal("innerHeight", 800);
    const viewport = Object.assign(new EventTarget(), { height: 800, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    await open();
    await type("a".repeat(250));
    const rows = () => [
      screen.queryByRole("radiogroup"),
      screen.queryByRole("button", { name: S.listingFormAddPhoto }),
      screen.queryByText(S.storyNotice),
    ];
    const preview = () => screen.getByTestId("story-preview");
    for (const row of rows()) expect(row).toBeInTheDocument();
    expect(preview().style.minWidth).toBe("");

    viewport.height = 420;
    act(() => void viewport.dispatchEvent(new Event("resize")));
    for (const row of rows()) expect(row).toBeNull();
    expect(preview().style.minWidth).toBe("200px");
    expect(screen.getByTestId("story-counter")).toBeInTheDocument();
    expect(postButton()).toBeEnabled();

    viewport.height = 800;
    act(() => void viewport.dispatchEvent(new Event("resize")));
    for (const row of rows()) expect(row).toBeInTheDocument();
    expect(preview().style.minWidth).toBe("");
    vi.unstubAllGlobals();
  });

  it("goes back to the Home it came from after posting, adding no second one", async () => {
    localStorage.setItem("aghour.welcomeDone", "1");
    localStorage.setItem("aghour.guideSeen", "1");
    fetchSpy.mockImplementation(() => new Promise(() => {}));
    window.scrollTo = () => {};
    window.history.replaceState(null, "", import.meta.env.BASE_URL);
    __setStoriesForTest({ data: [], meta });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: S.storyYours }));
    await tick();
    expect(window.history.state.idx).toBe(1);
    await type("أهلا");
    created();
    await click(S.storyPost);
    await waitFor(() => {
      expect(window.location.pathname).toBe(import.meta.env.BASE_URL);
      expect(window.history.state.idx).toBe(0);
    });
    expect(window.history.state.storyDraft).toBeUndefined();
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
    expect(history.state.storyDraft).toBeDefined();
    await click(S.editPhoto);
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
