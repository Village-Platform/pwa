import { afterEach, describe, expect, it, vi } from "vitest";
import { Api } from "@/api/endpoints";
import { wantedBody } from "@/api/realEstate";
import {
  EMPTY_WANTED,
  isHome,
  marketSearch,
  newMatchesText,
  wantedComplete,
  wantedInput,
  type WantedDraft,
} from "@/features/market/wanted";
import { savedSearchTarget } from "@/lib/market";
import { S } from "@/lib/strings";
import { json, sent } from "../../helpers";

const draft = (over: Partial<WantedDraft> = {}): WantedDraft => ({
  ...EMPTY_WANTED,
  categoryId: 10,
  subTypeKey: "flat",
  title: "مطلوب شقة إيجار لعريس",
  ...over,
});

describe("the wanted form's rules", () => {
  it("needs a type and a title of 5 to 80 characters", () => {
    expect(wantedComplete(draft())).toBe(true);
    expect(wantedComplete(draft({ categoryId: null }))).toBe(false);
    expect(wantedComplete(draft({ title: " شقة " }))).toBe(false);
    expect(wantedComplete(draft({ title: "أ".repeat(81) }))).toBe(false);
  });

  it("asks rooms and furnishing for a flat or a house only", () => {
    expect(isHome({ subTypeKey: "house" })).toBe(true);
    expect(isHome({ subTypeKey: "farm_land" })).toBe(false);
    const land = wantedInput(draft({ subTypeKey: "farm_land", rooms: 3, furnishing: "empty" }));
    expect(land.attributes).toEqual({});
    expect(wantedInput(draft({ rooms: 2, furnishing: "empty" })).attributes).toEqual({
      rooms: "2",
      furnishing: "empty",
    });
  });

  it("reads Arabic digits and leaves unreadable numbers out", () => {
    const input = wantedInput(draft({ budget: "٢٠٠٠", areaMin: "٩٠", areaMax: "abc", areaUnit: "qirat" }));
    expect(input).toMatchObject({ budgetMax: 2000, areaMin: 90, areaMax: null, areaUnit: "qirat" });
  });

  it("sends only what was filled in, trimmed (docs/real-estate-api.md)", () => {
    expect(wantedBody(wantedInput(draft({ title: "  مطلوب شقة  ", details: "  " })))).toEqual({
      wanted_request: { category_id: 10, deal_type: "rent", title: "مطلوب شقة" },
    });
    const full = wantedInput(
      draft({ dealType: "buy", details: "دور أول", budget: "2000", areaMin: "90", areaMax: "140", rooms: 2 }),
    );
    expect(wantedBody(full).wanted_request).toEqual({
      category_id: 10,
      deal_type: "buy",
      title: "مطلوب شقة إيجار لعريس",
      details: "دور أول",
      budget_max: 2000,
      area_min: 90,
      area_max: 140,
      area_unit: "m2",
      attributes: { rooms: "2" },
    });
  });
});

describe("saved searches", () => {
  it("saves the market's type, deal and search words", () => {
    expect(marketSearch({ categoryId: 9 })).toEqual({ categoryId: 9, filters: {} });
    expect(marketSearch({ categoryId: 10, dealType: "rent", q: "  المدرسة " })).toEqual({
      categoryId: 10,
      filters: { deal_type: "rent", q: "المدرسة" },
    });
  });

  it("counts new matches the Android way", () => {
    expect(newMatchesText(0)).toBe("");
    expect(newMatchesText(1)).toBe(S.alerts.newOne);
    expect(newMatchesText(2)).toBe(S.alerts.newTwo);
    expect(newMatchesText(5)).toBe(S.alerts.newMany("٥"));
  });

  it("opens an alert's results from a push, or the alerts tab without an id", () => {
    expect(savedSearchTarget("90")).toBe("/market/alerts/90");
    expect(savedSearchTarget(null)).toBe("/market/wanted?tab=alerts");
  });
});

describe("the real estate endpoints", () => {
  afterEach(() => vi.restoreAllMocks());

  it("calls the contract's paths and bodies", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: {} }));
    await Api.saveSearch(10, { deal_type: "rent" });
    expect(sent(spy).url.pathname).toMatch(/\/me\/saved_searches$/);
    expect(JSON.parse(String(sent(spy).init.body))).toEqual({
      saved_search: { category_id: 10, filters: { deal_type: "rent" } },
    });
    await Api.setSavedSearchEnabled(90, false);
    expect(sent(spy).init.method).toBe("PATCH");
    expect(JSON.parse(String(sent(spy).init.body))).toEqual({ saved_search: { is_enabled: false } });
    await Api.openSavedSearch(90);
    expect(sent(spy).url.pathname).toMatch(/\/me\/saved_searches\/90\/open$/);
    await Api.closeWanted(198);
    expect(sent(spy).url.pathname).toMatch(/\/me\/wanted_requests\/198\/close$/);
    expect(sent(spy).init.method).toBe("POST");
    await Api.wantedContact(198);
    expect(sent(spy).url.pathname).toMatch(/\/wanted_requests\/198\/contact$/);
  });

  it("sends a saved search's filters with the listings, the named ones first", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: [], meta: {} }));
    await Api.listings({ categoryId: 10, extra: { deal_type: "rent", rooms: "2,3", max_price: "2500" } });
    const q = sent(spy).url.searchParams;
    expect(q.get("category_id")).toBe("10");
    expect(q.get("deal_type")).toBe("rent");
    expect(q.get("rooms")).toBe("2,3");
    expect(q.get("max_price")).toBe("2500");
    expect(q.get("sort")).toBe("newest");
    await Api.listings({ categoryId: 10, dealType: "sale", extra: { deal_type: "rent" } });
    expect(sent(spy).url.searchParams.get("deal_type")).toBe("sale");
  });
});
