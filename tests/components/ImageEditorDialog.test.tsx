import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageEditorDialog } from "@/components/ImageEditorDialog";
import type { ImageEditorProps } from "@/components/ImageEditor";
import { S } from "@/lib/strings";

// Lets the delayed history push (or a queued popstate) happen.
const tick = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const EDITOR = "@/components/ImageEditor";
const BLOB = new Blob(["webp"]);
const editor = {
  default: ({ onConfirm, onCancel }: ImageEditorProps) => (
    <div>
      <button onClick={() => onConfirm(BLOB)}>save</button>
      <button onClick={onCancel}>drop</button>
    </div>
  ),
};

function open() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ImageEditorDialog
      file={new Blob(["x"])}
      shapes={["circle"]}
      maxPx={512}
      maxBytes={2_000_000}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel, ...view };
}

const WAYS_OUT: [string, () => void][] = [
  ["the cancel button", () => fireEvent.click(screen.getByRole("button", { name: S.cancel }))],
  ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
  ["the phone's back button", () => act(() => history.back())],
];

describe("ImageEditorDialog", () => {
  beforeEach(() => {
    vi.resetModules();
    history.replaceState({ page: 1 }, "");
  });

  afterEach(async () => {
    cleanup();
    await tick();
    vi.doUnmock(EDITOR);
    vi.restoreAllMocks();
  });

  describe("while the editor downloads", () => {
    it.each(WAYS_OUT)("can be left with %s", async (_name, leave) => {
      vi.doMock(EDITOR, () => new Promise<typeof editor>(() => {}));
      const { onCancel } = open();
      await tick();
      expect(screen.getByRole("status")).toHaveTextContent(S.loading);
      expect(history.state).toEqual({ page: 1, imageEditor: expect.any(String) });
      leave();
      await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
      expect(history.state).toEqual({ page: 1 });
    });
  });

  describe("when the editor can't be downloaded", () => {
    beforeEach(() => {
      vi.doMock(EDITOR, () => {
        throw new Error("offline");
      });
    });

    it.each(WAYS_OUT)("says so and can be left with %s", async (_name, leave) => {
      const { onCancel, onConfirm } = open();
      expect(await screen.findByRole("alert")).toHaveTextContent(S.errorEditorLoad);
      await tick();
      expect(onCancel).not.toHaveBeenCalled();
      leave();
      await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
      expect(onConfirm).not.toHaveBeenCalled();
      expect(history.state).toEqual({ page: 1 });
    });

    it("downloads it again the next time it opens", async () => {
      const { unmount } = open();
      await screen.findByRole("alert");
      unmount();
      await tick();
      vi.resetModules();
      vi.doMock(EDITOR, () => editor);
      open();
      expect(await screen.findByText("save")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("hands over to the editor on the same history entry", async () => {
    let arrive = (_: typeof editor) => {};
    vi.doMock(EDITOR, () => new Promise<typeof editor>((resolve) => (arrive = resolve)));
    const push = vi.spyOn(history, "pushState");
    const back = vi.spyOn(history, "back");
    const { onConfirm, onCancel } = open();
    await tick();
    arrive(editor);
    const save = await screen.findByText("save");
    await tick();
    expect(push).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(BLOB));
    expect(back).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(history.state).toEqual({ page: 1 });
  });

  it("cancels when that comes right after the picture is ready", async () => {
    vi.doMock(EDITOR, () => editor);
    const { onConfirm, onCancel } = open();
    const save = await screen.findByText("save");
    await tick();
    // Both before the history entry is gone.
    fireEvent.click(save);
    fireEvent.click(screen.getByText("drop"));
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
