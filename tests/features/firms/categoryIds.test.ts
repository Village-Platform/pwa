import { describe, expect, it } from "vitest";
import { formatCategoryIds, parseCategoryIds } from "@/features/firms/categoryIds";

describe("category ids in the URL", () => {
  it("parses a list into sorted unique positive ids", () => {
    expect(parseCategoryIds("7,3,7, 2")).toEqual([2, 3, 7]);
  });

  it("keeps an old single-id link working", () => {
    expect(parseCategoryIds("5")).toEqual([5]);
  });

  it("drops malformed values", () => {
    expect(parseCategoryIds(null)).toEqual([]);
    expect(parseCategoryIds("abc,0,-1,2.5,4")).toEqual([4]);
  });

  it("formats a selection, or null when empty", () => {
    expect(formatCategoryIds([7, 2, 7])).toBe("2,7");
    expect(formatCategoryIds([])).toBeNull();
  });
});
