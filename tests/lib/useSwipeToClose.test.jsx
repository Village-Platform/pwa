import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Modal } from "@/components/ui.jsx";
import { SWIPE_CLOSE_DISTANCE } from "@/lib/useSwipeToClose";

const touch = (y) => ({ touches: [{ clientY: y }] });

function swipe(el, from, to, { ms = 400 } = {}) {
  const t0 = performance.now();
  fireEvent.touchStart(el, { ...touch(from), timeStamp: t0 });
  fireEvent.touchMove(el, { ...touch(from + 10), timeStamp: t0 + ms / 2 });
  fireEvent.touchMove(el, { ...touch(to), timeStamp: t0 + ms });
  fireEvent.touchEnd(el, { touches: [], timeStamp: t0 + ms });
}

function Sheet({ onClose, sheet = true }) {
  return (
    <Modal sheet={sheet} title="ورقة" onClose={onClose}>
      <p>المحتوى</p>
      <input aria-label="field" />
    </Modal>
  );
}

describe("Modal sheet", () => {
  it("draws the drag handle and no close button, and keeps its accessible name", () => {
    render(<Sheet onClose={() => {}} />);
    expect(screen.getByRole("dialog", { name: "ورقة" })).toBeInTheDocument();
    expect(screen.getByTestId("sheet-handle")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("a centred dialog has no handle", () => {
    render(<Sheet sheet={false} onClose={() => {}} />);
    expect(screen.queryByTestId("sheet-handle")).toBeNull();
  });

  it("closes with Escape and with a tap on the backdrop, not a tap inside", () => {
    const onClose = vi.fn();
    render(<Sheet onClose={onClose} />);
    fireEvent.click(screen.getByText("المحتوى"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("dialog").parentElement);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("useSwipeToClose", () => {
  it("closes after a pull down past the threshold", () => {
    const onClose = vi.fn();
    render(<Sheet onClose={onClose} />);
    swipe(screen.getByText("المحتوى"), 100, 100 + SWIPE_CLOSE_DISTANCE + 20);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("follows the finger, then springs back from a short pull", () => {
    const onClose = vi.fn();
    render(<Sheet onClose={onClose} />);
    const panel = screen.getByRole("dialog");
    const t0 = performance.now();
    fireEvent.touchStart(panel, { ...touch(100), timeStamp: t0 });
    // Under the flick distance too: jsdom stamps events with its own clock, so speed can't be staged.
    fireEvent.touchMove(panel, { ...touch(120), timeStamp: t0 + 300 });
    expect(panel.style.transform).toBe("translateY(20px)");
    fireEvent.touchEnd(panel, { touches: [], timeStamp: t0 + 600 });
    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe("");
  });

  it("leaves upward drags and text fields alone", () => {
    const onClose = vi.fn();
    render(<Sheet onClose={onClose} />);
    swipe(screen.getByText("المحتوى"), 300, 50);
    swipe(screen.getByLabelText("field"), 100, 400);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not drag while the sheet's content is scrolled down", () => {
    const onClose = vi.fn();
    render(<Sheet onClose={onClose} />);
    const panel = screen.getByRole("dialog");
    panel.scrollTop = 50;
    swipe(screen.getByText("المحتوى"), 100, 400);
    expect(onClose).not.toHaveBeenCalled();
  });
});
