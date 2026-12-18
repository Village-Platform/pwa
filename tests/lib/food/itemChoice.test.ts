import { describe, expect, it } from "vitest";
import type { FoodItem } from "@/api/types";
import {
  initialChoice,
  isComplete,
  selectVariant,
  setQuantity,
  toggleOption,
  toLine,
  totalCents,
  unitPriceCents,
} from "@/lib/food/itemChoice";

const item = (over: Partial<FoodItem> = {}): FoodItem => ({
  id: 1,
  name: "بيتزا",
  description: "",
  price_cents: 5000,
  photo_url: null,
  variants: [],
  option_groups: [],
  ...over,
});
const sizes = [
  { id: 10, name: "Small", name_ar: "صغير", price_cents: 5000 },
  { id: 11, name: "Large", name_ar: "", price_cents: 8000 },
];
const sauce = {
  id: 100,
  name: "صوص",
  required: true,
  max_choices: 1,
  options: [
    { id: 1, name: "رانش", price_delta_cents: 0 },
    { id: 2, name: "باربكيو", price_delta_cents: 500 },
  ],
};
const extras = {
  id: 200,
  name: "إضافات",
  required: false,
  max_choices: 2,
  options: [
    { id: 3, name: "جبنة", price_delta_cents: 1000 },
    { id: 4, name: "زيتون", price_delta_cents: 300 },
    { id: 5, name: "فلفل", price_delta_cents: 200 },
  ],
};

describe("ItemChoice", () => {
  it("preselects the only size, and no size when there are several", () => {
    expect(initialChoice(item({ variants: [sizes[0]] })).variantId).toBe(10);
    expect(initialChoice(item({ variants: sizes })).variantId).toBeNull();
  });

  it("keeps a required radio picked and replaces its pick", () => {
    let c = initialChoice(item({ option_groups: [sauce] }));
    c = toggleOption(c, 100, 1);
    c = toggleOption(c, 100, 1);
    expect(c.picked[100]).toEqual([1]);
    c = toggleOption(c, 100, 2);
    expect(c.picked[100]).toEqual([2]);
  });

  it("caps a checkbox group at max_choices and lets one be unticked", () => {
    let c = initialChoice(item({ option_groups: [extras] }));
    c = toggleOption(toggleOption(toggleOption(c, 200, 3), 200, 4), 200, 5);
    expect(c.picked[200]).toEqual([3, 4]);
    c = toggleOption(toggleOption(c, 200, 3), 200, 5);
    expect(c.picked[200]).toEqual([4, 5]);
  });

  it("prices the size plus the picked extras, times the quantity", () => {
    let c = initialChoice(item({ variants: sizes, option_groups: [sauce, extras] }));
    expect(unitPriceCents(c)).toBe(5000);
    c = toggleOption(toggleOption(selectVariant(c, 11), 100, 2), 200, 3);
    expect(unitPriceCents(c)).toBe(8000 + 500 + 1000);
    expect(totalCents(setQuantity(c, 3))).toBe(3 * 9500);
  });

  it("is complete with a size when there are sizes and every required group filled", () => {
    let c = initialChoice(item({ variants: sizes, option_groups: [sauce, extras] }));
    expect(isComplete(c)).toBe(false);
    c = selectVariant(c, 10);
    expect(isComplete(c)).toBe(false);
    c = toggleOption(c, 100, 1);
    expect(isComplete(c)).toBe(true);
    expect(isComplete(initialChoice(item()))).toBe(true);
  });

  it("makes the cart line with the size's display name", () => {
    const c = toggleOption(
      selectVariant(initialChoice(item({ variants: sizes, option_groups: [extras] })), 11),
      200,
      4,
    );
    expect(toLine(c)).toEqual({
      menuItemId: 1,
      name: "بيتزا",
      variantId: 11,
      variantName: "Large",
      optionIds: [4],
      optionNames: ["زيتون"],
      unitPriceCents: 8300,
      quantity: 1,
    });
  });
});
