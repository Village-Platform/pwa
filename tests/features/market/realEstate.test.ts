import { describe, expect, it } from "vitest";
import { listingFormData } from "@/api/market";
import {
  attributeValid,
  changesReviewedFields,
  draftFrom,
  EMPTY_DRAFT,
  hasChanges,
  isComplete,
  joinSahm,
  parseNumber,
  splitSahm,
  toInput,
  type FormPhoto,
  type ListingDraft,
} from "@/features/market/listingDraft";
import { canEditListing, FILTER_STATUSES, metaLine } from "@/features/market/myListings";
import { dealLabel, isRealEstate, priceOf, priceSpokenOf } from "@/lib/market";
import type { AttributeDefinition, CategoryForm } from "@/api/types";

// The flat form of docs/real-estate-api.md, trimmed.
const def = (d: Partial<AttributeDefinition> & Pick<AttributeDefinition, "key" | "type">): AttributeDefinition => ({
  label: d.key,
  unit: null,
  required: false,
  sort_order: 0,
  options: null,
  min: null,
  max: null,
  integer: null,
  deal_type: null,
  ...d,
});

const flatForm: CategoryForm = {
  category: { id: 10, name: "شقة", icon: "flat", position: 0, key: "flat", parent_id: 9, max_images: 10 },
  attributes: [
    def({
      key: "papers_status",
      type: "enum",
      required: true,
      options: [
        { value: "registered", label: "مسجل" },
        { value: "possession", label: "حيازة" },
      ],
    }),
    def({ key: "area_m2", type: "number", required: true, min: 5, max: 100000, integer: true }),
    def({ key: "meters", type: "multi_enum", options: [{ value: "water", label: "مياه" }] }),
    def({ key: "deposit", type: "number", min: 0, integer: true, deal_type: "rent" }),
  ],
  real_estate: true,
  deal_types: [
    { value: "sale", label: "البيع" },
    { value: "rent", label: "الإيجار" },
  ],
  rent_periods: [{ value: "monthly", label: "شهري" }],
  advertiser_types: [{ value: "owner", label: "المالك" }],
  price_units: {
    sale: [
      { value: "total", label: "إجمالي" },
      { value: "per_m2", label: "المتر" },
    ],
    rent: [
      { value: "per_month", label: "الشهر" },
      { value: "total", label: "إجمالي" },
    ],
  },
  listing_days: 60,
};

const photo: FormPhoto = {
  kind: "new",
  key: "a",
  blob: new Blob(["x"]),
  preview: "blob:a",
  source: new File(["x"], "a.jpg"),
};

const flat: ListingDraft = {
  ...EMPTY_DRAFT,
  title: "شقة للإيجار",
  categoryId: 10,
  price: "٢٥٠٠",
  dealType: "rent",
  advertiserType: "owner",
  priceUnit: "per_month",
  locationArea: "شارع المدرسة",
  attributes: { papers_status: "registered", area_m2: "١٢٠", meters: ["water"], deposit: "5000" },
  photos: [photo],
};

describe("real estate prices", () => {
  it("shows the server's text for real estate and the usual price elsewhere", () => {
    const re = { price: 2500, price_type: "fixed", deal_type: "rent" as const, price_text: "٢٬٥٠٠ ج شهرياً" };
    expect(isRealEstate(re)).toBe(true);
    expect(priceOf(re)).toBe("٢٬٥٠٠ ج شهرياً");
    expect(priceSpokenOf(re)).toBe("٢٬٥٠٠ جنيه شهرياً");
    expect(priceOf({ price: 4500, price_type: "fixed", deal_type: null, price_text: "x" })).toBe("٤٬٥٠٠ ج");
    expect(dealLabel("sale")).toBe("للبيع");
    expect(dealLabel(null)).toBe("");
  });
});

