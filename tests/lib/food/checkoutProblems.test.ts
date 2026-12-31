import { describe, expect, it } from "vitest";
import { findProblems, type CheckoutForm } from "@/lib/food/checkoutProblems";
import { S } from "@/lib/strings";

const form = (over: Partial<CheckoutForm> = {}): CheckoutForm => ({
  type: "delivery",
  address: "شارع المدرسة",
  guest: true,
  guestName: "منى",
  guestPhone: "01001112223",
  payments: null,
  ...over,
});

describe("findProblems", () => {
  it("finds nothing in a full form, and everything missing in the form's order", () => {
    expect(findProblems(form())).toEqual([]);
    const empty = form({ address: " ", guestName: "", guestPhone: "", payments: [] });
    expect(findProblems(empty).map((p) => p.field)).toEqual(["address", "name", "phone", "payment"]);
  });

  it("asks a pickup for no address, and an account for no name or phone", () => {
    expect(findProblems(form({ type: "pickup", address: "" }))).toEqual([]);
    expect(findProblems(form({ guest: false, guestName: "", guestPhone: "" }))).toEqual([]);
  });

  it.each([
    ["", S.foodGuestPhoneRequired],
    ["0100", S.foodGuestPhoneShort("٤")],
    ["٠١٠٠١", S.foodGuestPhoneShort("٥")],
    ["0223456789", S.errorPhoneInvalid],
    ["010011122234", S.errorPhoneInvalid],
  ])("says what is wrong with the phone %s", (guestPhone, message) => {
    expect(findProblems(form({ guestPhone }))).toEqual([{ field: "phone", message }]);
  });
});
