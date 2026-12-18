import { describe, expect, it } from "vitest";
import { canDelete, canEdit, ownerId } from "@/lib/access";

const me = { id: 1 };

describe("access", () => {
  it("finds the owner of a firm and the author of a post", () => {
    expect(ownerId({ owner_id: 3 })).toBe(3);
    expect(ownerId({ author: { id: 4 } })).toBe(4);
    expect(ownerId({})).toBeNull();
  });

  it("follows the server's `can` when it is sent", () => {
    expect(canEdit({ owner_id: 1, can: { update: false } }, me)).toBe(false);
    expect(canDelete({ owner_id: 2, can: { destroy: true } }, me)).toBe(true);
  });

  it("falls back to ownership without `can`", () => {
    expect(canEdit({ owner_id: 1 }, me)).toBe(true);
    expect(canDelete({ author: { id: 1 } }, me)).toBe(true);
    expect(canEdit({ owner_id: 2 }, me)).toBe(false);
    expect(canDelete({}, me)).toBe(false);
  });

  it("never lets a signed-out visitor manage anything", () => {
    expect(canEdit({ owner_id: 1, can: { update: true } }, null)).toBe(false);
    expect(canDelete({ owner_id: 1, can: { destroy: true } }, undefined)).toBe(false);
  });
});
