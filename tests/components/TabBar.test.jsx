import { afterEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TabBar from "@/components/TabBar.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { S } from "@/lib/strings";

const tabs = () => screen.getAllByRole("link").map((a) => a.textContent);
const show = (config) => {
  act(() => __setAppConfigForTest(config));
  return render(
    <MemoryRouter>
      <TabBar />
    </MemoryRouter>,
  );
};
const URL = "https://api.dorfsys.com";

afterEach(() => act(() => __setAppConfigForTest(null)));

describe("TabBar", () => {
  it("puts Food after Home when browsing is on", () => {
    show({ features: { food_browsing: true }, dorfsys_api_url: URL });
    expect(tabs()).toEqual([S.tabHome, S.tabFood, S.tabExplore, S.tabMarket, S.tabNews, S.tabAccount]);
    expect(screen.getByRole("link", { name: S.tabFood })).toHaveAttribute("href", "/food");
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
    expect(tabs()).toEqual([S.tabHome, S.tabExplore, S.tabMarket, S.tabNews, S.tabAccount]);
  });
});