describe("real estate draft", () => {
  it("reads numbers in any digits, with a decimal point", () => {
    expect(parseNumber("١٢٠")).toBe(120);
    expect(parseNumber("12.5")).toBe(12.5);
    expect(parseNumber("١٢٫٥")).toBe(12.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("12ب")).toBeNull();
  });

  it("checks each field against its definition", () => {
    const [papers, area, meters] = flatForm.attributes;
    expect(attributeValid(papers, null)).toBe(false);
    expect(attributeValid(papers, "registered")).toBe(true);
    expect(attributeValid(papers, "stolen")).toBe(false);
    expect(attributeValid(area, "3")).toBe(false);
    expect(attributeValid(area, "120.5")).toBe(false);
    expect(attributeValid(area, "120")).toBe(true);
    expect(attributeValid(meters, [])).toBe(true);
    expect(attributeValid(meters, ["gas"])).toBe(false);
  });

  it("waits for the sub-type, its form, the deal fields and the required attributes", () => {
    expect(isComplete(flat, { form: flatForm, maxPhotos: 10 })).toBe(true);
    expect(isComplete(flat, { parent: true })).toBe(false);
    expect(isComplete({ ...flat, advertiserType: null }, { form: flatForm })).toBe(false);
    // per_month is not a sale unit.
    expect(isComplete({ ...flat, dealType: "sale" }, { form: flatForm })).toBe(false);
    // A rent priced in total needs its period.
    expect(isComplete({ ...flat, priceUnit: "total" }, { form: flatForm })).toBe(false);
    expect(isComplete({ ...flat, priceUnit: "total", rentPeriod: "monthly" }, { form: flatForm })).toBe(true);
    expect(isComplete({ ...flat, attributes: { ...flat.attributes, area_m2: "" } }, { form: flatForm })).toBe(false);
    expect(isComplete({ ...flat, priceType: "free" }, { form: flatForm })).toBe(false);
  });

  it("sends the fields of the deal, parsed, and clears the rest", () => {
    const sale = {
      ...flat,
      dealType: "sale" as const,
      priceUnit: "per_m2" as const,
      attributes: { ...flat.attributes, old: "x" },
    };
    expect(toInput(sale, flatForm).realEstate).toEqual({
      dealType: "sale",
      rentPeriod: null,
      advertiserType: "owner",
      priceUnit: "per_m2",
      locationArea: "شارع المدرسة",
      // deposit is rent only; an unknown key is emptied.
      attributes: { papers_status: "registered", area_m2: 120, meters: ["water"], deposit: null, old: null },
    });
    // per_month says the period itself.
    expect(toInput(flat, flatForm).realEstate?.rentPeriod).toBe("monthly");
    expect(toInput({ ...flat, categoryId: 2 }).realEstate).toBeNull();
  });

  it("builds the multipart body without a condition", () => {
    const form = listingFormData(toInput(flat, flatForm), []);
    expect(form.get("listing[condition]")).toBeNull();
    expect(form.get("listing[deal_type]")).toBe("rent");
    expect(form.get("listing[price_unit]")).toBe("per_month");
    expect(form.get("listing[rent_period]")).toBe("monthly");
    expect(form.get("listing[location_area]")).toBe("شارع المدرسة");
    expect(form.get("listing[attributes][area_m2]")).toBe("120");
    expect(form.getAll("listing[attributes][meters][]")).toEqual(["water"]);
    expect(form.get("listing[price]")).toBe("2500");
  });

  it("fills an edit from the listing and spots the reviewed changes", () => {
    const loaded = draftFrom({
      title: "شقة",
      category: { id: 10, name: "شقة", icon: "flat" },
      condition: null,
      price_type: "fixed",
      price: 2500,
      description: "",
      location_note: null,
      images: [],
      deal_type: "rent",
      rent_period: "monthly",
      advertiser_type: "owner",
      price_unit: "per_month",
      location_area: "حوض الشيخ",
      attributes: { area_m2: 120, meters: ["water"] },
    });
    expect(loaded).toMatchObject({ dealType: "rent", locationArea: "حوض الشيخ", attributes: { area_m2: "120" } });
    const edited = { ...loaded, attributes: { ...loaded.attributes, area_m2: "130" } };
    expect(hasChanges(edited, loaded)).toBe(true);
    expect(changesReviewedFields(edited, loaded)).toBe(true);
    // The area name is not reviewed.
    expect(changesReviewedFields({ ...loaded, locationArea: "x" }, loaded)).toBe(false);
    expect(hasChanges({ ...loaded, attributes: { ...loaded.attributes } }, loaded)).toBe(false);
  });

  it("converts farm land between فدان، قيراط and سهم", () => {
    expect(joinSahm(1, 3, 0)).toBe(648);
    expect(splitSahm(648)).toEqual([1, 3, 0]);
    expect(splitSahm(290)).toEqual([0, 12, 2]);
  });
});

describe("rented listings", () => {
  it("are closed deals the owner can still edit", () => {
    expect(FILTER_STATUSES.sold).toContain("rented");
    expect(canEditListing({ status: "rented" })).toBe(true);
    const now = new Date("2026-12-19T12:00:00Z");
    expect(metaLine({ status: "rented", rented_at: "2026-12-18T12:00:00Z" } as never, now)).toBe("اتأجر امبارح");
  });
});
