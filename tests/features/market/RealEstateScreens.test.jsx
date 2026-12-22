import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Market from "@/features/market/Market.jsx";
import ListingForm from "@/features/market/ListingForm.jsx";
import Listing from "@/features/market/Listing.jsx";
import { __resetListingCategoriesForTest } from "@/api/market";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { FakeXhr, json, testUser } from "../../helpers";

vi.mock("@/lib/images", async (importOriginal) => ({
  ...(await importOriginal()),
  loadImage: vi.fn(async () => ({ width: 10, height: 10, close() {} })),
  encodeImage: vi.fn(async () => new Blob(["webp"], { type: "image/webp" })),
}));

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const FLAT_TYPE = {
  id: 10,
  name: "شقة",
  icon: "flat",
  position: 0,
  key: "flat",
  parent_id: 9,
  max_images: 10,
  sub_types: [],
};
const CATEGORIES = [
  { id: 2, name: "أجهزة", icon: "appliances", position: 1, key: null, parent_id: null, max_images: 5, sub_types: [] },
  {
    id: 9,
    name: "عقارات وأراضي",
    icon: "real_estate",
    position: 9,
    key: "real_estate",
    parent_id: null,
    max_images: 10,
    sub_types: [FLAT_TYPE, { ...FLAT_TYPE, id: 12, name: "أرض زراعية", key: "farm_land" }],
  },
];
const FLAT = {
  id: 1163,
  title: "شقة للإيجار",
  price: 2500,
  price_type: "fixed",
  condition: null,
  cover_thumb_url: null,
  category: { id: 10, name: "شقة", icon: "flat", key: "flat", parent_id: 9 },
  location_note: null,
  created_at: new Date().toISOString(),
  is_favorite: false,
  sub_type: "flat",
  deal_type: "rent",
  advertiser_type: "broker",
  price_unit: "per_month",
  location_area: "شارع المدرسة",
  is_inspected: true,
  price_text: "٢٬٥٠٠ ج شهرياً",
  area_display: ["١٢٠ م²"],
  facts: ["٣ أوض", "١٢٠ م²", "مفروشة"],
};
const FORM = {
  category: FLAT_TYPE,
  attributes: [
    {
      key: "papers_status",
      type: "enum",
      label: "الورق",
      unit: null,
      required: true,
      sort_order: 0,
      options: [
        { value: "registered", label: "مسجل" },
        { value: "preliminary_contract", label: "عقد ابتدائي" },
        { value: "possession", label: "حيازة" },
        { value: "power_of_attorney", label: "توكيل" },
      ],
      min: null,
      max: null,
      integer: null,
      deal_type: null,
    },
    {
      key: "area_m2",
      type: "number",
      label: "المساحة",
      unit: "م²",
      required: true,
      sort_order: 1,
      options: null,
      min: 5,
      max: 100000,
      integer: true,
      deal_type: null,
    },
  ],
  real_estate: true,
  deal_types: [
    { value: "sale", label: "البيع" },
    { value: "rent", label: "الإيجار" },
  ],
  rent_periods: [{ value: "monthly", label: "شهري" }],
  advertiser_types: [
    { value: "owner", label: "المالك" },
    { value: "broker", label: "سمسار" },
  ],
  price_units: { sale: [{ value: "total", label: "إجمالي" }], rent: [{ value: "per_month", label: "الشهر" }] },
  listing_days: 60,
};

const requests = [];
function mockApi() {
  requests.length = 0;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.pathname.endsWith("/listing_categories")) return json(200, { data: CATEGORIES });
    if (url.pathname.endsWith("/listing_categories/10/attributes")) return json(200, { data: FORM });
    if (url.pathname.endsWith("/listings/1163"))
      return json(200, {
        data: {
          ...FLAT,
          description: null,
          status: "active",
          expires_at: null,
          images: [],
          mine: false,
          seller: null,
          contact: null,
          attribute_rows: [{ key: "area_m2", label: "المساحة", value: 120, text: "١٢٠ م²" }],
        },
      });
    return json(200, { data: [FLAT], meta: { total: 1, total_pages: 1 } });
  });
}

