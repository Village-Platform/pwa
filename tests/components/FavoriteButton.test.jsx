import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import FavoriteButton from "@/components/FavoriteButton";
import ToastHost from "@/components/Toast.jsx";
import { FirmRow } from "@/components/ui.jsx";
import { engagement } from "@/lib/engagement";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, sent, testUser } from "../helpers";

function LoginProbe() {
  const { state } = useLocation();
  return <p data-testid="login">{state?.from}</p>;
}

const renderAt = (ui) =>
  render(
    <MemoryRouter initialEntries={["/explore?q=x"]}>
      <ToastHost />
      <Routes>
        <Route path="/explore" element={ui} />
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  engagement.reset();
});

describe("FavoriteButton", () => {
  it("asks a guest to sign in and comes back here", async () => {
    session.clear();
    const spy = vi.spyOn(globalThis, "fetch");
    renderAt(<FavoriteButton kind="firm" id={9} />);
    fireEvent.click(screen.getByRole("button", { name: S.favoriteAdd }));
    expect(await screen.findByText(S.loginToSave)).toBeInTheDocument();
    expect(screen.getByTestId("login")).toHaveTextContent("/explore?q=x");
    expect(spy).not.toHaveBeenCalled();
  });

  it("saves for a user and flips at once", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: { firm_id: 9, is_favorite: true } }));
    renderAt(<FavoriteButton kind="firm" id={9} server={false} />);
    fireEvent.click(screen.getByRole("button", { name: S.favoriteAdd }));
    const heart = screen.getByRole("button", { name: S.favoriteRemove });
    expect(heart).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    expect(sent(spy).init.method).toBe("POST");
    expect(sent(spy).url.pathname).toMatch(/\/firms\/9\/favorite$/);
  });

  it("unsaves a saved firm, and toasts and rolls back when that fails", async () => {
    session.signIn({ token: "t", user: testUser() });
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(429, { error: { code: "rate_limited", message: "طلبات كثيرة" } }));
    renderAt(<FavoriteButton kind="firm" id={9} server />);
    fireEvent.click(screen.getByRole("button", { name: S.favoriteRemove }));
    expect(screen.getByRole("button", { name: S.favoriteAdd })).toHaveAttribute("aria-pressed", "false");
    expect(await screen.findByText("طلبات كثيرة")).toBeInTheDocument();
    expect(sent(spy).init.method).toBe("DELETE");
    expect(screen.getByRole("button", { name: S.favoriteRemove })).toHaveAttribute("aria-pressed", "true");
  });

  it("updates every heart of the same firm and does not open the row", async () => {
    session.signIn({ token: "t", user: testUser() });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: { is_favorite: true } }));
    const open = vi.fn();
    const firm = { id: 9, name: "صيدلية", address: null, category: { id: 2, name: "صيدليات" } };
    renderAt(
      <>
        <FirmRow firm={firm} favorite onClick={open} />
        <FavoriteButton kind="firm" id={9} overPhoto />
      </>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: S.favoriteAdd })[0]);
    expect(screen.getAllByRole("button", { name: S.favoriteRemove })).toHaveLength(2);
    expect(open).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(engagement.get().favorites.get("firm:9")).toBe(true));
  });
});
