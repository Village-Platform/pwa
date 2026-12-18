import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { RegisterSWOptions } from "vite-plugin-pwa/types";

let options: RegisterSWOptions = {};
const updateSW = vi.fn(() => Promise.resolve());
vi.mock("virtual:pwa-register", () => ({
  registerSW: vi.fn((o: RegisterSWOptions) => {
    options = o;
    return updateSW;
  }),
}));
const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

const { CHECK_EVERY_MS, startSwUpdates } = await import("@/lib/swUpdate");
const { default: UpdateReadyBar } = await import("@/components/UpdateReadyBar.jsx");
const { S } = await import("@/lib/strings");

const reg = { update: vi.fn(() => Promise.resolve()) };
const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  startSwUpdates();
  options.onRegisteredSW?.("/sw.js", reg as unknown as ServiceWorkerRegistration);
});
afterAll(() => vi.useRealTimers());
beforeEach(() => reg.update.mockClear());

describe("service-worker update checks", () => {
  it("registers at once, in prompt mode (no reload by itself)", () => {
    expect(options.immediate).toBe(true);
    expect(options.onNeedRefresh).toBeTypeOf("function");
  });

  it("checks on return to the front only when the last check is over an hour old", () => {
    vi.advanceTimersByTime(CHECK_EVERY_MS / 2); // 30 min: interval not due yet
    setVisibility("hidden");
    setVisibility("visible");
    expect(reg.update).not.toHaveBeenCalled();

    // Back after a long time in the background (timers paused, e.g. iOS): the clock moved on.
    vi.setSystemTime(Date.now() + CHECK_EVERY_MS);
    setVisibility("hidden");
    expect(reg.update).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(reg.update).toHaveBeenCalledTimes(1);
  });

  it("checks every hour while the app is open", () => {
    vi.advanceTimersByTime(CHECK_EVERY_MS);
    expect(reg.update).toHaveBeenCalledTimes(1);
    setVisibility("hidden");
    vi.advanceTimersByTime(CHECK_EVERY_MS);
    expect(reg.update).toHaveBeenCalledTimes(1);
    setVisibility("visible");
  });
});

describe("UpdateReadyBar", () => {
  it("shows nothing until a new build is waiting, then updates on tap", () => {
    render(<UpdateReadyBar />);
    expect(screen.queryByText(S.updateReady)).not.toBeInTheDocument();

    act(() => options.onNeedRefresh?.());
    expect(screen.getByText(S.updateReady)).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("update_offered", { type: "flexible" });

    fireEvent.click(screen.getByRole("button", { name: S.updateRestart }));
    expect(updateSW).toHaveBeenCalledWith(true);
  });

  it("reports the offer only the first time it shows", () => {
    track.mockClear();
    render(<UpdateReadyBar aboveTabs />);
    expect(screen.getByText(S.updateReady)).toBeInTheDocument();
    expect(track).not.toHaveBeenCalled();
  });
});
