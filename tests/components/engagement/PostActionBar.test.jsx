import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import PostActionBar, { LONG_PRESS_MS } from "@/components/engagement/PostActionBar";
import EngagementCounts from "@/components/engagement/EngagementCounts";
import { S } from "@/lib/strings";

afterEach(() => vi.useRealTimers());

describe("PostActionBar", () => {
  it("likes with a tap when there is no reaction", () => {
    const onReact = vi.fn();
    render(<PostActionBar onReact={onReact} onComment={() => {}} onShare={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: S.reactLike }));
    expect(onReact).toHaveBeenCalledWith("like");
  });

  it("shows the user's reaction and removes it with a tap", () => {
    const onReact = vi.fn();
    render(<PostActionBar myReaction="love" onReact={onReact} onShare={() => {}} />);
    const cell = screen.getByRole("button", { name: S.reactLove });
    expect(cell).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(cell);
    expect(onReact).toHaveBeenCalledWith(null);
  });

  it("opens the picker on a long press, without liking", () => {
    vi.useFakeTimers();
    const onReact = vi.fn();
    render(<PostActionBar onReact={onReact} onShare={() => {}} />);
    const cell = screen.getByRole("button", { name: S.reactLike });
    fireEvent.pointerDown(cell, { button: 0, clientX: 5, clientY: 5 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(cell);
    fireEvent.click(cell);
    expect(onReact).not.toHaveBeenCalled();
    expect(screen.getAllByRole("menuitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("menuitem", { name: S.reactPray }));
    expect(onReact).toHaveBeenCalledWith("pray");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("does not open the picker when the finger moves away", () => {
    vi.useFakeTimers();
    render(<PostActionBar onReact={() => {}} onShare={() => {}} />);
    const cell = screen.getByRole("button", { name: S.reactLike });
    fireEvent.pointerDown(cell, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(cell, { clientX: 5, clientY: 40 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens the picker on a right click and closes it with Escape", () => {
    render(<PostActionBar onReact={() => {}} onShare={() => {}} />);
    fireEvent.contextMenu(screen.getByRole("button", { name: S.reactLike }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("leaves out the cells without a callback; share always shows", () => {
    render(<PostActionBar onShare={() => {}} />);
    expect(screen.queryByRole("button", { name: S.comment })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.reactLike })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.share })).toBeInTheDocument();
  });
});

describe("EngagementCounts", () => {
  it("shows nothing without reactions or comments", () => {
    const { container } = render(<EngagementCounts article={{ reactions_count: 0, comments_count: 0 }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the total and the comments count, which opens the comments", () => {
    const onComments = vi.fn();
    render(
      <EngagementCounts
        article={{ reactions: { like: 2, love: 1 }, reactions_count: 3, comments_count: 2 }}
        onComments={onComments}
      />,
    );
    expect(screen.getByText("٣")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "تعليقين" }));
    expect(onComments).toHaveBeenCalled();
  });

  it("makes the reaction count a button when onReactions is given", () => {
    const onReactions = vi.fn();
    render(<EngagementCounts article={{ reactions: { like: 3 }, reactions_count: 3 }} onReactions={onReactions} />);
    const count = screen.getByRole("button", { name: S.reactionsOpen(3) });
    expect(count).toHaveAttribute("type", "button");
    expect(count).toHaveTextContent("٣");
    fireEvent.click(count);
    expect(onReactions).toHaveBeenCalledTimes(1);
  });

  it("keeps the count plain without onReactions", () => {
    render(<EngagementCounts article={{ reactions: { like: 3 }, reactions_count: 3 }} />);
    expect(screen.getByText("٣")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the count in Arabic plural forms", () => {
    expect(S.reactionsOpen(1)).toBe("تفاعل واحد، اعرض مين تفاعل");
    expect(S.reactionsOpen(2)).toBe("تفاعلين، اعرض مين تفاعل");
    expect(S.reactionsOpen(3)).toBe("٣ تفاعلات، اعرض مين تفاعل");
    expect(S.reactionsOpen(11)).toBe("١١ تفاعل، اعرض مين تفاعل");
  });
});
