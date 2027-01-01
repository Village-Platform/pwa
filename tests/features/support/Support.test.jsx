import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Support from "@/features/support/Support.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { track } from "@/lib/analytics";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { testUser } from "../../helpers";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
// The screen re-reads the config on open; keep that request pending so the test's config stays.
vi.mock("@/api/endpoints", () => ({ Api: { appConfig: () => new Promise(() => {}) } }));

const SUPPORT = {
  instapay: "village@instapay",
  instapay_link: "https://ipn.eg/S/village/instapay/abc",
  vodafone_cash: "01012345678",
  message: "دعمك بيفرق",
};

const open = (support) => {
  __setAppConfigForTest(support === undefined ? null : { features: {}, support });
  return render(
    <MemoryRouter>
      <Support />
    </MemoryRouter>,
  );
};

beforeEach(() => {
  vi.mocked(track).mockClear();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn(() => Promise.resolve()) },
    configurable: true,
  });
});
afterEach(() => vi.useRealTimers());

describe("Support", () => {
  it("shows both accounts left-to-right, the message and the InstaPay link", () => {
    open(SUPPORT);
    expect(screen.getByText(S.supportHeadline)).toBeInTheDocument();
    expect(screen.getByText(SUPPORT.message)).toBeInTheDocument();
    expect(screen.getByText(SUPPORT.instapay)).toHaveAttribute("dir", "ltr");
    expect(screen.getByText(SUPPORT.vodafone_cash)).toHaveAttribute("dir", "ltr");
    const link = screen.getByRole("link", { name: S.supportOpenInstapay });
    expect(link).toHaveAttribute("href", SUPPORT.instapay_link);
    fireEvent.click(link);
    expect(track).toHaveBeenCalledWith("support_action", { method: "instapay", action: "open" });
    expect(track).toHaveBeenCalledWith("support_opened");
  });

  it("leads to the supporter plans, or a supporter to their status", () => {
    session.clear();
    const { unmount } = open(SUPPORT);
    expect(screen.getByText(S.supportOptional)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.supporter.joinAction })).toBeInTheDocument();
    unmount();
    const until = new Date(Date.now() + 86_400_000).toISOString();
    session.signIn({ token: "t", user: testUser({ supporter: { since: until, until, hidden: false } }) });
    open(SUPPORT);
    expect(screen.getByRole("button", { name: S.supporter.mineAction })).toBeInTheDocument();
    session.clear();
  });

  it("copies an account and says so for 2 seconds", () => {
    vi.useFakeTimers();
    open(SUPPORT);
    const [, vodafone] = screen.getAllByRole("button", { name: S.supportCopyAccount });
    fireEvent.click(vodafone);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(SUPPORT.vodafone_cash);
    expect(track).toHaveBeenCalledWith("support_action", { method: "vodafone_cash", action: "copy" });
    expect(screen.getByRole("button", { name: S.supportCopied })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByRole("button", { name: S.supportCopied })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: S.supportCopyAccount })).toHaveLength(2);
  });

  it("shows only the accounts that are set", () => {
    open({ instapay: " ", instapay_link: "https://ipn.eg/x", vodafone_cash: "01012345678", message: null });
    expect(screen.queryByText(S.supportInstapay)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: S.supportOpenInstapay })).not.toBeInTheDocument();
    expect(screen.getByText(S.supportVodafoneCash)).toBeInTheDocument();
  });

  it("is unavailable once the server sends no account", () => {
    open({ instapay: null, instapay_link: null, vodafone_cash: "", message: "x" });
    expect(screen.getByText(S.featureUnavailable)).toBeInTheDocument();
    expect(screen.queryByText(S.supportHeadline)).not.toBeInTheDocument();
  });

  it("waits while the config is unknown", () => {
    open(undefined);
    expect(screen.getByLabelText(S.loading)).toBeInTheDocument();
    expect(screen.queryByText(S.featureUnavailable)).not.toBeInTheDocument();
  });
});
