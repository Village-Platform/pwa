import { describe, expect, it, vi } from "vitest";
import {
  changesReviewedFields,
  cleanPriceInput,
  DESCRIPTION_MAX,
  draftFrom,
  EMPTY_DRAFT,
  hasChanges,
  isComplete,
  movePhoto,
  parsePrice,
  photoParts,
  photosChanged,
  replacePhoto,
  toInput,
  type FormPhoto,
  type ListingDraft,
} from "@/features/market/listingDraft";

const blob = new Blob(["x"], { type: "image/webp" });
const source = new File(["original"], "a.jpg", { type: "image/jpeg" });
const picked = (key: string): FormPhoto => ({ kind: "new", key, blob, preview: `blob:${key}`, source });
const kept = (id: number): FormPhoto => ({ kind: "existing", id, url: `/rails/${id}.webp` });

const complete: ListingDraft = {
  ...EMPTY_DRAFT,
  title: "غسالة توشيبا",
  categoryId: 2,
  priceType: "fixed",
  price: "4500",
  photos: [picked("a")],
};

describe("listing draft", () => {
  it("reads Arabic, Persian and English digits", () => {
    expect(parsePrice("4500")).toBe(4500);
    expect(parsePrice("٤٥٠٠")).toBe(4500);
    expect(parsePrice("۴۵۰۰")).toBe(4500);
    expect(parsePrice("٤٬٥٠٠")).toBe(4500);
    expect(parsePrice("1٢5٠")).toBe(1250);
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("ببلاش")).toBeNull();
    expect(parsePrice("1234567890")).toBeNull();
  });

  it("keeps only digits in the price field", () => {
    expect(cleanPriceInput("٤٬٥٠٠ ج")).toBe("٤٥٠٠");
    expect(cleanPriceInput("4,500")).toBe("4500");
    expect(cleanPriceInput("1234567890")).toBe("123456789");
  });

  it("is complete with a photo, a title or a description, a category and a price", () => {
    expect(isComplete(complete)).toBe(true);
    expect(isComplete({ ...complete, price: "٤٥٠٠" })).toBe(true);
    expect(isComplete({ ...complete, photos: [] })).toBe(false);
    expect(isComplete({ ...complete, title: " ab " })).toBe(false);
    expect(isComplete({ ...complete, categoryId: null })).toBe(false);
    expect(isComplete({ ...complete, price: "" })).toBe(false);
    expect(isComplete({ ...complete, price: "0" })).toBe(false);
    expect(isComplete({ ...complete, price: "٠" })).toBe(false);
    // Free is no longer offered.
    expect(isComplete({ ...complete, priceType: "free", price: "" })).toBe(false);
    expect(isComplete({ ...complete, priceType: "free" })).toBe(false);
    expect(isComplete({ ...complete, description: "a".repeat(DESCRIPTION_MAX + 1) })).toBe(false);
    // The title is optional when there is a description (the model's rule), never without both.
    expect(isComplete({ ...complete, title: "  ", description: "غسالة شغالة كويس" })).toBe(true);
    expect(isComplete({ ...complete, title: "", description: " " })).toBe(false);
  });

  it("tells the edits a reviewer sees again", () => {
    const loaded = { ...complete, photos: [kept(12)] };
    expect(
      changesReviewedFields(
        { ...loaded, description: "وصف جديد", locationNote: "شارع المدرسة", condition: "new" },
        loaded,
      ),
    ).toBe(false);
    expect(changesReviewedFields({ ...loaded, price: "٤٥٠٠" }, loaded)).toBe(false);
    expect(changesReviewedFields({ ...loaded, photos: [] }, loaded)).toBe(false);
    expect(changesReviewedFields({ ...loaded, title: "غسالة شارب" }, loaded)).toBe(true);
    expect(changesReviewedFields({ ...loaded, price: "4000" }, loaded)).toBe(true);
    expect(changesReviewedFields({ ...loaded, priceType: "negotiable" }, loaded)).toBe(true);
    expect(changesReviewedFields({ ...loaded, photos: [...loaded.photos, picked("b")] }, loaded)).toBe(true);
    const two = { ...loaded, photos: [kept(12), kept(13)] };
    expect(changesReviewedFields({ ...two, photos: [kept(13), kept(12)] }, two)).toBe(false);
  });

  it("compares photo lists by content and order", () => {
    expect(photosChanged([kept(1), kept(2)], [kept(1), kept(2)])).toBe(false);
    expect(photosChanged([kept(2), kept(1)], [kept(1), kept(2)])).toBe(true);
    expect(photosChanged([kept(1)], [kept(1), kept(2)])).toBe(true);
    expect(hasChanges(EMPTY_DRAFT, EMPTY_DRAFT)).toBe(false);
    expect(hasChanges({ ...EMPTY_DRAFT, title: "x" }, EMPTY_DRAFT)).toBe(true);
  });

  it("fills the form from a listing, photos by position", () => {
    const d = draftFrom({
      title: "تلاجة",
      category: { id: 3, name: "أجهزة", icon: null },
      condition: null,
      price_type: "negotiable",
      price: 7000,
      description: null,
      location_note: "جنب الجامع",
      images: [
        { id: 9, position: 1, url: "/b", thumb_url: "/tb" },
        { id: 8, position: 0, url: "/a", thumb_url: "/ta" },
      ],
    });
    expect(d).toMatchObject({ title: "تلاجة", categoryId: 3, condition: "used", price: "7000", description: "" });
    expect(d.photos.map((p) => (p.kind === "existing" ? p.id : null))).toEqual([8, 9]);
  });

  it("starts an old free listing on a fixed price, empty and required", () => {
    const d = draftFrom({
      title: "كتب",
      category: { id: 3, name: "كتب", icon: null },
      condition: "used",
      price_type: "free",
      price: null,
      description: null,
      location_note: null,
      images: [{ id: 8, position: 0, url: "/a", thumb_url: "/ta" }],
    });
    expect(d).toMatchObject({ priceType: "fixed", price: "" });
    expect(isComplete(d)).toBe(false);
    const priced = { ...d, price: "50" };
    expect(isComplete(priced)).toBe(true);
    expect(changesReviewedFields(priced, d)).toBe(true);
    expect(toInput(priced)).toMatchObject({ priceType: "fixed", price: 50 });
  });

  it("turns into the request", () => {
    expect(toInput({ ...complete, price: "٤٥٠٠", condition: "like_new" })).toMatchObject({
      price: 4500,
      categoryId: 2,
      condition: "like_new",
    });
    expect(photoParts([kept(12), picked("a")])).toEqual([12, blob]);
  });

  it("moves a photo", () => {
    const [a, b, c] = [kept(1), kept(2), kept(3)];
    expect(movePhoto([a, b, c], 2, 1)).toEqual([a, c, b]);
    expect(movePhoto([a, b, c], 0, 1)).toEqual([b, a, c]);
    expect(movePhoto([a, b, c], 0, -1)).toEqual([a, b, c]);
  });

  it("replaces an edited photo in its place, which is not a change of the photo list", () => {
    URL.createObjectURL = vi.fn(() => "blob:edited");
    const photos = [kept(1), picked("a"), picked("b")];
    const edited = new Blob(["edited"], { type: "image/webp" });
    const next = replacePhoto(photos, "a", edited);
    expect(next).toHaveLength(3);
    expect(next[0]).toBe(photos[0]);
    expect(next[1]).toMatchObject({ kind: "new", key: "a", preview: "blob:edited" });
    expect(next[2]).toBe(photos[2]);
    expect(photoParts(next)[1]).toBe(edited);
    expect(photos[1]).toMatchObject({ preview: "blob:a" });
    expect(photosChanged(next, photos)).toBe(false);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });
});
