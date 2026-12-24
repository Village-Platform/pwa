import { describe, expect, it } from "vitest";
import { matchingNumbers, matchingRestaurants } from "@/features/search/localResults";
import { toDirectory } from "@/features/emergency/directory";
import type { FoodRestaurant } from "@/api/types";

const place = (slug: string, name: string) => ({ slug, name, name_ar: null }) as FoodRestaurant;
const directory = (names: string[]) =>
  toDirectory({
    categories: [
      {
        key: "critical",
        name: "طوارئ",
        numbers: names.map((name, id) => ({ id, name, number: `12${id}`, tags: [] })),
      },
    ],
    filters: [],
  } as unknown as Parameters<typeof toDirectory>[0]);

describe("matchingRestaurants", () => {
  it("finds a restaurant by part of its name, whatever the spelling", () => {
    const all = [place("a", "بيتزا هوا"), place("b", "كشري القهوة")];
    expect(matchingRestaurants(all, "بيتزا").map((r) => r.slug)).toEqual(["a"]);
    expect(matchingRestaurants(all, "قهوه").map((r) => r.slug)).toEqual(["b"]);
  });

  it("gives nothing without words, and never more than 4", () => {
    const all = Array.from({ length: 6 }, (_, i) => place(String(i), `بيتزا ${i}`));
    expect(matchingRestaurants(all, "بيتزا")).toHaveLength(4);
    expect(matchingRestaurants(all, "  ")).toEqual([]);
    expect(matchingRestaurants(all, "ـ")).toEqual([]); // a lone tatweel folds to nothing
  });
});

describe("matchingNumbers", () => {
  it("finds a number by part of its name, whatever the spelling", () => {
    expect(matchingNumbers(directory(["الإسعاف", "المطافي"]), "اسعاف").map((c) => c.name)).toEqual(["الإسعاف"]);
  });

  it("matches the phone number only when the words are a number", () => {
    const dir = directory(["الإسعاف", "المطافي"]); // 120, 121
    expect(matchingNumbers(dir, "ايفون 12")).toEqual([]);
    expect(matchingNumbers(dir, "١٢١").map((c) => c.name)).toEqual(["المطافي"]);
  });

  it("gives nothing without words, and never more than 4", () => {
    const dir = directory(Array.from({ length: 6 }, (_, i) => `مستشفى ${i}`));
    expect(matchingNumbers(dir, "مستشفى")).toHaveLength(4);
    expect(matchingNumbers(dir, " ")).toEqual([]);
    expect(matchingNumbers(dir, "ـ")).toEqual([]);
  });
});
