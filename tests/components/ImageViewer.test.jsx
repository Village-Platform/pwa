import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ImageViewer from "@/components/ImageViewer.jsx";
import { S } from "@/lib/strings";

describe("ImageViewer", () => {
  it("shows one picture without a counter and closes with ✕ or Escape", () => {
    const onClose = vi.fn();
    render(<ImageViewer urls={["/rails/a.webp"]} onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: S.viewPhoto });
    expect(dialog.querySelectorAll("img")).toHaveLength(1);
    expect(screen.queryByText(S.imageCounter(1, 1))).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("counts pictures from the start index", () => {
    render(<ImageViewer urls={["/a", "/b", "/c"]} start={1} onClose={() => {}} />);
    expect(screen.getByText(S.imageCounter(2, 3))).toBeInTheDocument();
  });
});
