import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ListingForm from "@/features/market/ListingForm.jsx";
import ToastHost from "@/components/Toast.jsx";
import { __resetListingCategoriesForTest } from "@/api/market";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { FakeXhr, json, testUser } from "../../helpers";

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

const CATEGORIES = [
  { id: 1, name: "موبايلات", icon: "phones", position: 1 },
  { id: 2, name: "أجهزة", icon: "appliances", position: 2 },
];
const MINE = {
  id: 7,
  title: "غسالة توشيبا",
  price: 4500,
  price_type: "fixed",
  condition: "used",
  cover_thumb_url: null,
  category: { id: 2, name: "أجهزة", icon: "appliances" },
  location_note: null,
  created_at: "2026-12-01T10:00:00Z",
  is_favorite: false,
  description: "شغالة",
  status: "active",
  expires_at: null,
  images: [{ id: 12, position: 0, url: "/rails/a", thumb_url: "/rails/ta" }],
  mine: true,
  can: { update: true, destroy: true },
  seller: null,
  contact: null,
};

function mockApi(listing = MINE) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/listing_categories")) return json(200, { data: CATEGORIES });
    if (path.endsWith("/listings/7")) return json(200, { data: listing });
    throw new Error(`unexpected ${path}`);
  });
}

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const open = (path = "/market/new") =>
  render(
    <MemoryRouter initialEntries={["/my-listings", path]} initialIndex={1}>
      <Routes>
        <Route path="/market/new" element={<ListingForm />} />
        <Route path="/market/:id/edit" element={<ListingForm />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <ToastHost />
    </MemoryRouter>,
  );

const photo = () => new File(["jpg"], "a.jpg", { type: "image/jpeg" });

async function fillNew(photos = 1) {
  fireEvent.change(screen.getByTestId("listing-photos-gallery"), {
    target: { files: Array.from({ length: photos }, photo) },
  });
  expect(await screen.findByText(S.listingFormCover)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(S.listingFormTitle), { target: { value: "غسالة توشيبا" } });
  fireEvent.click(screen.getByRole("radio", { name: "أجهزة" }));
  fireEvent.change(screen.getByLabelText(S.listingFormPrice), { target: { value: "٤٥٠٠ ج" } });
}

const submitButton = () => screen.getByRole("button", { name: S.listingFormSubmit });

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  __resetListingCategoriesForTest();
  session.signIn({ token: "t", user: testUser() });
  FakeXhr.install();
  let previews = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++previews}`);
  URL.revokeObjectURL = vi.fn();
});

describe("ListingForm", () => {
  it("waits for a photo, a title, a category and a price", async () => {
    mockApi();
    open();
    const button = await screen.findByRole("button", { name: S.listingFormIncomplete });
    expect(button).toBeDisabled();
    await fillNew();
    expect(screen.getByLabelText(S.listingFormPrice)).toHaveValue("٤٥٠٠");
    expect(submitButton()).toBeEnabled();
    // Without a title the description says what it is.
    fireEvent.change(screen.getByLabelText(S.listingFormTitle), { target: { value: "" } });
    expect(screen.getByRole("button", { name: S.listingFormIncomplete })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(S.listingFormDescription), { target: { value: "غسالة شغالة" } });
    expect(submitButton()).toBeEnabled();
  });

  it("tells a supporter it goes live at once, and says so once the server did", async () => {
    const until = new Date(Date.now() + 86_400_000).toISOString();
    session.signIn({ token: "t", user: testUser({ supporter: { since: until, until, hidden: true } }) });
    mockApi();
    open();
    await screen.findByRole("radio", { name: "أجهزة" });
    expect(screen.getByText(S.supporter.listingNote)).toBeInTheDocument();
    expect(screen.queryByText(S.listingFormInfo)).not.toBeInTheDocument();
    await fillNew();
    fireEvent.click(screen.getByRole("button", { name: S.supporter.publish }));
    await waitFor(() => expect(FakeXhr.last).toBeDefined());
    FakeXhr.last.respond(201, { data: { id: 9, status: "active", category: { id: 2 } } });
    expect(await screen.findByText(S.listingFormLiveTitle)).toBeInTheDocument();
    expect(screen.queryByText(S.listingFormDoneTitle)).not.toBeInTheDocument();
  });

  it("sends the listing with its photo and shows the sent screen", async () => {
    mockApi();
    open();
    await screen.findByRole("radio", { name: "أجهزة" });
    await fillNew();
    fireEvent.click(submitButton());
    await waitFor(() => expect(FakeXhr.last).toBeDefined());
    const xhr = FakeXhr.last;
    expect(xhr.method).toBe("POST");
    expect(xhr.body.get("listing[price]")).toBe("4500");
    expect(xhr.body.get("listing[category_id]")).toBe("2");
    expect(xhr.body.getAll("images[]")).toHaveLength(1);
    xhr.progress(1, 2);
    expect(await screen.findByText(S.listingFormUploading("٥٠"))).toBeInTheDocument();
    xhr.respond(201, { data: { id: 9, status: "pending", category: { id: 2 } } });
    expect(await screen.findByText(S.listingFormDoneTitle)).toBeInTheDocument();
    expect(sessionStorage.getItem("aghour.listingDraft")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: S.listingFormViewMine }));
    expect(screen.getByTestId("where")).toHaveTextContent("/my-listings");
  });

  it("opens a dialog when a listing limit is reached", async () => {
    mockApi();
    FakeXhr.reply = (xhr) =>
      xhr.respond(403, { error: { code: "listing_limit_reached", message: "وصلت للحد الأقصى ٥ إعلانات." } });
    open();
    await screen.findByRole("radio", { name: "أجهزة" });
    await fillNew();
    fireEvent.click(submitButton());
    expect(await screen.findByRole("dialog", { name: S.listingFormLimitTitle })).toHaveTextContent(
      "وصلت للحد الأقصى ٥ إعلانات.",
    );
  });

  it("shows the server's validation message under its field", async () => {
    mockApi();
    FakeXhr.reply = (xhr) =>
      xhr.respond(422, {
        error: {
          code: "validation_failed",
          message: "البيانات المدخلة غير صحيحة.",
          details: { title: ["العنوان قصير"] },
        },
      });
    open();
    await screen.findByRole("radio", { name: "أجهزة" });
    await fillNew();
    fireEvent.click(submitButton());
    expect(await screen.findByText("العنوان قصير")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /العنوان \(اختياري\)/ })).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("البيانات المدخلة غير صحيحة.")).not.toBeInTheDocument();
  });

  it("keeps a new listing's text across a reload", async () => {
    mockApi();
    const first = open();
    fireEvent.change(await screen.findByLabelText(S.listingFormTitle), { target: { value: "عجلة" } });
    first.unmount();
    open();
    expect(await screen.findByLabelText(S.listingFormTitle)).toHaveValue("عجلة");
  });

  it("offers a fixed or a negotiable price only", async () => {
    mockApi();
    open();
    await screen.findByLabelText(S.listingFormPrice);
    expect(screen.getByText("سعر محدد")).toBeInTheDocument();
    expect(screen.getByText("قابل للتفاوض")).toBeInTheDocument();
    expect(screen.queryByText("ببلاش")).not.toBeInTheDocument();
  });

  it("asks for a price again in a draft saved as free", async () => {
    sessionStorage.setItem("aghour.listingDraft", JSON.stringify({ title: "كتب", priceType: "free", price: "" }));
    mockApi();
    open();
    expect(await screen.findByLabelText(S.listingFormTitle)).toHaveValue("كتب");
    await fillNew();
    fireEvent.click(submitButton());
    await waitFor(() => expect(FakeXhr.last).toBeDefined());
    expect(FakeXhr.last.body.get("listing[price_type]")).toBe("fixed");
  });

  it("requires a price when editing an old free listing", async () => {
    mockApi({ ...MINE, price: null, price_type: "free" });
    open("/market/7/edit");
    const price = await screen.findByLabelText(S.listingFormPrice);
    expect(price).toHaveValue("");
    expect(screen.getByRole("button", { name: S.listingFormIncomplete })).toBeDisabled();
    fireEvent.change(price, { target: { value: "50" } });
    expect(screen.getByRole("button", { name: S.listingFormSave })).toBeEnabled();
  });

  it("warns before a price edit sends an active listing back to review", async () => {
    mockApi();
    open("/market/7/edit");
    const price = await screen.findByLabelText(S.listingFormPrice);
    expect(price).toHaveValue("4500");
    fireEvent.change(price, { target: { value: "4000" } });
    fireEvent.click(screen.getByRole("button", { name: S.listingFormSave }));
    const dialog = await screen.findByRole("dialog", { name: S.listingFormReviewTitle });
    expect(FakeXhr.all).toHaveLength(0);
    FakeXhr.reply = (xhr) => xhr.respond(200, { data: { ...MINE, status: "pending" } });
    fireEvent.click(screen.getByRole("button", { name: S.listingFormReviewConfirm }));
    expect(dialog).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/my-listings"));
    expect(FakeXhr.last.method).toBe("PUT");
    // The photos did not change, so they are not sent again.
    expect(FakeXhr.last.body.has("images[]")).toBe(false);
    expect(screen.getByText(S.listingFormSentBack)).toBeInTheDocument();
  });

  it("saves a description edit without asking, and asks before leaving with changes", async () => {
    mockApi();
    open("/market/7/edit");
    const description = await screen.findByLabelText(S.listingFormDescription);
    fireEvent.change(description, { target: { value: "شغالة كويس" } });
    fireEvent.click(screen.getByRole("button", { name: S.back }));
    expect(await screen.findByRole("dialog", { name: S.listingFormLeaveTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.listingFormStay }));
    FakeXhr.reply = (xhr) => xhr.respond(200, { data: MINE });
    fireEvent.click(screen.getByRole("button", { name: S.listingFormSave }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/my-listings"));
    expect(screen.getByText(S.listingFormSaved)).toBeInTheDocument();
  });

  it("moves and removes photos", async () => {
    mockApi({
      ...MINE,
      images: [
        { id: 12, position: 0, url: "/rails/a", thumb_url: "/rails/ta" },
        { id: 13, position: 1, url: "/rails/b", thumb_url: "/rails/tb" },
      ],
    });
    open("/market/7/edit");
    const second = await screen.findByRole("listitem", { name: S.listingFormPhotoLabel("٢") });
    fireEvent.click(second.querySelector(`[aria-label="${S.listingFormMoveEarlier}"]`));
    fireEvent.click(screen.getByRole("button", { name: S.listingFormRemovePhoto("٢") }));
    FakeXhr.reply = (xhr) => xhr.respond(200, { data: MINE });
    fireEvent.click(screen.getByRole("button", { name: S.listingFormSave }));
    await waitFor(() => expect(FakeXhr.last).toBeDefined());
    // Photo 13 moved first, then the second (12) was removed.
    expect(FakeXhr.last.body.getAll("images[]")).toEqual(["13"]);
  });

  it("uploads the picked photos as they are when the editor is never opened", async () => {
    mockApi();
    open();
    await screen.findByRole("radio", { name: "أجهزة" });
    await fillNew(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(submitButton());
    await waitFor(() => expect(FakeXhr.last).toBeDefined());
    expect(FakeXhr.last.body.getAll("images[]").map((b) => b.size)).toEqual(["webp".length, "webp".length]);
  });

  it("edits a new photo from its original file, and only new ones", async () => {
    mockApi();
    open("/market/7/edit");
    await screen.findByText(S.listingFormCover);
    fireEvent.change(screen.getByTestId("listing-photos-gallery"), { target: { files: [photo(), photo()] } });
    const edit = await screen.findByRole("button", { name: S.listingFormEditPhoto("٢") });
    // Photo 1 is already on the server.
    expect(screen.queryByRole("button", { name: S.listingFormEditPhoto("١") })).not.toBeInTheDocument();

    fireEvent.click(edit);
    expect(screen.getByRole("dialog")).toHaveTextContent("a.jpg free+square 1280 5000000");
    fireEvent.click(screen.getByRole("button", { name: "confirm edit" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(edit.querySelector("img")).toHaveAttribute("src", "blob:3");
    expect(URL.revokeObjectURL.mock.calls).toEqual([["blob:1"]]);

    fireEvent.click(screen.getByRole("button", { name: S.listingFormEditPhoto("٣") }));
    fireEvent.click(screen.getByRole("button", { name: "cancel edit" }));
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: S.listingFormSave }));
    fireEvent.click(await screen.findByRole("button", { name: S.listingFormReviewConfirm }));
    await waitFor(() => expect(FakeXhr.last).toBeDefined());
    const [kept, edited, untouched] = FakeXhr.last.body.getAll("images[]");
    expect(kept).toBe("12");
    expect([edited.size, untouched.size]).toEqual(["edited".length, "webp".length]);
    // Too late to edit: these photos are on their way.
    expect(edit).toBeDisabled();
  });

  it("keeps a photo picked while the editor was open", async () => {
    mockApi();
    open("/market/7/edit");
    await screen.findByText(S.listingFormCover);
    const pick = () => fireEvent.change(screen.getByTestId("listing-photos-gallery"), { target: { files: [photo()] } });
    pick();
    const edit = await screen.findByRole("button", { name: S.listingFormEditPhoto("٢") });
    fireEvent.click(edit);
    pick();
    await screen.findByRole("button", { name: S.listingFormEditPhoto("٣") });
    fireEvent.click(screen.getByRole("button", { name: "confirm as opened" }));
    expect(screen.getByRole("button", { name: S.listingFormEditPhoto("٣") })).toBeInTheDocument();
    expect(edit.querySelector("img")).toHaveAttribute("src", "blob:3");
  });

  it("says when a picked file is not a picture", async () => {
    mockApi();
    open();
    await screen.findByRole("radio", { name: "أجهزة" });
    fireEvent.change(screen.getByTestId("listing-photos-gallery"), {
      target: { files: [new File(["x"], "a.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByText(S.errorImageUnreadable)).toBeInTheDocument();
  });
});
