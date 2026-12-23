import { describe, expect, it } from "vitest";
import {
  MAX_GUEST_NAME_LENGTH,
  guestNameProblem,
  guestPhoneProblem,
  normalizeGuestPhone,
  normalizedGuest,
} from "@/lib/food/guestContact";

describe("guest contact", () => {
  it.each([
    ["01001112223", "01001112223"],
    ["010 0111 2223", "01001112223"],
    ["+20 100 111 2223", "01001112223"],
    ["00201001112223", "01001112223"],
    ["201001112223", "01001112223"],
    ["1001112223", "01001112223"],
    ["٠١٠٠١١١٢٢٢٣", "01001112223"],
    ["۰۱۰۰۱۱۱۲۲۲۳", "01001112223"],
    ["01301112223", null],
    ["0100111222", null],
    ["", null],
  ])("normalizes %j to %j", (raw, expected) => {
    expect(normalizeGuestPhone(raw)).toBe(expected);
  });

  it("names what is wrong", () => {
    expect(guestNameProblem("  ")).toBe("nameMissing");
    expect(guestNameProblem("x".repeat(MAX_GUEST_NAME_LENGTH + 1))).toBe("nameTooLong");
    expect(guestNameProblem(` ${"x".repeat(MAX_GUEST_NAME_LENGTH)} `)).toBeNull();
    expect(guestPhoneProblem("123")).toBe("phoneInvalid");
    expect(guestPhoneProblem("01001112223")).toBeNull();
  });

  it("is sent tidied, and not at all with a problem", () => {
    expect(normalizedGuest({ name: "  منى   أحمد ", phone: "+20 100 111 2223" })).toEqual({
      name: "منى أحمد",
      phone: "01001112223",
    });
    expect(normalizedGuest({ name: "", phone: "01001112223" })).toBeNull();
    expect(normalizedGuest({ name: "منى", phone: "1" })).toBeNull();
  });
});
