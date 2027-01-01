import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import FirmForm from "@/features/firms/FirmForm.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { FakeXhr } from "../../helpers";

// jsdom cannot decode or draw pictures: every picked file "decodes" to a small WebP.
vi.mock("@/lib/images", async (importOriginal) => ({
  ...(await importOriginal()),
  loadImage: vi.fn(async (file) => (file.type.startsWith("image/") ? { width: 10, height: 10, close() {} } : null)),
  encodeImage: vi.fn(async () => new Blob(["webp"], { type: "image/webp" })),
}));

// The editor itself is tested on its own; here it only shows what it was given and answers.
vi.mock("@/components/ImageEditorDialog", async () => {
  const { useState } = await import("react");
  const edited = () => new Blob(["edited"], { type: "image/webp" });
  return {
    EDITOR_SHAPES: ["free", "square"],
    ImageEditorDialog: function Editor({ file, shapes, maxPx, maxBytes, onConfirm, onCancel }) {
      // The callback from the render that opened the editor: it knows nothing of what came later.
      const [asOpened] = useState(() => onConfirm);
      return (
        <div role="dialog" aria-label="editor">
          <p>{[file.name, shapes.join("+"), maxPx, maxBytes].join(" ")}</p>
          <button type="button" onClick={() => onConfirm(edited())}>
            confirm edit
          </button>
          <button type="button" onClick={() => asOpened(edited())}>
            confirm as opened
          </button>
          <button type="button" onClick={onCancel}>
            cancel edit
          </button>
        </div>
      );
    },
  };
});

const json = (status, body) => new Response(JSON.stringify(body), { status });
const CATEGORIES = { data: [{ id: 7, name: "صيدليات", icon_url: "/categories/7/icon" }], meta: {} };

function mockApi(createResponse) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
    const path = new URL(url).pathname;
    if (path.endsWith("/auth/guest")) return json(201, { data: { token: "g" } });
    if (path.endsWith("/categories")) return json(200, CATEGORIES);
    if (path.endsWith("/firms") && init.method === "POST") return createResponse;
    throw new Error(`unexpected ${init.method} ${path}`);
  });
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/firms/new"]}>
      <Routes>
        <Route path="/firms/new" element={<FirmForm />} />
        <Route path="/firms/:id" element={<p>firm page</p>} />
        <Route path="/my-firms" element={<p>my firms page</p>} />
      </Routes>
    </MemoryRouter>,
  );

async function fillAndSave() {
  fireEvent.change(await screen.findByLabelText(new RegExp(S.firmName)), { target: { value: "صيدلية النور" } });
  fireEvent.click(await screen.findByRole("button", { name: "صيدليات" }));
  fireEvent.click(screen.getByRole("button", { name: S.save }));
}

