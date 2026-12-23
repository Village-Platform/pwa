import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { cartStore } from "@/lib/food/cart";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { testUser } from "../helpers";
import { openAt, restaurant, setFood } from "../features/food/fixtures.jsx";

// Guests who may order food see only food (backend#372).

let fetchSpy;
beforeEach(() => {
  session.clear();
  cartStore.clear();
  // Nothing answers: a screen the gate lets through only starts loading.
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
  // News pages by scrolling; jsdom has no IntersectionObserver.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  session.clear();
  __setAppConfigForTest(null);
});

const homeCalls = () => fetchSpy.mock.calls.map(([url]) => String(url)).filter((u) => /\/home\b|banners/.test(u));

describe("guest gate", () => {
  it("asks a guest to sign in on any screen but food, then leads back to food", () => {
    setFood({ ordering: true, guests: true });
    openAt("/news");
    expect(screen.getByText(S.guestSignInTitle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.guestOrderFood }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/food$/);
  });

  it("sends a guest to sign in, and back to the screen they wanted", () => {
    setFood({ ordering: true, guests: true });
    openAt("/explore");
    fireEvent.click(screen.getByRole("button", { name: S.login }));
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });

  it("lets guests browse as before while guests may not order, and accounts always", () => {
    setFood({ ordering: true });
    openAt("/news");
    expect(screen.queryByText(S.guestSignInTitle)).toBeNull();
    setFood({ ordering: true, guests: true });
    session.signIn({ token: "t", user: testUser() });
    openAt("/news");
    expect(screen.queryByText(S.guestSignInTitle)).toBeNull();
  });

  it("shows a guest a food-only Home that loads nothing else", () => {
    setFood({ ordering: true, guests: true });
    cartStore.add(restaurant(), {
      menuItemId: 1,
      name: "مارجريتا",
      variantId: null,
      variantName: null,
      optionIds: [],
      optionNames: [],
      unitPriceCents: 5500,
      quantity: 2,
    });
    openAt("/");
    expect(screen.getByText(S.guestHomeTitle)).toBeInTheDocument();
    expect(homeCalls()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: S.register }));
    expect(screen.getByTestId("where")).toHaveTextContent("/register");
  });

  it("opens food from the guest Home", () => {
    setFood({ ordering: true, guests: true });
    openAt("/");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(S.foodTitle) }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/food$/);
  });

  it("tells a guest in حسابي that without an account they can only order food", () => {
    setFood({ ordering: true, guests: true });
    openAt("/account");
    expect(screen.getByText(S.benefitFoodOnly)).toBeInTheDocument();
    expect(screen.queryByText(S.benefitFree)).toBeNull();
  });
});
