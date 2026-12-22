import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addImages,
  applyAttachments,
  countOf,
  emptyDraft,
  hasChanges,
  keptOf,
  MAX_ATTACHMENTS,
  remainingOf,
  removeAdded,
  removeExisting,
  replaceAdded,
} from "@/lib/attachments";

const img = (key: string) => ({ key, blob: new Blob([key]), preview: `blob:${key}`, source: new File([key], key) });
const existing = [
  { id: 1, url: "/a" },
  { id: 2, url: "/b" },
];

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:edited");
  URL.revokeObjectURL = vi.fn();
});

describe("attachments draft", () => {
  it("counts kept and added images against the limit of 5", () => {
    let d = emptyDraft(existing);
    expect(countOf(d)).toBe(2);
    d = removeExisting(d, 1);
    expect(keptOf(d).map((a) => a.id)).toEqual([2]);
    d = addImages(d, [img("x"), img("y"), img("z"), img("w"), img("v")]);
    // Only what fits is kept.
    expect(d.added.map((a) => a.key)).toEqual(["x", "y", "z", "w"]);
    expect(countOf(d)).toBe(MAX_ATTACHMENTS);
    expect(remainingOf(d)).toBe(0);
    expect(hasChanges(d)).toBe(true);
    d = removeAdded(d, "y");
    expect(d.added.map((a) => a.key)).toEqual(["x", "z", "w"]);
  });

  it("removes first, then uploads each new image, keeping the server's list", async () => {
    const calls: string[] = [];
    const remove = vi.fn(async (id: number) => {
      calls.push(`rm ${id}`);
      return { attachments: [{ id: 2, url: "/b" }] };
    });
    const add = vi.fn(async (image: { key: string }) => {
      calls.push(`add ${image.key}`);
      return {
        attachments: [
          { id: 2, url: "/b" },
          { id: 3, url: "/c" },
        ],
      };
    });
    const draft = addImages(removeExisting(emptyDraft(existing), 1), [img("x")]);
    const r = await applyAttachments(draft, remove, add, (rec) => rec.attachments);
    expect(calls).toEqual(["rm 1", "add x"]);
    expect(r.error).toBeNull();
    expect(r.draft).toEqual({
      existing: [
        { id: 2, url: "/b" },
        { id: 3, url: "/c" },
      ],
      removed: [],
      added: [],
    });
  });

  it("stops at the first failure and keeps what is left to do", async () => {
    const fail = new Error("too big");
    const add = vi
      .fn()
      .mockResolvedValueOnce({ attachments: [{ id: 3, url: "/c" }] })
      .mockRejectedValueOnce(fail);
    const draft = addImages(emptyDraft(), [img("x"), img("y"), img("z")]);
    const r = await applyAttachments(
      draft,
      vi.fn(),
      add,
      (rec: { attachments: { id: number; url: string }[] }) => rec.attachments,
    );
    expect(add).toHaveBeenCalledTimes(2);
    expect(r.error).toBe(fail);
    expect(r.last).toEqual({ attachments: [{ id: 3, url: "/c" }] });
    expect(r.draft.existing).toEqual([{ id: 3, url: "/c" }]);
    expect(r.draft.added.map((a) => a.key)).toEqual(["y", "z"]);
  });

  it("tells what was uploaded by its key, not by what is in it", async () => {
    // The same file picked three times: nothing but the key differs.
    const same = img("same");
    const picks = ["x", "y", "z"].map((key) => ({ ...same, key }));
    const add = vi.fn().mockResolvedValueOnce({ attachments: [] }).mockRejectedValueOnce(new Error("too big"));
    const draft = addImages(emptyDraft(), picks);
    const r = await applyAttachments(draft, vi.fn(), add, (rec: { attachments: [] }) => rec.attachments);
    expect(r.draft.added.map((a) => a.key)).toEqual(["y", "z"]);
  });

  it("replaces an edited image in its place, with a new preview", () => {
    const draft = addImages(emptyDraft(existing), [img("x"), img("y"), img("z")]);
    const edited = new Blob(["edited"]);
    const next = replaceAdded(draft, "y", edited, "blob:edited");
    expect(next.added.map((a) => a.key)).toEqual(["x", "y", "z"]);
    expect(next.added[1].blob).toBe(edited);
    expect(next.added[1].preview).toBe("blob:edited");
    expect(next.added[1].source).toBe(draft.added[1].source);
    expect(next.added[0]).toBe(draft.added[0]);
    expect(next.added[2]).toBe(draft.added[2]);
    expect(next.existing).toBe(draft.existing);
    // The draft it came from is untouched, and freeing its preview is the caller's job.
    expect(draft.added[1].preview).toBe("blob:y");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("changes nothing for an image that is gone", () => {
    const draft = addImages(emptyDraft(), [img("x")]);
    expect(replaceAdded(draft, "gone", new Blob(["edited"]), "blob:edited").added).toEqual(draft.added);
  });

  it("uploads the edited image when saving again after a failure", async () => {
    const attachmentsOf = (rec: { attachments: { id: number; url: string }[] }) => rec.attachments;
    const failing = vi
      .fn()
      .mockResolvedValueOnce({ attachments: [{ id: 3, url: "/c" }] })
      .mockRejectedValueOnce(new Error("too big"));
    const first = await applyAttachments(
      addImages(emptyDraft(), [img("x"), img("y"), img("z")]),
      vi.fn(),
      failing,
      attachmentsOf,
    );
    const edited = new Blob(["edited"]);
    const sent: Blob[] = [];
    const add = vi.fn(async (image: { blob: Blob }) => {
      sent.push(image.blob);
      return { attachments: [{ id: 3 + sent.length, url: "/d" }] };
    });
    const left = replaceAdded(first.draft, "y", edited, "blob:edited");
    const second = await applyAttachments(left, vi.fn(), add, attachmentsOf);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toBe(edited);
    expect(sent[1]).toBe(left.added[1].blob);
    expect(second.error).toBeNull();
    expect(second.draft.added).toEqual([]);
  });
});
