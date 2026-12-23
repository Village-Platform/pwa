import type { FoodItem, FoodRestaurant } from "../../api/types";

// Search over what is already loaded (Android data/food/FoodSearch.kt): tens of restaurants, one menu.

/**
 * Text as people type it when searching: lower case, no tashkeel or tatweel, and the letters that are
 * written either way folded together (أ إ آ → ا, ة → ه, ى → ي), so «قهوه» finds «قهوة».
 */
export const foodSearchKey = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");

/** `key` is a foodSearchKey; an empty one matches everything. */
export const restaurantMatches = (r: Pick<FoodRestaurant, "name" | "name_ar">, key: string) =>
  key === "" || foodSearchKey(r.name).includes(key) || foodSearchKey(r.name_ar ?? "").includes(key);

export const itemMatches = (item: Pick<FoodItem, "name" | "description">, key: string) =>
  key === "" || foodSearchKey(item.name).includes(key) || foodSearchKey(item.description).includes(key);
