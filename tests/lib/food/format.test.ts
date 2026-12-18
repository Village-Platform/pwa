import { describe, expect, it } from "vitest";
import { retryAfterText } from "@/lib/food/format";
import { S } from "@/lib/strings";

describe("retryAfterText", () => {
  it("rounds up to minutes, and to hours past 90 minutes", () => {
    expect(retryAfterText(59)).toBe(S.foodRetryAfterMinutes(1));
    expect(retryAfterText(61)).toBe(S.foodRetryAfterMinutes(2));
    expect(retryAfterText(5400)).toBe(S.foodRetryAfterMinutes(90));
    expect(retryAfterText(5401)).toBe(S.foodRetryAfterHours(2));
    expect(retryAfterText(86400)).toBe(S.foodRetryAfterHours(24));
  });

  it("says nothing without a positive value", () => {
    expect(retryAfterText(null)).toBeNull();
    expect(retryAfterText(undefined)).toBeNull();
    expect(retryAfterText(0)).toBeNull();
    expect(retryAfterText(-5)).toBeNull();
  });
});
