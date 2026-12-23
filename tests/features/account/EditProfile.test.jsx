import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import EditProfile from "@/features/account/EditProfile.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";

const json = (status, body) => new Response(JSON.stringify(body), { status });
const USER = { id: 1, name: "Ali", phone: "01012345678", email: "a@x.com" };

beforeEach(() => {
  session.signIn({ token: "t", user: USER });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = () =>
  render(
    <MemoryRouter>
      <EditProfile />
    </MemoryRouter>,
  );
const field = (label) => screen.getByLabelText(label, { exact: false });
const save = () => fireEvent.click(screen.getByRole("button", { name: S.save }));

describe("EditProfile", () => {
  it("saves a name change without asking for the password, and updates the session", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: { ...USER, name: "Omar" } }));
    open();
    expect(screen.queryByLabelText(S.currentPassword)).not.toBeInTheDocument();
    fireEvent.change(field(S.name), { target: { value: "Omar" } });
    save();
    await waitFor(() => expect(session.get().user.name).toBe("Omar"));
    expect(JSON.parse(spy.mock.calls.at(-1)[1].body).user).toEqual({
      name: "Omar",
      phone: "01012345678",
      email: "a@x.com",
    });
  });

  it("asks for the current password when the phone changes, and sends it", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: { ...USER, phone: "01099999999" } }));
    open();
    fireEvent.change(field(S.phoneNumber), { target: { value: "01099999999" } });
    save();
    expect(screen.getByText(S.errorPasswordRequired)).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(S.currentPassword, { exact: false }), { target: { value: "secret123" } });
    save();
    await waitFor(() => expect(session.get().user.phone).toBe("01099999999"));
    expect(JSON.parse(spy.mock.calls.at(-1)[1].body).user.current_password).toBe("secret123");
  });

  it("clears the email when it is emptied", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: { ...USER, email: null } }));
    open();
    fireEvent.change(field(S.emailOptional), { target: { value: "" } });
    save();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(JSON.parse(spy.mock.calls.at(-1)[1].body).user.email).toBeNull();
  });

  it("shows the server's message when the phone is taken", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(422, { error: { code: "phone_taken", message: "الرقم مستخدم" } }),
    );
    open();
    fireEvent.change(field(S.name), { target: { value: "Omar" } });
    save();
    expect(await screen.findByText("الرقم مستخدم")).toBeInTheDocument();
    expect(session.get().user.name).toBe("Ali");
  });
});

describe("EditProfile picture", () => {
  const PHOTO = "/rails/active_storage/blobs/proxy/abc/avatar.webp";

  /** Decoding and drawing work (jsdom has no canvas): the browser hands back a WebP. */
  function stubImages() {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 1200, height: 800, close() {} })),
    );
    const ctx = { scale() {}, translate() {}, rotate() {}, drawImage() {} };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb, type) => cb(new Blob(["img"], { type })));
  }
  const pick = () =>
    fireEvent.change(screen.getByLabelText(S.changePhoto, { selector: "input" }), {
      target: { files: [new File(["x"], "me.heic", { type: "image/heic" })] },
    });

  it("crops a picked picture, uploads it as the avatar part and stores the new avatar_url", async () => {
    stubImages();
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: { ...USER, avatar_url: PHOTO } }));
    open();
    expect(screen.queryByRole("button", { name: S.removePhoto })).not.toBeInTheDocument();
    pick();
    const dialog = await screen.findByRole("dialog", { name: S.cropPhoto });
    // A round frame only: no other shapes to choose.
    expect(screen.queryByRole("group", { name: S.cropShape })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: S.confirm })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: S.rotate }));
    fireEvent.click(screen.getByRole("button", { name: S.confirm }));

    await waitFor(() => expect(session.get().user.avatar_url).toBe(PHOTO));
    expect(dialog).not.toBeInTheDocument();
    const [url, init] = spy.mock.calls.at(-1);
    expect(String(url)).toMatch(/\/me\/avatar$/);
    expect(init.method).toBe("PUT");
    const part = init.body.get("avatar");
    expect(part.type).toBe("image/webp");
    expect(part.name).toBe("avatar.webp");
    // The new picture shows, and can be opened full screen or removed.
    fireEvent.click(screen.getByRole("button", { name: S.viewPhoto }));
    expect(screen.getByRole("dialog", { name: S.viewPhoto })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("does not upload when the editor is cancelled", async () => {
    stubImages();
    const spy = vi.spyOn(globalThis, "fetch");
    open();
    pick();
    await screen.findByRole("dialog", { name: S.cropPhoto });
    fireEvent.click(screen.getByRole("button", { name: S.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(spy).not.toHaveBeenCalled();
  });

  it("says so when the file is not a picture it can read", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("bad")));
    const spy = vi.spyOn(globalThis, "fetch");
    open();
    pick();
    expect(await screen.findByText(S.errorImageUnreadable)).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    // Left open, its history.back() would land in a later test and close the editor there.
    fireEvent.click(screen.getByRole("button", { name: S.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("removes the picture with DELETE me/avatar", async () => {
    session.setUser({ ...USER, avatar_url: PHOTO });
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(200, { data: { ...USER, avatar_url: null } }));
    open();
    fireEvent.click(screen.getByRole("button", { name: S.removePhoto }));
    await waitFor(() => expect(session.get().user.avatar_url).toBeNull());
    const [url, init] = spy.mock.calls.at(-1);
    expect(String(url)).toMatch(/\/me\/avatar$/);
    expect(init.method).toBe("DELETE");
    expect(screen.queryByRole("button", { name: S.removePhoto })).not.toBeInTheDocument();
  });

  it("shows the server's message when the upload is refused", async () => {
    stubImages();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(422, { error: { code: "validation_failed", message: "الصورة أكبر من 2MB" } }),
    );
    open();
    pick();
    await screen.findByRole("dialog", { name: S.cropPhoto });
    await waitFor(() => expect(screen.getByRole("button", { name: S.confirm })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: S.confirm }));
    expect(await screen.findByText("الصورة أكبر من 2MB")).toBeInTheDocument();
    expect(session.get().user.avatar_url).toBeUndefined();
  });
});
