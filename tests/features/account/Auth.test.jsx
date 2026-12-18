import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Login, Register } from "@/features/account/Auth.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";

const json = (status, body) => new Response(JSON.stringify(body), { status });

const open = () =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/login", state: { from: "/my-firms" } }]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/my-firms" element={<p>my firms</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("Login", () => {
  beforeEach(() => {
    session.clear();
    vi.restoreAllMocks();
  });

  const fill = (phone, password) => {
    const [p, pw] = screen.getAllByLabelText(/./, { selector: "input" });
    fireEvent.change(p, { target: { value: phone } });
    fireEvent.change(pw, { target: { value: password } });
    fireEvent.click(screen.getByRole("button", { name: S.login }));
  };

  it("validates before calling the server", () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    open();
    fill("123", "");
    expect(screen.getByText(S.errorPhoneInvalid)).toBeInTheDocument();
    expect(screen.getByText(S.errorPasswordRequired)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signs in and returns to the screen that asked for it", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: { token: "t1", user: { id: 5 } } }));
    open();
    fill("01012345678", "secret123");
    expect(await screen.findByText("my firms")).toBeInTheDocument();
    expect(session.get().user).toEqual({ id: 5 });
  });

  it("shows the server's message for wrong credentials", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(401, { error: { code: "invalid_credentials", message: "بيانات الدخول غير صحيحة" } }),
    );
    open();
    fill("01012345678", "wrong");
    await waitFor(() => expect(screen.getByText("بيانات الدخول غير صحيحة")).toBeInTheDocument());
    expect(session.get().user).toBeNull();
  });
});

describe("Login layout", () => {
  it("has no title bar, only a back button, then the heading", () => {
    open();
    expect(screen.getByRole("button", { name: S.back })).toBeInTheDocument();
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([S.loginTitle]);
    expect(screen.getByLabelText(S.phoneNumber)).toHaveAttribute("placeholder", S.phonePlaceholder);
  });

  it("shows and hides the password with Android's text button", () => {
    open();
    const field = screen.getByLabelText(S.password);
    expect(field).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: S.showPassword }));
    expect(field).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: S.hidePassword }));
    expect(field).toHaveAttribute("type", "password");
  });
});

describe("Register", () => {
  beforeEach(() => {
    session.clear();
    vi.restoreAllMocks();
  });

  const openRegister = () =>
    render(
      <MemoryRouter initialEntries={["/register"]}>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/account" element={<p>account</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it("lays the fields out in Android's order", () => {
    openRegister();
    const labels = [...document.querySelectorAll("label")].map((l) => l.textContent);
    expect(labels).toEqual([
      S.firstName,
      S.lastName,
      S.emailOptional,
      S.phoneNumber,
      S.password,
      S.passwordConfirmation,
    ]);
    expect(screen.getByLabelText(S.password)).toHaveAttribute("placeholder", S.errorPasswordShort);
  });

  it("asks for the first name only, and sends one joined name", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(201, { data: { token: "t1", user: { id: 5 } } }));
    openRegister();
    fireEvent.click(screen.getByRole("button", { name: S.createAccount }));
    expect(screen.getByText(S.errorNameRequired)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(S.firstName), { target: { value: " أحمد " } });
    fireEvent.change(screen.getByLabelText(S.lastName), { target: { value: "محمد" } });
    fireEvent.change(screen.getByLabelText(S.phoneNumber), { target: { value: "٠١٠١٢٣٤٥٦٧٨" } });
    fireEvent.change(screen.getByLabelText(S.password), { target: { value: "secret123" } });
    fireEvent.change(screen.getByLabelText(S.passwordConfirmation), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: S.createAccount }));
    expect(await screen.findByText("account")).toBeInTheDocument();
    const user = JSON.parse(fetchMock.mock.calls[0][1].body).user;
    expect(user).toMatchObject({ name: "أحمد محمد", phone: "01012345678" });
    expect(user).not.toHaveProperty("firstName");
  });
});
