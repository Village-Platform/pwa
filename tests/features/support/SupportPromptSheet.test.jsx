import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SupportPromptHost } from "@/features/support/SupportPromptSheet.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { track } from "@/lib/analytics";
import { __resetSupportPromptForTest, recordPositive, recordSession } from "@/lib/supportPrompt";
import { S } from "@/lib/strings";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

const SUPPORT = { instapay: "village@instapay", instapay_link: null, vodafone_cash: null, message: null };

const open = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<SupportPromptHost />} />
        <Route path="/support" element={<p>support screen</p>} />
      </Routes>
    </MemoryRouter>,
  );

const goodMoment = () => {
  for (let i = 0; i < 3; i++) recordSession();
  act(() => recordPositive());
};

describe("SupportPromptHost", () => {
  beforeEach(() => {
    __resetSupportPromptForTest();
    vi.mocked(track).mockClear();
  });

  it("shows after a good moment, counts it shown, and opens support", () => {
    __setAppConfigForTest({ features: {}, support: SUPPORT });
    open();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    goodMoment();
    expect(screen.getByRole("dialog", { name: S.supportPromptTitle })).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("support_prompt", { placement: "sheet", action: "shown" });
    expect(JSON.parse(localStorage.getItem("aghour.supportPrompt")).lastShownMs).toEqual(expect.any(Number));

    fireEvent.click(screen.getByRole("button", { name: S.supportPromptAction }));
    expect(track).toHaveBeenCalledWith("support_prompt", { placement: "sheet", action: "open" });
    expect(screen.getByText("support screen")).toBeInTheDocument();
  });

  it("closes with «مش دلوقتي»", () => {
    __setAppConfigForTest({ features: {}, support: SUPPORT });
    open();
    goodMoment();
    fireEvent.click(screen.getByRole("button", { name: S.supportPromptLater }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("support_prompt", { placement: "sheet", action: "close" });
  });

  it("stays quiet while support is off, and on the login screen", () => {
    __setAppConfigForTest({ features: {} });
    const view = open();
    goodMoment();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    view.unmount();

    __setAppConfigForTest({ features: {}, support: SUPPORT });
    open("/login");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
