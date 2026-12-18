import { describe, expect, it } from "vitest";
import type { EmergencyDirectoryDto, EmergencyNumberDto } from "@/api/types";
import { BUNDLED_EMERGENCY } from "@/features/emergency/bundled";
import {
  categoriesFor,
  foldArabic,
  homeShortcuts,
  iconKey,
  isEmpty,
  toDirectory,
} from "@/features/emergency/directory";

const num = (over: Partial<EmergencyNumberDto> = {}): EmergencyNumberDto => ({
  id: 1,
  name: "الإسعاف",
  number: "123",
  alternative_number: null,
  icon: "ambulance",
  tags: [],
  show_on_home: false,
  home_label: "الإسعاف",
  ...over,
});

const bundled = toDirectory(BUNDLED_EMERGENCY);
const names = (cats: ReturnType<typeof categoriesFor>) => cats.flatMap((c) => c.contacts.map((x) => x.name));
const all = (dir = bundled) => dir.categories.flatMap((c) => c.contacts);

describe("toDirectory", () => {
  it("drops numbers with a blank number, and the sections left empty", () => {
    const dir = toDirectory({
      categories: [
        { key: "critical", name: "حرجة", numbers: [num({ id: 1 }), num({ id: 2, number: "  " })] },
        { key: "other", name: "أخرى", numbers: [num({ id: 3, number: "" })] },
      ],
      filters: [],
    });
    expect(dir.categories.map((c) => c.key)).toEqual(["critical"]);
    expect(dir.categories[0].contacts.map((c) => c.id)).toEqual(["1"]);
  });

  it("turns unknown or missing icons into a phone, ignoring case for known ones", () => {
    expect(iconKey("rocket")).toBe("phone");
    expect(iconKey(null)).toBe("phone");
    expect(iconKey(undefined)).toBe("phone");
    expect(iconKey("POLICE")).toBe("police");
    const dir = toDirectory({ categories: [{ key: "x", name: "x", numbers: [num({ icon: "rocket" })] }], filters: [] });
    expect(all(dir)[0].icon).toBe("phone");
  });

  it("falls back to the name for a blank Home label, and to null for a blank alternative", () => {
    const dir = toDirectory({
      categories: [
        {
          key: "x",
          name: "x",
          numbers: [
            num({ id: 1, home_label: " ", alternative_number: " " }),
            num({ id: 2, home_label: null, alternative_number: "0133" }),
          ],
        },
      ],
      filters: [],
    });
    const [a, b] = all(dir);
    expect(a.homeLabel).toBe("الإسعاف");
    expect(a.alternative).toBeNull();
    expect(b.homeLabel).toBe("الإسعاف");
    expect(b.alternative).toBe("0133");
  });

  it("marks only the critical section and its numbers as critical", () => {
    expect(bundled.categories.map((c) => c.critical)).toEqual([true, false, false, false]);
    expect(all().filter((c) => c.critical)).toHaveLength(5);
  });

  it("keeps the server's ids as strings and its filters as chips", () => {
    expect(all()[0].id).toBe("-1");
    expect(bundled.filters[0]).toEqual({ key: "immediate", label: "طوارئ فورية" });
  });

  it("treats a directory with no sections as empty", () => {
    expect(isEmpty(toDirectory({ categories: [], filters: [] }))).toBe(true);
    expect(isEmpty(toDirectory({} as EmergencyDirectoryDto))).toBe(true);
    expect(isEmpty(bundled)).toBe(false);
  });
});

