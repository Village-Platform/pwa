import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PostImages from "@/components/engagement/PostImages.jsx";
import ExpandableText from "@/components/engagement/ExpandableText.jsx";
import { S } from "@/lib/strings";

const photos = (n) => Array.from({ length: n }, (_, i) => ({ id: i, url: `/p/${i}.jpg` }));

describe("PostImages", () => {
  it("draws nothing without photos", () => {
    const { container } = render(<PostImages attachments={[]} onOpen={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows one, two, or three with «+N» for the rest, and opens the tapped one", () => {
    const onOpen = vi.fn();
    const { rerender } = render(<PostImages attachments={photos(1)} onOpen={onOpen} />);
    expect(screen.getAllByRole("button", { name: S.viewPhoto })).toHaveLength(1);
    rerender(<PostImages attachments={photos(2)} onOpen={onOpen} />);
    expect(screen.getAllByRole("button", { name: S.viewPhoto })).toHaveLength(2);
    rerender(<PostImages attachments={photos(5)} onOpen={onOpen} />);
    const cells = screen.getAllByRole("button", { name: S.viewPhoto });
    expect(cells).toHaveLength(3);
    expect(screen.getByText("+2")).toBeInTheDocument();
    fireEvent.click(cells[2]);
    expect(onOpen).toHaveBeenCalledWith(2);
  });
});

describe("ExpandableText", () => {
  it("has no «عرض المزيد» when the text fits", () => {
    render(<ExpandableText text="سطر واحد" />);
    expect(screen.queryByRole("button", { name: S.showMore })).toBeNull();
  });

  it("folds long text and unfolds it", () => {
    const sh = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(200);
    const ch = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(96);
    render(<ExpandableText text={"سطر\n".repeat(10)} />);
    fireEvent.click(screen.getByRole("button", { name: S.showMore }));
    expect(screen.getByRole("button", { name: S.showLess })).toHaveAttribute("aria-expanded", "true");
    sh.mockRestore();
    ch.mockRestore();
  });
});
