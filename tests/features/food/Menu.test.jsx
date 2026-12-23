import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { __clearDorfsysMemory } from "@/lib/food/dorfsys";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { cartStore } from "@/lib/food/cart";
import { session } from "@/lib/session";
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

/** Answers the restaurant list and menu routes. Our backend (the app config refresh) is offline. */
function serve(r, categories) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (!String(url).startsWith("https://api.dorfsys.test/")) throw new TypeError("offline");
    return String(url).endsWith("/menu")
      ? json(200, { restaurant_slug: r.slug, categories })
      : json(200, { restaurants: r ? [r] : [] });
  });
}
const twoCategories = [
  { id: 1, name: "بيتزا", items: [item(), sized] },
  { id: 2, name: "حلو", items: [item({ id: 3, name: "كنافة", price_cents: 3000 })] },
  { id: 3, name: "فاضي", items: [] },
];

beforeEach(() => {
  vi.stubEnv("DEV", false);
  __clearDorfsysMemory();
  cartStore.clear();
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
    expect(screen.queryByText(S.foodAddItem("مارجريتا"))).toBeNull();
    expect(screen.queryByRole("button", { name: /مارجريتا/ })).toBeNull();
  });

  it("searches the items in place, ignoring Arabic spelling differences", async () => {
    setFood();
    serve(restaurant(), twoCategories);
    openAt("/food/restaurants/pizza");
    const field = await screen.findByRole("searchbox", { name: S.foodMenuSearchHint });
    // «كنافه» with ه finds «كنافة»; the other category and its items leave the list.
    fireEvent.change(field, { target: { value: "كنافه" } });
    expect(screen.getByText("كنافة")).toBeInTheDocument();
    expect(screen.queryByText("مارجريتا")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: "بيتزا" })).toBeNull();
    fireEvent.change(field, { target: { value: "سوشي" } });
    expect(screen.getByText(S.foodMenuNoMatch)).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "" } });
    expect(screen.getByText("مارجريتا")).toBeInTheDocument();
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
          : json(200, { restaurants: [restaurant()] }),
      );
    openAt("/food/restaurants/pizza");
    expect(await screen.findByText("مش لاقيين ده")).toBeInTheDocument();
    spy.mockImplementation(async (url) =>
      String(url).endsWith("/menu")
        ? json(200, { categories: twoCategories })
        : json(200, { restaurants: [restaurant()] }),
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
    expect(within(sheet).getByRole("heading", { name: S.foodChooseSize })).toBeInTheDocument();
    // Until a size is picked the button names what is missing.
    expect(within(sheet).getByRole("button", { name: S.foodChooseSize })).toBeDisabled();
    expect(within(sheet).getByText(S.foodPickUpTo(2))).toBeInTheDocument();
    expect(within(sheet).getByText(S.foodRequired)).toBeInTheDocument();
    expect(within(sheet).getByText(S.foodOptional)).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("radio", { name: /كبير/ }));
    fireEvent.click(within(sheet).getByRole("checkbox", { name: /جبنة زيادة/ }));
    fireEvent.click(within(sheet).getByRole("checkbox", { name: /زيتون/ }));
    expect(within(sheet).getByRole("checkbox", { name: /فلفل/ })).toBeDisabled();
    fireEvent.click(within(sheet).getByRole("button", { name: S.foodIncrease }));
    const addButton = within(sheet).getByRole("button", { name: S.foodAddToCart("240 ج.م") });

    fireEvent.click(addButton);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(cartStore.get().lines).toEqual([
      expect.objectContaining({
        menuItemId: 2,
        variantId: 21,
        optionIds: [70, 71],
        quantity: 2,
        unitPriceCents: 12000,
      }),
    ]);
    expect(screen.getByRole("button", { name: new RegExp(S.foodViewCart) })).toHaveTextContent("240 ج.م");
  });

  it("lets a guest pick items while guests may order (backend#372)", async () => {
    session.clear();
    setFood({ guests: true });
    serve(restaurant(), twoCategories);
    openAt("/food/restaurants/pizza");
    fireEvent.click(await screen.findByRole("button", { name: /مارجريتا/ }));
    expect(cartStore.get()).toMatchObject({ restaurantSlug: "pizza", lines: [{ menuItemId: 1, quantity: 1 }] });
  });

  it("adds a simple item in one tap and shows the cart bar", async () => {
    setFood({ ordering: true });
    serve(restaurant(), twoCategories);
    openAt("/food/restaurants/pizza");
    fireEvent.click(await screen.findByRole("button", { name: /مارجريتا/ }));
    fireEvent.click(screen.getByRole("button", { name: /مارجريتا/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(cartStore.get()).toMatchObject({ restaurantSlug: "pizza", lines: [{ menuItemId: 1, quantity: 2 }] });
    expect(screen.getByRole("button", { name: S.foodCartDescription(2) })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(S.foodViewCart) }));
    expect(screen.getByTestId("where")).toHaveTextContent("/food/cart");
  });

  it("marks items already in the cart and names a missing required choice on the add button", async () => {
    setFood({ ordering: true });
    const withSauce = item({
      id: 4,
      name: "مكرونة",
      option_groups: [
        {
          id: 8,
          name: "الصوص",
          required: true,
          max_choices: 1,
          options: [{ id: 80, name: "أحمر", price_delta_cents: 0 }],
        },
      ],
    });
    serve(restaurant(), [{ id: 1, name: "بيتزا", items: [item(), withSauce] }]);
    openAt("/food/restaurants/pizza");
    fireEvent.click(await screen.findByRole("button", { name: /مارجريتا/ }));
    expect(screen.getByRole("button", { name: /مارجريتا/ })).toHaveTextContent(S.foodInCart("١"));

    fireEvent.click(screen.getByRole("button", { name: /مكرونة/ }));
    const sheet = screen.getByRole("dialog", { name: "مكرونة" });
    expect(within(sheet).getByText(S.foodRequired)).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: S.foodChooseGroup("الصوص") })).toBeDisabled();
    fireEvent.click(within(sheet).getByRole("radio", { name: /أحمر/ }));
    expect(within(sheet).getByText(S.foodDone)).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: S.foodAddToCart("55 ج.م") })).toBeEnabled();
  });

  it("asks before replacing another restaurant's cart", async () => {
    setFood({ ordering: true });
    cartStore.add(restaurant({ slug: "grill", name: "مشويات" }), {
      menuItemId: 9,
      name: "كفتة",
      variantId: null,
      variantName: null,
      optionIds: [],
      optionNames: [],
      unitPriceCents: 9000,
      quantity: 1,
    });
    serve(restaurant(), twoCategories);
    openAt("/food/restaurants/pizza");
    fireEvent.click(await screen.findByRole("button", { name: /مارجريتا/ }));
    const dialog = screen.getByRole("dialog", { name: S.foodOtherRestaurantTitle });
    expect(dialog).toHaveTextContent(S.foodOtherRestaurantBody("مشويات"));
    // No cart bar for another restaurant's cart.
    expect(screen.queryByRole("button", { name: new RegExp(S.foodViewCart) })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: S.foodOtherRestaurantConfirm }));
    expect(cartStore.get()).toMatchObject({ restaurantSlug: "pizza", lines: [{ menuItemId: 1 }] });
  });

  it("refreshes the cart's fees from a live load", async () => {
    setFood({ ordering: true });
    cartStore.add(restaurant(), {
      menuItemId: 1,
      name: "مارجريتا",
      variantId: null,
      variantName: null,
      optionIds: [],
      optionNames: [],
      unitPriceCents: 5500,
      quantity: 1,
    });
    serve(restaurant({ delivery_fee_cents: 1500 }), twoCategories);
    openAt("/food/restaurants/pizza");
    await screen.findByText("كنافة");
    await waitFor(() => expect(cartStore.get().deliveryFeeCents).toBe(1500));
  });
});
