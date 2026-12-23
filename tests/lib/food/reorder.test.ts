import { describe, expect, it } from "vitest";
import type { FoodItem, FoodMenu, FoodOrderLine } from "@/api/types";
import { MAX_ITEMS } from "@/lib/food/cart";
import { reorderLines } from "@/lib/food/reorder";

const tea: FoodItem = {
  id: 1,
  name: "شاي",
  description: "",
  price_cents: 1500,
  photo_url: null,
  variants: [],
  option_groups: [],
};
const pizza: FoodItem = {
  id: 2,
  name: "بيتزا",
  description: "",
  price_cents: 9000,
  photo_url: null,
  variants: [
    { id: 21, name: "M", name_ar: "وسط", price_cents: 9000 },
    { id: 22, name: "L", name_ar: "كبير", price_cents: 12000 },
  ],
  option_groups: [
    {
      id: 31,
      name: "العجينة",
      required: true,
      max_choices: 1,
      options: [
        { id: 311, name: "رفيعة", price_delta_cents: 0 },
        { id: 312, name: "سميكة", price_delta_cents: 500 },
      ],
    },
    {
      id: 32,
      name: "إضافات",
      required: false,
      max_choices: 2,
      options: [
        { id: 321, name: "جبنة", price_delta_cents: 1000 },
        { id: 322, name: "زيتون", price_delta_cents: 700 },
      ],
    },
  ],
};
const menu: FoodMenu = { restaurant_slug: "r", categories: [{ id: 1, name: "الكل", items: [tea, pizza] }] };

const option = (id: number | null) => ({ menu_option_id: id, group_name: "", name: "", price_delta_cents: 0 });
const line = (over: Partial<FoodOrderLine>): FoodOrderLine => ({
  menu_item_id: null,
  name: "",
  quantity: 1,
  unit_price_cents: 0,
  variant: null,
  options: [],
  ...over,
});
const size = (id: number | null) => ({ id, name: "", name_ar: "" });

describe("reorderLines", () => {
  it("rebuilds every line at today's names and prices", () => {
    const result = reorderLines(
      {
        items: [
          line({ menu_item_id: 1, name: "old name", quantity: 2, unit_price_cents: 100 }),
          line({ menu_item_id: 2, variant: size(22), options: [option(312), option(321)] }),
        ],
      },
      menu,
    );
    expect(result.changed).toBe(false);
    expect(result.lines.map((l) => [l.name, l.unitPriceCents, l.quantity])).toEqual([
      ["شاي", 1500, 2],
      ["بيتزا", 12000 + 500 + 1000, 1],
    ]);
    expect(result.lines[1].optionIds).toEqual([312, 321]);
  });

  it("leaves out an item that is gone or has no id", () => {
    const result = reorderLines(
      { items: [line({ menu_item_id: 99 }), line({ menu_item_id: null }), line({ menu_item_id: 1 })] },
      menu,
    );
    expect(result.changed).toBe(true);
    expect(result.lines.map((l) => l.menuItemId)).toEqual([1]);
  });

  it("leaves out a line whose size is gone or was never picked", () => {
    const result = reorderLines(
      {
        items: [
          line({ menu_item_id: 2, variant: size(null), options: [option(311)] }),
          line({ menu_item_id: 2, options: [option(311)] }),
        ],
      },
      menu,
    );
    expect(result).toEqual({ lines: [], changed: true });
  });

  it("leaves out only the extra that is gone", () => {
    const result = reorderLines(
      { items: [line({ menu_item_id: 2, variant: size(21), options: [option(311), option(null), option(322)] })] },
      menu,
    );
    expect(result.changed).toBe(true);
    expect(result.lines[0].optionIds).toEqual([311, 322]);
  });

  it("leaves out a line when a required group is left empty", () => {
    const result = reorderLines(
      { items: [line({ menu_item_id: 2, variant: size(21), options: [option(null), option(321)] })] },
      menu,
    );
    expect(result).toEqual({ lines: [], changed: true });
  });

  it("merges equal lines and stops at the cart limit", () => {
    const result = reorderLines(
      { items: [line({ menu_item_id: 1, quantity: 20 }), line({ menu_item_id: 1, quantity: 20 })] },
      menu,
    );
    expect(result.changed).toBe(true);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0].quantity).toBe(MAX_ITEMS);
  });
});
