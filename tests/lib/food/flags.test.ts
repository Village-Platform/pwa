import { describe, expect, it } from "vitest";
import { foodFlags } from "@/lib/food/flags";

const config = (features: Record<string, boolean>, url: string | null = "https://api.dorfsys.com") => ({
  features,
  dorfsys_api_url: url,
});

describe("foodFlags", () => {
  it("is unknown while the config is", () => {
    expect(foodFlags(null)).toEqual({ tab: null, ordering: null, guestOrdering: null });
  });

  it.each([
    [{}, false, false, false],
    [{ food_browsing: true }, true, false, false],
    [{ food_ordering: true }, true, true, false],
    [{ food_browsing: true, food_ordering: true }, true, true, false],
    [{ food_ordering: true, food_guest_ordering: true }, true, true, true],
    // Guests never order while ordering itself is off.
    [{ food_browsing: true, food_guest_ordering: true }, true, false, false],
  ])("%j → tab %s, ordering %s, guests %s", (features, tab, ordering, guestOrdering) => {
    expect(foodFlags(config(features))).toEqual({ tab, ordering, guestOrdering });
  });

  it("is off without a DorfSys URL", () => {
    const all = { food_browsing: true, food_ordering: true, food_guest_ordering: true };
    const off = { tab: false, ordering: false, guestOrdering: false };
    expect(foodFlags(config(all, " "))).toEqual(off);
    expect(foodFlags(config(all, null))).toEqual(off);
  });
});