describe("FirmForm", () => {
  beforeEach(() => {
    session.signIn({ token: "t", user: { id: 1, role: "firm_admin" } });
    vi.restoreAllMocks();
  });

  it("requires a name and a category before calling the server", async () => {
    const fetchMock = mockApi(json(201, {}));
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.save }));
    expect(screen.getByText(S.errorRequired)).toBeInTheDocument();
    expect(screen.getByText(S.errorCategoryRequired)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
  });

  it("creates the firm and opens its page", async () => {
    const fetchMock = mockApi(json(201, { data: { id: 42, status: "active" } }));
    open();
    await fillAndSave();
    expect(await screen.findByText("firm page")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, i]) => i?.method === "POST");
    expect(JSON.parse(post[1].body).firm).toMatchObject({ name: "صيدلية النور", category_id: 7, phone: null });
  });

  it("lets a supporter publish at once, and follows what the server did", async () => {
    const until = new Date(Date.now() + 86_400_000).toISOString();
    session.setUser({ id: 1, role: "user", supporter: { since: until, until, hidden: false } });
    mockApi(json(201, { data: { id: 42, status: "pending" } }));
    open();
    fireEvent.change(await screen.findByLabelText(new RegExp(S.firmName)), { target: { value: "صيدلية النور" } });
    expect(screen.getByText(S.supporter.firmNote)).toBeInTheDocument();
    expect(screen.queryByText(S.firmReviewNote)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "صيدليات" }));
    fireEvent.click(screen.getByRole("button", { name: S.supporter.publish }));
    expect(await screen.findByRole("heading", { name: S.firmSentTitle })).toBeInTheDocument();
  });

  it("offers my firms when too many firms are pending", async () => {
    mockApi(json(422, { error: { code: "too_many_pending", message: "عندك أنشطة تحت المراجعة" } }));
    open();
    await fillAndSave();
    expect(await screen.findByText("عندك أنشطة تحت المراجعة")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: S.viewMyFirms }));
    expect(await screen.findByText("my firms page")).toBeInTheDocument();
  });

  it("shows server validation errors next to the field", async () => {
    mockApi(json(422, { error: { code: "validation_failed", message: "x", details: { name: ["الاسم مستخدم"] } } }));
    open();
    await fillAndSave();
    await waitFor(() =>
      expect(screen.getByLabelText(new RegExp(S.firmName))).toHaveAccessibleDescription("الاسم مستخدم"),
    );
  });

  it("shows a server error on a field that used to fail silently", async () => {
    mockApi(
      json(422, {
        error: { code: "validation_failed", message: "تحقّق من البيانات", details: { phone: ["رقم غير صالح"] } },
      }),
    );
    open();
    fireEvent.change(await screen.findByLabelText(new RegExp(S.firmName)), { target: { value: "صيدلية" } });
    fireEvent.click(await screen.findByRole("button", { name: "صيدليات" }));
    fireEvent.change(screen.getByLabelText(new RegExp(`^${S.phone}`)), { target: { value: "0101" } });
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    await waitFor(() =>
      expect(screen.getByLabelText(new RegExp(`^${S.phone}`))).toHaveAccessibleDescription("رقم غير صالح"),
    );
    expect(screen.getByText("تحقّق من البيانات")).toBeInTheDocument();
  });

  it("refuses coordinates out of range before calling the server", async () => {
    const fetchMock = mockApi(json(201, {}));
    open();
    fireEvent.change(await screen.findByLabelText(new RegExp(S.firmName)), { target: { value: "صيدلية" } });
    fireEvent.click(await screen.findByRole("button", { name: "صيدليات" }));
    fireEvent.click(screen.getByRole("button", { name: S.manualCoordinates }));
    fireEvent.change(screen.getByLabelText(new RegExp(`^${S.latitude}`)), { target: { value: "200" } });
    fireEvent.change(screen.getByLabelText(new RegExp(`^${S.longitude}`)), { target: { value: "31" } });
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    expect(screen.getByText(S.errorCoordinates)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
  });

  it("shows the sent screen for a new firm waiting for review", async () => {
    mockApi(json(201, { data: { id: 42, status: "pending" } }));
    open();
    await fillAndSave();
    expect(await screen.findByRole("heading", { name: S.firmSentTitle })).toBeInTheDocument();
    expect(screen.getByText(S.submissionPending)).toHaveClass("text-goldInk");
    fireEvent.click(screen.getByRole("button", { name: S.firmSentView }));
    expect(await screen.findByText("firm page")).toBeInTheDocument();
  });

  it("starts an empty form from the sent screen", async () => {
    mockApi(json(201, { data: { id: 42, status: "pending" } }));
    open();
    await fillAndSave();
    fireEvent.click(await screen.findByRole("button", { name: S.firmSentAddAnother }));
    expect(await screen.findByLabelText(new RegExp(S.firmName))).toHaveValue("");
  });
});