const at = (path, element) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/market" element={<Market />} />
        <Route path="/market/new" element={<ListingForm />} />
        <Route path="/market/:id" element={<Listing />} />
      </Routes>
      {element}
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  __resetListingCategoriesForTest();
  session.signIn({ token: "t", user: testUser() });
  FakeXhr.install();
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("real estate on the PWA", () => {
  it("puts the section first, opens its sub-types and deals, and shows the price text", async () => {
    mockApi();
    at("/market");
    const chips = await screen.findAllByRole("button", { pressed: false });
    expect(chips.map((c) => c.textContent)).toContain("عقارات وأراضي");
    // The card: deal pill, inspected badge, the price per unit and in total, facts.
    expect(await screen.findByText("٢٬٥٠٠ ج شهرياً")).toBeInTheDocument();
    expect(screen.getByText(S.realEstate.forRent)).toBeInTheDocument();
    expect(screen.getByText(S.realEstate.inspected)).toBeInTheDocument();
    expect(screen.getByText("٣ أوض · ١٢٠ م² · مفروشة")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "عقارات وأراضي" }));
    fireEvent.click(await screen.findByRole("button", { name: "شقة" }));
    fireEvent.click(screen.getByRole("button", { name: S.realEstate.rentShort }));
    await waitFor(() => {
      const last = requests.filter((u) => u.pathname.endsWith("/listings")).at(-1);
      expect(Object.fromEntries(last.searchParams)).toMatchObject({ category_id: "10", deal_type: "rent" });
    });
  });

  it("shows the property's details on its page", async () => {
    mockApi();
    at("/market/1163");
    expect(await screen.findByText(S.realEstate.details)).toBeInTheDocument();
    expect(screen.getByText("١٢٠ م²")).toBeInTheDocument();
    expect(screen.getByText("سمسار")).toBeInTheDocument();
    expect(screen.getByText(/شارع المدرسة/)).toBeInTheDocument();
  });

  it("posts a flat with its deal, unit and attributes", async () => {
    mockApi();
    at("/market/new");
    fireEvent.click(await screen.findByRole("radio", { name: "عقارات وأراضي" }));
    // The section alone is not enough: a sub-type is picked, then its form loads.
    fireEvent.click(screen.getByRole("radio", { name: "شقة" }));
    expect(screen.queryByText(S.listingFormCondition)).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "الإيجار" }));
    fireEvent.click(screen.getByRole("button", { name: "المالك" }));
    fireEvent.click(screen.getByRole("radio", { name: "مسجل" }));
    fireEvent.change(screen.getByLabelText("المساحة"), { target: { value: "١٢٠" } });
    fireEvent.change(screen.getByLabelText(S.realEstate.locationArea), { target: { value: "شارع المدرسة" } });
    fireEvent.change(screen.getByTestId("listing-photos-gallery"), {
      target: { files: [new File(["jpg"], "a.jpg", { type: "image/jpeg" })] },
    });
    expect(await screen.findByText(S.listingFormCover)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.listingFormEditPhoto("١") })).toBeEnabled();
    fireEvent.change(screen.getByLabelText(S.listingFormTitle), { target: { value: "شقة للإيجار" } });
    fireEvent.change(screen.getByLabelText(/^السعر/), { target: { value: "2500" } });

    const submit = screen.getByRole("button", { name: S.listingFormSubmit });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(FakeXhr.last).toBeDefined());
    const body = FakeXhr.last.body;
    expect(body.get("listing[category_id]")).toBe("10");
    expect(body.get("listing[condition]")).toBeNull();
    expect(body.get("listing[deal_type]")).toBe("rent");
    expect(body.get("listing[price_unit]")).toBe("per_month");
    expect(body.get("listing[rent_period]")).toBe("monthly");
    expect(body.get("listing[advertiser_type]")).toBe("owner");
    expect(body.get("listing[attributes][papers_status]")).toBe("registered");
    expect(body.get("listing[attributes][area_m2]")).toBe("120");
  });
});
