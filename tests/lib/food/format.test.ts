import { describe, expect, it } from "vitest";
import { distanceText, retryAfterText } from "@/lib/food/format";
import { arabicDigits } from "@/lib/format";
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

describe("distanceText", () => {
  it.each([
    [0, "على بعد ٠ متر"],
    [4, "على بعد ٠ متر"],
    [5, "على بعد ١٠ متر"],
    [995, "على بعد ١٠٠٠ متر"],
    [999, "على بعد ١٠٠٠ متر"],
    [1000, "على بعد ١ كيلو"],
    [1049, "على بعد ١ كيلو"],
    [1050, "على بعد ١٫١ كيلو"],
    [12345, "على بعد ١٢٫٣ كيلو"],
  ])("%i m reads %s", (m, text) => {
    expect(distanceText(m)).toBe(text);
  });

  it("turns Latin digits into Arabic ones only", () => {
    expect(arabicDigits("12.5 km")).toBe("١٢.٥ km");
  });
});
