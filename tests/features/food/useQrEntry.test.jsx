import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { track } from "@/lib/analytics";
import { useQrEntry } from "@/features/food/useQrEntry";
import { openAt, setFood } from "./fixtures";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

function Screen() {
  useQrEntry();
  const { pathname, search, hash, state } = useLocation();
  return (
    <>
      <p data-testid="address">{pathname + search + hash}</p>
      <p data-testid="state">{JSON.stringify(state)}</p>
    </>
  );
}

const open = (entry, Wrapper = ({ children }) => children) =>
  render(
    <Wrapper>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="*" element={<Screen />} />
        </Routes>
      </MemoryRouter>
    </Wrapper>,
  );
const address = () => screen.getByTestId("address").textContent;

beforeEach(() =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {})),
  ),
);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useQrEntry", () => {
  it.each([
    ["/food/restaurants/pizza?src=qr", "/food/restaurants/pizza"],
    ["/food?src=qr", "/food"],
    ["/food?src=qr&x=1", "/food?x=1"],
    ["/food?src=qr#menu", "/food#menu"],
  ])("counts %s once and drops the mark", (entry, clean) => {
    open(entry);
    expect(track.mock.calls).toEqual([["food_opened", { entry: "qr" }]]);
    expect(address()).toBe(clean);
  });

  it("keeps the history state", () => {
    open({ pathname: "/food", search: "?src=qr", state: { fromMenu: "pizza" } });
    expect(address()).toBe("/food");
    expect(screen.getByTestId("state").textContent).toBe('{"fromMenu":"pizza"}');
  });

  it.each(["/food", "/food?src=other"])("leaves %s alone", (entry) => {
    open(entry);
    expect(track).not.toHaveBeenCalled();
    expect(address()).toBe(entry);
  });

  it("counts once when React runs effects twice", () => {
    open("/food?src=qr", StrictMode);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it.each(["/food?src=qr", "/food/restaurants/pizza?src=qr"])("runs on the real screen at %s", (entry) => {
    setFood();
    openAt(entry);
    expect(track.mock.calls).toEqual([["food_opened", { entry: "qr" }]]);
  });
});
