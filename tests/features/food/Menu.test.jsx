import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { S } from "@/lib/strings";
import { json } from "../../helpers";
import { item, openAt, restaurant, setFood } from "./fixtures.jsx";

const sized = item({
  id: 2,
  name: "بيتزا خضار",
  price_cents: 6000,
  variants: [
    { id: 20, name: "Small", name_ar: "صغير", price_cents: 6000 },
    { id: 21, name: "Large", name_ar: "كبير", price_cents: 11000 },
  ],
  option_groups: [
    {
      id: 7,
      name: "إضافات",
      required: false,
      max_choices: 2,
      options: [
        { id: 70, name: "جبنة زيادة", price_delta_cents: 1000 },
        { id: 71, name: "زيتون", price_delta_cents: 0 },
        { id: 72, name: "فلفل", price_delta_cents: 500 },
      ],
    },
  ],
});

/** Answers the restaurant and menu routes. */
function serve(r, categories) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    String(url).endsWith("/menu") ? json(200, { restaurant_slug: r.slug, categories }) : json(200, r),
  );
}
const twoCategories = [
  { id: 1, name: "بيتزا", items: [item(), sized] },
  { id: 2, name: "حلو", items: [item({ id: 3, name: "كنافة", price_cents: 3000 })] },
  { id: 3, name: "فاضي", items: [] },
];

beforeEach(() => {
  vi.stubEnv("DEV", false);
  __clearDorfsysMemory();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  __setAppConfigForTest(null);
});

describe("Menu", () => {
  it("is read-only with the 'ordering soon' note while ordering is off", async () => {
    setFood({ ordering: false });
    serve(restaurant(), twoCategories);
    openAt("/food/restaurants/pizza");
    expect(await screen.findByRole("heading", { level: 1, name: "بيتزا حوا" })).toBeInTheDocument();
    expect(await screen.findByText(S.foodOrderingSoonNote)).toBeInTheDocument();
    expect(screen.queryByText(S.foodAdd)).toBeNull();
    expect(screen.queryByRole("button", { name: /مارجريتا/ })).toBeNull();
  });

  it("shows 'من' when the sizes cost different amounts", async () => {
    setFood();
    serve(restaurant(), twoCategories);
    openAt("/food/restaurants/pizza");
    expect(await screen.findByText(S.foodFromPrice("60 ج.م"))).toBeInTheDocument();
    expect(screen.getByText("55 ج.م")).toBeInTheDocument();
  });

  it("shows chips only for more than one non-empty category", async () => {
    setFood();
    serve(restaurant(), twoCategories);
    const { unmount } = openAt("/food/restaurants/pizza");
    await screen.findByText("كنافة");
    fireEvent.click(screen.getByRole("button", { name: "بيتزا" }));
    expect(screen.getByRole("button", { name: "بيتزا", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حلو", pressed: false })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "فاضي" })).toBeNull();
    unmount();
    vi.restoreAllMocks();
    __clearDorfsysMemory();
    serve(restaurant(), [twoCategories[0]]);
    openAt("/food/restaurants/pizza");
    await screen.findByText("مارجريتا");
    expect(screen.queryByRole("button", { name: "بيتزا" })).toBeNull();
  });

  it("notes a closed restaurant when ordering is on, and nothing can be picked", async () => {
    setFood({ ordering: true });
    serve(restaurant({ accepting_orders: false }), twoCategories);
    openAt("/food/restaurants/pizza");
    expect(await screen.findByText(S.foodClosedNote)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /مارجريتا/ })).toBeNull();
  });

  it("says when the menu is empty", async () => {
    setFood();
    serve(restaurant(), [{ id: 3, name: "فاضي", items: [] }]);
    openAt("/food/restaurants/pizza");
    expect(await screen.findByText(S.foodMenuEmpty)).toBeInTheDocument();
  });

  it("shows the error and retries when either call fails", async () => {
    setFood();
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) =>
        String(url).endsWith("/menu")
          ? json(404, { error: { code: "not_found", message: "مش لاقيين ده" } })
          : json(200, restaurant()),
      );
    openAt("/food/restaurants/pizza");
    expect(await screen.findByText("مش لاقيين ده")).toBeInTheDocument();
    spy.mockImplementation(async (url) =>
      String(url).endsWith("/menu") ? json(200, { categories: twoCategories }) : json(200, restaurant()),
    );
    fireEvent.click(screen.getByRole("button", { name: S.retry }));
    expect(await screen.findByText("كنافة")).toBeInTheDocument();
  });

  it("opens the item sheet with sizes and capped extras when the user may order", async () => {
    setFood({ ordering: true });
    serve(restaurant(), twoCategories);
    openAt("/food/restaurants/pizza");
    fireEvent.click(await screen.findByRole("button", { name: /بيتزا خضار/ }));
    const sheet = screen.getByRole("dialog", { name: "بيتزا خضار" });
    expect(within(sheet).getByText(S.foodChooseSize)).toBeInTheDocument();
    expect(within(sheet).getByText(S.foodPickUpTo(2))).toBeInTheDocument();
    expect(within(sheet).getByText(S.foodRequired)).toBeInTheDocument();
    expect(within(sheet).getByText(S.foodOptional)).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("radio", { name: /كبير/ }));
    fireEvent.click(within(sheet).getByRole("checkbox", { name: /جبنة زيادة/ }));
    fireEvent.click(within(sheet).getByRole("checkbox", { name: /زيتون/ }));
    expect(within(sheet).getByRole("checkbox", { name: /فلفل/ })).toBeDisabled();
    expect(within(sheet).getByText("120 ج.م")).toBeInTheDocument();
    // No cart yet (feat/food-checkout): no add button.
    expect(within(sheet).queryByRole("button", { name: /ضيف للسلة/ })).toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
