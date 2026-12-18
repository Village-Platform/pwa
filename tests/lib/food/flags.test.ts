import { describe, expect, it } from "vitest";
import { foodFlags } from "@/lib/food/flags";

const config = (features: Record<string, boolean>, url: string | null = "https://api.dorfsys.com") => ({
  features,
  dorfsys_api_url: url,
});

describe("foodFlags", () => {
  it("is unknown while the config is", () => {
    expect(foodFlags(null)).toEqual({ tab: null, ordering: null });
  });

  it.each([
    [{}, false, false],
    [{ food_browsing: true }, true, false],
    [{ food_ordering: true }, true, true],
    [{ food_browsing: true, food_ordering: true }, true, true],
  ])("%j → tab %s, ordering %s", (features, tab, ordering) => {
    expect(foodFlags(config(features))).toEqual({ tab, ordering });
  });

  it("is off without a DorfSys URL", () => {
    expect(foodFlags(config({ food_browsing: true, food_ordering: true }, " "))).toEqual({
      tab: false,
      ordering: false,
    });
    expect(foodFlags(config({ food_browsing: true, food_ordering: true }, null))).toEqual({
      tab: false,
      ordering: false,
    });
  });
});
