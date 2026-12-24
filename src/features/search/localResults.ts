import type { FoodRestaurant } from "../../api/types";
import { foodSearchKey, restaurantMatches } from "../../lib/food/search";
import { categoriesFor, foldArabic, type EmergencyContact, type EmergencyDirectory } from "../emergency/directory";

// The two kinds `GET /search` leaves out, matched on the device: the app already holds both lists.

const LIMIT = 4;

export function matchingRestaurants(all: FoodRestaurant[], q: string): FoodRestaurant[] {
  const key = foodSearchKey(q);
  // An empty key matches everything, here that would be no search at all.
  return key === "" ? [] : all.filter((r) => restaurantMatches(r, key)).slice(0, LIMIT);
}

export function matchingNumbers(dir: EmergencyDirectory, q: string): EmergencyContact[] {
  const text = foldArabic(q);
  if (text === "") return [];
  // categoriesFor also looks for the query's digits in the phone numbers: right for «122», but «ايفون 12»
  // would bring up the ambulance. With letters typed, only the name counts.
  const byName = /\p{L}/u.test(text);
  return categoriesFor(dir, null, q)
    .flatMap((c) => c.contacts)
    .filter((c) => !byName || foldArabic(c.name).includes(text))
    .slice(0, LIMIT);
}
