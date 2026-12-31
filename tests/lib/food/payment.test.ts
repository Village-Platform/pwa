import { describe, expect, it } from "vitest";
import { pickPayment, toPaymentMethod, toPaymentMethods, transferDestination } from "@/lib/food/payment";
import { restaurantCanOrder } from "@/lib/food/model";

const cash = { method: "cash" as const, transfer_to: null };
const instapay = { method: "instapay" as const, transfer_to: "abuali@instapay" };

describe("payment methods", () => {
  it("is null when not sent, and drops what it doesn't know or can't send to", () => {
    expect(toPaymentMethods(undefined)).toBeNull();
    expect(
      toPaymentMethods([null, { method: "card" }, { method: "vodafone_cash", transfer_to: " " }, instapay, cash]),
    ).toEqual([cash, instapay]);
    expect(toPaymentMethod("card")).toBeNull();
    expect(toPaymentMethod("vodafone_cash")).toBe("vodafone_cash");
  });

  it("picks the wanted method where it is offered, else the first", () => {
    expect(pickPayment([cash, instapay], "instapay")).toEqual(instapay);
    expect(pickPayment([cash, instapay], "vodafone_cash")).toEqual(cash);
    expect(pickPayment([], "cash")).toBeNull();
    expect(pickPayment(null, "cash")).toBeNull();
  });

  it("writes a phone as people type it, and leaves an InstaPay address alone", () => {
    expect(transferDestination("+201000000001")).toBe("01000000001");
    expect(transferDestination("abuali@instapay")).toBe("abuali@instapay");
  });

  it("can't order where it knows none of the methods", () => {
    const open = { open_now: true, accepting_orders: true, order_types: null };
    expect(restaurantCanOrder({ ...open, payment_methods: null })).toBe(true);
    expect(restaurantCanOrder({ ...open, payment_methods: [cash] })).toBe(true);
    expect(restaurantCanOrder({ ...open, payment_methods: [] })).toBe(false);
  });
});
