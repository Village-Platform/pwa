import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoryFrame } from "@/components/stories/StoryFrame";
import { S } from "../../../src/lib/strings";
import { assetUrl } from "@/api/client";

// jsdom has no layout and no ResizeObserver: the sizes are driven by hand here.
let resize: () => void = () => {};
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const frame = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe("StoryFrame", () => {
  it("draws a text story over its gradient and settles at once", () => {
    const settled = vi.fn();
    const { container } = render(<StoryFrame text=" مرحبا " background="blue" onImageSettled={settled} />);
    expect(screen.getByText("مرحبا")).toHaveAttribute("dir", "auto");
    expect(frame(container).style.background).toBe("linear-gradient(rgb(59, 130, 246), rgb(30, 58, 138))");
    expect(container.querySelector("img")).toBeNull();
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("draws an unknown background green", () => {
    const { container } = render(<StoryFrame text="x" background="neon" />);
    expect(frame(container).style.background).toBe("linear-gradient(rgb(46, 158, 107), rgb(20, 97, 63))");
  });

  it.each(["load", "error"] as const)("settles an image story on %s only", (event) => {
    const settled = vi.fn();
    const { container } = render(
      <StoryFrame text="x" background="green" image="/files/a.jpg" onImageSettled={settled} />,
    );
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", assetUrl("/files/a.jpg"));
    expect(settled).not.toHaveBeenCalled();
    fireEvent[event](img);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("draws a picture without text bare, and names it for screen readers", () => {
    const { container, rerender } = render(<StoryFrame text=" " background="green" image="/files/a.jpg" />);
    expect(screen.getByRole("img", { name: S.storyPhotoOnly })).toBeInTheDocument();
    expect(container.querySelector(".bg-linear-to-b")).toBeNull();
    rerender(<StoryFrame text="x" background="green" image="/files/a.jpg" />);
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
    expect(container.querySelector(".bg-linear-to-b")).not.toBeNull();
  });

  it("shows the whole picture over a blurred copy of it, which goes if it fails", () => {
    const { container } = render(<StoryFrame text="" background="green" image="/files/a.jpg" />);
    const img = container.querySelector("img")!;
    expect(img).toHaveClass("object-contain");
    expect(screen.getByTestId("story-backdrop").style.backgroundImage).toContain("/files/a.jpg");
    fireEvent.error(img);
    expect(screen.queryByTestId("story-backdrop")).toBeNull();
  });

  it("shows a picked Blob and frees its URL", () => {
    const revoke = vi.fn();
    URL.createObjectURL = vi.fn(() => "blob:picked");
    URL.revokeObjectURL = revoke;
    const { container, unmount } = render(<StoryFrame text="x" background="green" image={new Blob(["x"])} />);
    expect(container.querySelector("img")).toHaveAttribute("src", "blob:picked");
    unmount();
    expect(revoke).toHaveBeenCalledWith("blob:picked");
  });

  it("sizes from the frame width and shrinks text that does not fit", () => {
    let width = 400;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    // The text is as tall as ten of its lines' font size: it fits 100px only at 25px or less.
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return parseFloat(this.style.fontSize) * 4;
    });
    render(<StoryFrame text="x" background="green" />);
    const text = screen.getByText("x");
    // 0.075 × 400 = 30px, ×0.9 while taller than 100px: 30 → 27 → 24.3.
    expect(parseFloat(text.style.fontSize)).toBeCloseTo(24.3);
    width = 200;
    act(() => resize());
    expect(parseFloat(text.style.fontSize)).toBeCloseTo(15);
  });

  it("stops at the floor size when the text never fits", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(1000);
    render(<StoryFrame text="x" background="green" />);
    expect(parseFloat(screen.getByText("x").style.fontSize)).toBeCloseTo(0.034 * 400);
  });
});
