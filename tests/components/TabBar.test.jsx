import { afterEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TabBar from "@/components/TabBar.jsx";
import AddSheetHost from "@/components/AddSheet.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { S } from "@/lib/strings";

const tabs = () => screen.getAllByRole("link").map((a) => a.textContent);
const show = (config, path = "/") => {
  act(() => __setAppConfigForTest(config));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TabBar />
      <AddSheetHost />
    </MemoryRouter>,
  );
};
const URL = "https://api.dorfsys.com";

afterEach(() => act(() => __setAppConfigForTest(null)));

describe("TabBar", () => {
  it("has Home, Explore, the + action, Market and News, with no حسابي tab", () => {
    show(null);
    expect(tabs()).toEqual([S.tabHome, S.tabExplore, S.tabMarket, S.tabNews]);
    expect(screen.getByRole("link", { name: S.tabMarket })).toHaveAttribute("href", "/market");
    expect(screen.queryByRole("link", { name: S.tabAccount })).toBeNull();
    // Five slots: the + sits between Explore and Market.
    const slots = [...screen.getByRole("navigation").firstElementChild.children];
    expect(slots).toHaveLength(5);
    expect(slots[2]).toContainElement(screen.getByRole("button", { name: S.tabAddDescription }));
  });

  it("marks the current tab with its filled icon", () => {
    show(null, "/market");
    expect(screen.getByRole("link", { name: S.tabMarket })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: S.tabHome })).not.toHaveAttribute("aria-current");
  });

  it("opens the add sheet from the + button", () => {
    show(null);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: S.tabAddDescription }));
    expect(screen.getByRole("dialog", { name: S.addSheetTitle })).toBeInTheDocument();
  });

  it("puts Food after Home when browsing is on: six slots", () => {
    show({ features: { food_browsing: true }, dorfsys_api_url: URL });
    expect(tabs()).toEqual([S.tabHome, S.tabFood, S.tabExplore, S.tabMarket, S.tabNews]);
    expect(screen.getByRole("link", { name: S.tabFood })).toHaveAttribute("href", "/food");
    expect(screen.getByRole("navigation").firstElementChild.children).toHaveLength(6);
  });

  it("shows Food for ordering alone (older flag)", () => {
    show({ features: { food_ordering: true }, dorfsys_api_url: URL });
    expect(tabs()).toContain(S.tabFood);
  });

  it.each([
    ["unknown", null],
    ["off", { features: {}, dorfsys_api_url: URL }],
    ["without a DorfSys URL", { features: { food_browsing: true, food_ordering: true } }],
  ])("hides Food while the config is %s", (_, config) => {
    show(config);
    expect(tabs()).toEqual([S.tabHome, S.tabExplore, S.tabMarket, S.tabNews]);
  });
});
