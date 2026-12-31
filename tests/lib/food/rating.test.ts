import { describe, expect, it } from "vitest";
import { draftFrom, ratingRequest, tagsFor, toRating, toRestaurantRating } from "@/lib/food/rating";
import { S } from "@/lib/strings";

const draft = (over = {}) => ({ food: 4, delivery: null, tags: [], comment: "", ...over });

describe("rating", () => {
  it("offers bad reasons for 1 to 3 stars, good ones for 4 and 5, none before", () => {
    expect(tagsFor("food", null)).toEqual([]);
    for (const n of [1, 2, 3]) expect(tagsFor("food", n)).toContain("food_cold");
    for (const n of [4, 5]) expect(tagsFor("food", n)).toContain("food_tasty");
    expect(tagsFor("delivery", 3)).toContain("delivery_late");
    expect(tagsFor("delivery", 4)).toEqual(["delivery_fast", "delivery_polite"]);
  });

  it("has words for every reason it offers", () => {
    for (const side of ["food", "delivery"] as const)
      for (const tag of [...tagsFor(side, 1), ...tagsFor(side, 5)]) expect(S.foodRatingTag[tag]).toBeTruthy();
  });

  it("needs the food's stars", () => {
    expect(ratingRequest(draft({ food: null }), false)).toBeNull();
    expect(ratingRequest(draft(), false)).toEqual({ food: 4, tags: [], comment: "" });
  });

  it("sends only the reasons that go with the scores as they are now", () => {
    const tags = ["food_cold", "food_tasty", "food_new_kind", "delivery_late"];
    // No delivery score: no delivery reasons.
    expect(ratingRequest(draft({ tags }), false)!.tags).toEqual(["food_tasty"]);
    expect(ratingRequest(draft({ food: 2, delivery: 1, tags, comment: "  بارد " }), false)).toEqual({
      food: 2,
      delivery: 1,
      tags: ["food_cold", "delivery_late"],
      comment: "بارد",
    });
  });

  it("never sends a delivery score for a pickup", () => {
    expect(ratingRequest(draft({ delivery: 5, tags: ["delivery_fast"] }), true)).toEqual({
      food: 4,
      tags: [],
      comment: "",
    });
  });

  it("reads an order's rating, whatever else it holds", () => {
    expect(toRating(null)).toBeNull();
    expect(toRating(undefined)).toBeNull();
    expect(toRating({ food: 9 })).toBeNull();
    expect(toRating({ food: 3, tags: ["x", 1], extra: true })).toEqual({
      food: 3,
      delivery: null,
      tags: ["x"],
      comment: "",
    });
    expect(draftFrom(null)).toEqual({ food: null, delivery: null, tags: [], comment: "" });
  });

  it("keeps apart a restaurant with too few ratings and one DorfSys says nothing about", () => {
    expect(toRestaurantRating(null)).toBeNull();
    expect(toRestaurantRating(undefined)).toBeUndefined();
    expect(toRestaurantRating({ average: "4" })).toBeUndefined();
    expect(toRestaurantRating({ average: 4.6, count: 23, new: 1 })).toEqual({ average: 4.6, count: 23 });
  });

  it("counts ratings in Arabic plural forms", () => {
    expect([1, 2, 5, 10, 11, 99, 100, 103].map(S.foodRatingCount)).toEqual([
      "تقييم واحد",
      "تقييمين",
      "٥ تقييمات",
      "١٠ تقييمات",
      "١١ تقييم",
      "٩٩ تقييم",
      "١٠٠ تقييم",
      "١٠٣ تقييمات",
    ]);
  });
});