describe("FirmForm images", () => {
  beforeEach(() => {
    session.signIn({ token: "t", user: { id: 1, role: "firm_admin" } });
    vi.restoreAllMocks();
    FakeXhr.install();
    let previews = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++previews}`);
    URL.revokeObjectURL = vi.fn();
  });

  const pick = (...names) =>
    fireEvent.change(screen.getByTestId("attachments-input"), {
      target: { files: names.map((n) => new File(["x"], n, { type: "image/jpeg" })) },
    });

  it("shows category icons on the chips and the review note under them", async () => {
    mockApi(json(201, {}));
    open();
    const chip = await screen.findByRole("button", { name: "صيدليات" });
    expect(chip.querySelector("img")).toBeInTheDocument();
    expect(screen.getByText(S.firmReviewNote)).toBeInTheDocument();
  });

  it("uploads the picked images after creating the firm, one request each", async () => {
    mockApi(json(201, { data: { id: 42, status: "active", attachments: [] } }));
    FakeXhr.reply = (xhr) =>
      xhr.respond(201, { data: { id: 42, status: "active", attachments: [{ id: FakeXhr.all.length, url: "/x" }] } });
    open();
    expect(await screen.findByText(S.attachmentsLabel(0, 5))).toBeInTheDocument();
    pick("a.jpg", "b.jpg");
    expect(await screen.findByText(S.attachmentsLabel(2, 5))).toBeInTheDocument();
    await fillAndSave();
    expect(await screen.findByText("firm page")).toBeInTheDocument();
    expect(FakeXhr.all).toHaveLength(2);
    expect(FakeXhr.all[0].url).toMatch(/\/firms\/42\/attachments$/);
    expect(FakeXhr.all[0].body.get("file")).toBeInstanceOf(Blob);
  });

  const editButtons = () => screen.getAllByRole("button", { name: S.editImage });
  const uploadedSizes = () => FakeXhr.all.map((xhr) => xhr.body.get("file").size);
  const mockSave = () => {
    const fetchMock = mockApi(json(201, { data: { id: 42, status: "active", attachments: [] } }));
    FakeXhr.reply = (xhr) => xhr.respond(201, { data: { id: 42, status: "active", attachments: [] } });
    return fetchMock;
  };

  it("edits a new image from its original file and uploads the result in its place", async () => {
    const fetchMock = mockSave();
    open();
    await screen.findByText(S.attachmentsLabel(0, 5));
    pick("a.jpg", "b.jpg");
    await screen.findByText(S.attachmentsLabel(2, 5));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(editButtons()[1]);
    expect(screen.getByRole("dialog")).toHaveTextContent("b.jpg free+square 1920 4000000");
    fireEvent.click(screen.getByRole("button", { name: "confirm edit" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(editButtons().map((b) => b.querySelector("img").getAttribute("src"))).toEqual(["blob:1", "blob:3"]);
    expect(URL.revokeObjectURL.mock.calls).toEqual([["blob:2"]]);
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);

    // A second edit starts from the original again.
    fireEvent.click(editButtons()[1]);
    expect(screen.getByRole("dialog")).toHaveTextContent("b.jpg");
    fireEvent.click(screen.getByRole("button", { name: "cancel edit" }));

    await fillAndSave();
    expect(await screen.findByText("firm page")).toBeInTheDocument();
    expect(uploadedSizes()).toEqual(["webp".length, "edited".length]);
    // Leaving the form frees the previews still in use, the edited one included.
    expect(URL.revokeObjectURL.mock.calls.flat().sort()).toEqual(["blob:1", "blob:2", "blob:3"]);
  });

  it("keeps a photo picked while the editor was open", async () => {
    mockSave();
    open();
    await screen.findByText(S.attachmentsLabel(0, 5));
    pick("a.jpg");
    await screen.findByText(S.attachmentsLabel(1, 5));
    fireEvent.click(editButtons()[0]);
    pick("b.jpg");
    await screen.findByText(S.attachmentsLabel(2, 5));
    fireEvent.click(screen.getByRole("button", { name: "confirm as opened" }));
    expect(screen.getByText(S.attachmentsLabel(2, 5))).toBeInTheDocument();
    expect(editButtons().map((b) => b.querySelector("img").getAttribute("src"))).toEqual(["blob:3", "blob:2"]);
  });

  it("keeps the image as it was when the editor is cancelled", async () => {
    mockSave();
    open();
    await screen.findByText(S.attachmentsLabel(0, 5));
    pick("a.jpg");
    await screen.findByText(S.attachmentsLabel(1, 5));
    fireEvent.click(editButtons()[0]);
    fireEvent.click(screen.getByRole("button", { name: "cancel edit" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    await fillAndSave();
    expect(await screen.findByText("firm page")).toBeInTheDocument();
    expect(uploadedSizes()).toEqual(["webp".length]);
  });

  it("keeps the firm and retries only the failed image", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
      const path = new URL(url).pathname;
      if (path.endsWith("/categories")) return json(200, CATEGORIES);
      if (path.endsWith("/firms") && init.method === "POST") return json(201, { data: { id: 42, status: "active" } });
      if (path.endsWith("/firms/42") && init.method === "PATCH")
        return json(200, { data: { id: 42, status: "active" } });
      throw new Error(`unexpected ${init.method} ${path}`);
    });
    FakeXhr.reply = (xhr) => xhr.respond(422, { error: { code: "validation_failed", message: "الصورة كبيرة" } });
    open();
    await screen.findByText(S.attachmentsLabel(0, 5));
    pick("a.jpg");
    await screen.findByText(S.attachmentsLabel(1, 5));
    await fillAndSave();
    expect(await screen.findByText("الصورة كبيرة")).toBeInTheDocument();
    FakeXhr.reply = (xhr) =>
      xhr.respond(201, { data: { id: 42, status: "active", attachments: [{ id: 1, url: "/x" }] } });
    fireEvent.click(screen.getByRole("button", { name: S.save }));
    expect(await screen.findByText("firm page")).toBeInTheDocument();
    // The second save edits the firm made by the first one.
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method === "POST")).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([u, i]) => i?.method === "PATCH" && String(u).endsWith("/firms/42"))).toBe(true);
  });
});

describe("FirmForm opening hours", () => {
  beforeEach(() => {
    session.signIn({ token: "t", user: { id: 1, role: "firm_admin" } });
    vi.restoreAllMocks();
  });

  it("sends no hour keys when the owner set none", async () => {
    const fetchMock = mockApi(json(201, { data: { id: 42, status: "active" } }));
    open();
    await fillAndSave();
    await screen.findByText("firm page");
    const body = JSON.parse(fetchMock.mock.calls.find(([, i]) => i?.method === "POST")[1].body).firm;
    expect(body).not.toHaveProperty("hours");
    expect(body).not.toHaveProperty("is_24h");
  });

  it("sends the week, hides the free-text hours, and closes a day", async () => {
    const fetchMock = mockApi(json(201, { data: { id: 42, status: "active" } }));
    open();
    expect(await screen.findByLabelText(S.workingHours)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: S.hoursSet }));
    expect(screen.queryByLabelText(S.workingHours)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: S.weekDays[6] })); // Friday closed
    fireEvent.change(screen.getAllByLabelText(S.hoursOpens)[0], { target: { value: "10:30" } });
    fireEvent.click(screen.getByRole("button", { name: S.hoursCopySaturday }));
    await fillAndSave();
    await screen.findByText("firm page");
    const body = JSON.parse(fetchMock.mock.calls.find(([, i]) => i?.method === "POST")[1].body).firm;
    expect(body.is_24h).toBe(false);
    expect(body.hours_note).toBeNull();
    expect(body.hours).toHaveLength(7);
    expect(body.hours.every((h) => h.opens_at === "10:30" && h.closes_at === "21:00")).toBe(true);
  });
});
