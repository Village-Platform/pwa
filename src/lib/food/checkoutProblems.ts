import type { FoodOrderType, FoodPaymentOption } from "../../api/types";
import { arabicNumber, normalizeDigits } from "../format";
import { S } from "../strings";
import { guestNameProblem, guestPhoneProblem } from "./guestContact";
import { DELIVERY } from "./orderType";

// What stops an order before it is sent (Android ui/food/CheckoutProblems.kt).

/** What the user must fill in. */
export type CheckoutField = "address" | "name" | "phone" | "payment";

export const FIELD_LABEL: Record<CheckoutField, string> = {
  address: S.foodAddress,
  name: S.foodGuestName,
  phone: S.foodGuestPhone,
  payment: S.foodOrderPayment,
};

export interface CheckoutProblem {
  field: CheckoutField;
  message: string;
}

/** How a section's icon reads: nothing to say, filled in, or something to fix. */
export type SectionMark = "plain" | "done" | "wrong";

export interface CheckoutForm {
  type: FoodOrderType;
  address: string;
  /** Types a name and phone here; an account's come from its profile. */
  guest: boolean;
  guestName: string;
  guestPhone: string;
  payments: FoodPaymentOption[] | null | undefined;
}

/** DorfSys's MaxDeliveryAddressLen, checked here to save a round trip. */
export const MAX_ADDRESS_LENGTH = 500;
const PHONE_LENGTH = 11;

/** Everything that stops this form from being sent, in the order the form has the fields. */
export function findProblems(form: CheckoutForm): CheckoutProblem[] {
  const problems: CheckoutProblem[] = [];
  const add = (field: CheckoutField, message: string) => problems.push({ field, message });
  if (form.type === DELIVERY) {
    const length = form.address.trim().length;
    if (!length) add("address", S.foodAddressRequired);
    else if (length > MAX_ADDRESS_LENGTH) add("address", S.foodAddressTooLong);
  }
  if (form.guest) {
    const name = guestNameProblem(form.guestName);
    if (name) add("name", name === "nameTooLong" ? S.foodGuestNameTooLong : S.errorNameRequired);
    if (guestPhoneProblem(form.guestPhone)) add("phone", phoneMessage(form.guestPhone));
  }
  if (form.payments?.length === 0) add("payment", S.foodPaymentNone);
  return problems;
}

function phoneMessage(typed: string): string {
  const digits = normalizeDigits(typed).replace(/\D/g, "");
  if (!digits) return S.foodGuestPhoneRequired;
  // Right so far, only not finished: say how far it got.
  if (digits.startsWith("01") && digits.length < PHONE_LENGTH)
    return S.foodGuestPhoneShort(arabicNumber(digits.length));
  return S.errorPhoneInvalid;
}
