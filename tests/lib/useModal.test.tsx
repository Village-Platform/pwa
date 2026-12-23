import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useModal } from "@/lib/useModal";

function Panel({ name }: { name: string }) {
  const ref = useModal();
  return (
    <div ref={ref} tabIndex={-1}>
      <button>{name}</button>
    </div>
  );
}

describe("useModal with one overlay over another", () => {
  it("brings stray focus back to the top one only", () => {
    const { rerender } = render(<Panel name="under" />);
    rerender(
      <>
        <Panel name="under" />
        <Panel name="over" />
      </>,
    );
    screen.getByRole("button", { name: "over" }).blur();
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(screen.getByRole("button", { name: "over" })).toHaveFocus();
  });

  it("leaves the top one's focus alone", () => {
    const { rerender } = render(<Panel name="under" />);
    rerender(
      <>
        <Panel name="under" />
        <Panel name="over" />
      </>,
    );
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(screen.getByRole("button", { name: "over" })).toHaveFocus();
  });
});
