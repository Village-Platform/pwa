import { describe, expect, it, vi } from "vitest";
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
} from "@/lib/attachments";

const img = (key: string) => ({ key, blob: new Blob([key]), preview: `blob:${key}` });
const existing = [
  { id: 1, url: "/a" },
  { id: 2, url: "/b" },
];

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
});
