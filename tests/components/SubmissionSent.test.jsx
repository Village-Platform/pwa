import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import SubmissionSent from "@/components/SubmissionSent.jsx";
import { S } from "@/lib/strings";

const open = (props = {}) =>
  render(
    <MemoryRouter initialEntries={["/form"]}>
      <Routes>
        <Route
          path="/form"
          element={
            <SubmissionSent
              title={S.firmSentTitle}
              body={S.firmSentBody(S.submissionPending)}
              highlight={S.submissionPending}
              primaryLabel={S.firmSentView}
              onPrimary={vi.fn()}
              secondaryLabel={S.firmSentAddAnother}
              onSecondary={vi.fn()}
              onClose={vi.fn()}
              {...props}
            />
          }
        />
        <Route path="/" element={<p>home page</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("SubmissionSent", () => {
  it("shows the title and paints the pending words gold", () => {
    open();
    expect(screen.getByRole("heading", { name: S.firmSentTitle })).toBeInTheDocument();
    expect(screen.getByText(S.submissionPending)).toHaveClass("text-goldInk", "font-bold");
  });

  it("wires every way out", () => {
    const onPrimary = vi.fn();
    const onSecondary = vi.fn();
    const onClose = vi.fn();
    open({ onPrimary, onSecondary, onClose });
    fireEvent.click(screen.getByRole("button", { name: S.firmSentView }));
    fireEvent.click(screen.getByRole("button", { name: S.firmSentAddAnother }));
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    expect(onPrimary).toHaveBeenCalled();
    expect(onSecondary).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: S.backToHome }));
    expect(screen.getByText("home page")).toBeInTheDocument();
  });
});
