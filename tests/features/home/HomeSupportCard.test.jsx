import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { track } from "@/lib/analytics";
import { S } from "@/lib/strings";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/api/endpoints", () => {
  const list = () => Promise.resolve({ data: [], meta: {} });
  return {
    Api: {
      home: () =>
        Promise.resolve({
          data: {
            user: null,
            categories: [],
            latest_news: { featured: null, items: [] },
            new_in_market: [],
            featured_businesses: [],
            emergency_numbers: [],
          },
        }),
      categories: list,
      firms: list,
      articles: list,
      notifications: list,
      homeBanners: list,
      listings: list,
      emergencyNumbers: () => new Promise(() => {}),
      appConfig: () => new Promise(() => {}),
    },
  };
});

const SUPPORT = { instapay: "village@instapay", instapay_link: null, vodafone_cash: null, message: null };

const open = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );

describe("Home support card", () => {
  beforeEach(() => vi.mocked(track).mockClear());

  it("is hidden while support is off", async () => {
    __setAppConfigForTest({ features: {} });
    open();
    expect(await screen.findByText(S.heyGuest)).toBeInTheDocument();
    expect(screen.queryByText(S.supportCardTitle)).not.toBeInTheDocument();
  });

  it("shows once loaded, and closing hides it and remembers", async () => {
    __setAppConfigForTest({ features: {}, support: SUPPORT });
    const view = open();
    expect(await screen.findByText(S.supportCardTitle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.supportCardClose }));
    expect(screen.queryByText(S.supportCardTitle)).not.toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("support_prompt", { placement: "home", action: "close" });
    expect(JSON.parse(localStorage.getItem("aghour.supportPrompt")).homeHiddenAtMs).toEqual(expect.any(Number));

    view.unmount();
    open();
    await screen.findByText(S.heyGuest);
    expect(screen.queryByText(S.supportCardTitle)).not.toBeInTheDocument();
  });

  it("opens the support screen", async () => {
    __setAppConfigForTest({ features: {}, support: SUPPORT });
    open();
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(S.supportCardTitle) }));
    expect(track).toHaveBeenCalledWith("support_prompt", { placement: "home", action: "open" });
  });
});
