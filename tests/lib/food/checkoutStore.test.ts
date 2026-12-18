import { describe, expect, it } from "vitest";
import { checkoutStore } from "@/lib/food/checkoutStore";
import { session } from "@/lib/session";
import { testUser } from "../../helpers";

const body = { delivery_address: "x", delivery_lat: null, delivery_lng: null, notes: "", items: [] };

describe("checkout store", () => {
  it("reads the address and the pending order back for their user only", () => {
    checkoutStore.saveAddress(1, { address: "شارع المدرسة", lat: 30.1, lng: 31.2 });
    checkoutStore.savePending({ userId: 1, slug: "pizza", idempotencyKey: "k".repeat(20), body });
    expect(checkoutStore.lastAddress(1)).toEqual({ address: "شارع المدرسة", lat: 30.1, lng: 31.2 });
    expect(checkoutStore.lastAddress(2)).toBeNull();
    expect(checkoutStore.pending(1)?.slug).toBe("pizza");
    expect(checkoutStore.pending(2)).toBeNull();
    checkoutStore.clearPending();
    expect(checkoutStore.pending(1)).toBeNull();
    expect(checkoutStore.lastAddress(1)).not.toBeNull();
  });

  it("is cleared on sign-out and on another account, not on the first sign-in", () => {
    session.clear();
    checkoutStore.saveAddress(1, { address: "a", lat: null, lng: null });
    session.signIn({ token: "t", user: testUser({ id: 1 }) });
    expect(checkoutStore.lastAddress(1)).not.toBeNull();
    session.signIn({ token: "t2", user: testUser({ id: 2 }) });
    expect(checkoutStore.lastAddress(1)).toBeNull();
    checkoutStore.saveAddress(2, { address: "b", lat: null, lng: null });
    checkoutStore.savePending({ userId: 2, slug: "pizza", idempotencyKey: "k".repeat(20), body });
    session.clear();
    expect(checkoutStore.lastAddress(2)).toBeNull();
    expect(checkoutStore.pending(2)).toBeNull();
  });
});