describe("bundled directory", () => {
  it("has the 4 sections in order with 20 numbers", () => {
    expect(bundled.categories.map((c) => c.key)).toEqual(["critical", "local_services", "utilities", "other"]);
    expect(all()).toHaveLength(20);
  });

  it("has 3 Home shortcuts and 5 filters", () => {
    expect(homeShortcuts(bundled).map((c) => c.homeLabel)).toEqual(["الإسعاف", "النجدة", "المطافئ"]);
    expect(bundled.filters.map((f) => f.key)).toEqual(["immediate", "local_services", "utilities", "roads", "health"]);
  });

  it("has digits-only numbers and unique ids", () => {
    for (const c of all()) {
      expect(c.number).toMatch(/^\d+$/);
      if (c.alternative) expect(c.alternative).toMatch(/^\d+$/);
    }
    const ids = all().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("only uses tags that have a filter", () => {
    const keys = new Set(bundled.filters.map((f) => f.key));
    for (const c of all()) for (const t of c.tags) expect(keys.has(t)).toBe(true);
  });
});

describe("categoriesFor", () => {
  it("returns everything for no filter and no query", () => {
    expect(names(categoriesFor(bundled, null))).toHaveLength(20);
  });

  it("ignores the alef form", () => {
    expect(names(categoriesFor(bundled, null, "اسعاف"))).toEqual(["الإسعاف"]);
  });

  it("ignores taa marbuta / haa", () => {
    expect(names(categoriesFor(bundled, null, "مياة"))).toEqual(["طوارئ مياه الشرب بالقليوبية", "مياه الشرب"]);
  });

  it("ignores alef maqsura / yaa", () => {
    const dir = toDirectory({ categories: [{ key: "x", name: "x", numbers: [num({ name: "مستشفى" })] }], filters: [] });
    expect(names(categoriesFor(dir, null, "مستشفي"))).toEqual(["مستشفى"]);
  });

  it("matches numbers typed in Arabic-Indic or Persian digits", () => {
    expect(names(categoriesFor(bundled, null, "١٢٣"))).toEqual(["الإسعاف"]);
    expect(names(categoriesFor(bundled, null, "۱۲۳"))).toEqual(["الإسعاف"]);
  });

  it("matches part of a number and the alternative number", () => {
    expect(names(categoriesFor(bundled, null, "2979"))).toEqual(["غرفة عمليات محافظة القليوبية"]);
    expect(names(categoriesFor(bundled, null, "16474"))).toEqual(["الرعاية الحرجة والعاجلة"]);
  });

  it("ignores diacritics, tatweel, case and extra spaces in the query", () => {
    expect(names(categoriesFor(bundled, null, "  الإِسْعَـــاف "))).toEqual(["الإسعاف"]);
    expect(names(categoriesFor(bundled, null, "شرطة   المرور"))).toEqual(["شرطة المرور"]);
  });

  it("does not match numbers for a query without digits", () => {
    expect(names(categoriesFor(bundled, null, "xyz"))).toEqual([]);
  });

  it("filters by tag and drops sections left empty", () => {
    const cats = categoriesFor(bundled, "roads");
    expect(cats.map((c) => c.key)).toEqual(["other"]);
    expect(names(cats)).toEqual(["شرطة المرور", "نجدة الطرق السريعة"]);
  });

  it("combines the filter and the query", () => {
    expect(names(categoriesFor(bundled, "health", "طوخ"))).toEqual(["مستشفى طوخ المركزي"]);
    expect(names(categoriesFor(bundled, "roads", "طوخ"))).toEqual([]);
  });

  it("leaves out excluded ids", () => {
    const cats = categoriesFor(bundled, null, "", new Set(["-1", "-2", "-3"]));
    expect(names(cats)).toHaveLength(17);
    expect(names(cats)).not.toContain("الإسعاف");
  });

  it("returns no sections when nothing matches", () => {
    expect(categoriesFor(bundled, null, "مفيش حاجة كده")).toEqual([]);
  });
});

describe("foldArabic", () => {
  it("unifies alef forms", () => {
    expect(foldArabic("أإآٱا")).toBe("ااااا");
  });

  it("turns taa marbuta into haa and alef maqsura into yaa", () => {
    expect(foldArabic("مياة")).toBe("مياه");
    expect(foldArabic("مستشفى")).toBe("مستشفي");
  });

  it("turns Arabic-Indic and Persian digits into Western digits", () => {
    expect(foldArabic("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(foldArabic("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
  });

  it("removes tatweel and diacritics (fathatan to sukun)", () => {
    expect(foldArabic("مـــرور")).toBe("مرور");
    expect(foldArabic("ًبٌبٍبَبُبِبّبْ")).toBe("ب".repeat(7));
  });

  it("trims, lowercases and collapses whitespace", () => {
    expect(foldArabic("  Police \t  Station\n ")).toBe("police station");
  });
});
