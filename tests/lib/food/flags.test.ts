import { describe, expect, it } from "vitest";
import { foodFlags } from "@/lib/food/flags";

const config = (features: Record<string, boolean>, url: string | null = "https://api.dorfsys.com") => ({
  features,
  dorfsys_api_url: url,
});

describe("foodFlags", () => {
  it("is unknown while the config is", () => {
    expect(foodFlags(null)).toEqual({ tab: null, ordering: null, guestOrdering: null, mayOrder: null });
  });

  it.each([
    [{}, false, false, false, false],
    [{ food_browsing: true }, true, false, false, false],
    [{ food_ordering: true }, true, true, false, true],
    [{ food_browsing: true, food_ordering: true }, true, true, false, true],
    [{ food_ordering: true, food_guest_ordering: true }, true, true, true, true],
    // What a guest gets: the backend answers food_ordering for accounts only.
    [{ food_browsing: true, food_ordering: false, food_guest_ordering: true }, true, false, true, true],
    // Never without the food section itself.
    [{ food_guest_ordering: true }, false, false, false, false],
  ])("%j → tab %s, ordering %s, guests %s, may order %s", (features, tab, ordering, guestOrdering, mayOrder) => {
    expect(foodFlags(config(features))).toEqual({ tab, ordering, guestOrdering, mayOrder });
  });

  it("is off without a DorfSys URL", () => {
    const all = { food_browsing: true, food_ordering: true, food_guest_ordering: true };
    const off = { tab: false, ordering: false, guestOrdering: false, mayOrder: false };
    expect(foodFlags(config(all, " "))).toEqual(off);
    expect(foodFlags(config(all, null))).toEqual(off);
  });
});
