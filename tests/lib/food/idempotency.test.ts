import { describe, expect, it } from "vitest";
import { canonicalBody, newIdempotencyKey, sameBody } from "@/lib/food/idempotency";

const DORFSYS_KEY = /^[A-Za-z0-9_-]{16,128}$/;

describe("idempotency", () => {
  it("makes keys DorfSys accepts, with and without randomUUID", () => {
    const a = newIdempotencyKey();
    expect(a).toMatch(DORFSYS_KEY);
    expect(newIdempotencyKey()).not.toBe(a);
    // An insecure context (plain http on a LAN address) has no randomUUID.
    const saved = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const b = newIdempotencyKey();
      expect(b).toMatch(/^[0-9a-f]{32}$/);
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: saved, configurable: true });
    }
  });

  it("compares bodies in one canonical form, whatever the option order", () => {
    const a = {
      delivery_address: "x",
      delivery_lat: null,
      delivery_lng: null,
      notes: "",
      items: [{ menu_item_id: 1, quantity: 1, variant_id: null, option_ids: [3, 1, 2] }],
    };
    const b = { ...a, items: [{ option_ids: [1, 2, 3], variant_id: null, quantity: 1, menu_item_id: 1 }] };
    expect(sameBody(a, b)).toBe(true);
    expect(JSON.stringify(canonicalBody(b))).toBe(
      '{"delivery_address":"x","delivery_lat":null,"delivery_lng":null,"notes":"","items":[{"menu_item_id":1,"quantity":1,"variant_id":null,"option_ids":[1,2,3]}]}',
    );
    expect(sameBody(a, { ...a, notes: "بدون بصل" })).toBe(false);
    expect(sameBody({ ...a, payment_method: "cash" }, { ...a, payment_method: "instapay" })).toBe(false);
    expect(canonicalBody({ ...a, payment_method: "cash" }).payment_method).toBe("cash");
  });
});
