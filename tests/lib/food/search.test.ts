import { describe, expect, it } from "vitest";
import { foodSearchKey, itemMatches, restaurantMatches } from "@/lib/food/search";

const restaurant = { name: "Pizza Hawa", name_ar: "بيتزا هوا – قهوة وأكل" };

describe("food search", () => {
  it("folds case, tashkeel and letters written either way", () => {
    expect(foodSearchKey("  PiZZa ")).toBe("pizza");
    expect(foodSearchKey("قَهْوَة")).toBe(foodSearchKey("قهوه"));
    expect(foodSearchKey("أكل")).toBe(foodSearchKey("اكل"));
    expect(foodSearchKey("مشوى")).toBe(foodSearchKey("مشوي"));
  });

  it("finds a restaurant by either name", () => {
    expect(restaurantMatches(restaurant, foodSearchKey("hawa"))).toBe(true);
    expect(restaurantMatches(restaurant, foodSearchKey("قهوه"))).toBe(true);
    expect(restaurantMatches(restaurant, foodSearchKey("كشري"))).toBe(false);
    expect(restaurantMatches({ name: "X", name_ar: null }, foodSearchKey("   "))).toBe(true);
  });

  it("finds an item by name or description", () => {
    const item = { name: "شاورما", description: "فراخ مع ثومية" };
    expect(itemMatches(item, foodSearchKey("ثوميه"))).toBe(true);
    expect(itemMatches(item, foodSearchKey("لحمة"))).toBe(false);
  });
});
