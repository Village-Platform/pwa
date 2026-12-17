import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

const respond = (banners) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/home_banners")) return banners();
    if (path.endsWith("/categories")) return json(200, { data: [{ id: 2, name: "صيدليات", icon_url: null }] });
    return json(200, { data: [], meta: { total_pages: 1, total: 0, unread_count: 0 } });
  });

const open = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  session.signIn({ token: "t", user: testUser() });
});

describe("Home banners", () => {
  it("shows the banners from GET home_banners", async () => {
    const spy = respond(() =>
      json(200, { data: [{ id: 1, title: "عرض", description: "خصم", image_url: "/i.jpg", destination: null }] }),
    );
    open();
    expect(await screen.findByRole("region", { name: S.homeBanners })).toBeInTheDocument();
    expect(screen.getByText("خصم")).toBeInTheDocument();
    const call = spy.mock.calls.map(([u]) => new URL(String(u))).find((u) => u.pathname.endsWith("/home_banners"));
    expect(call.searchParams.get("per_page")).toBe("10");
  });

  it("hides a failed banners call and still shows the rest of Home", async () => {
    respond(() => json(500, { error: { message: "boom" } }));
    open();
    expect(await screen.findByText("صيدليات")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: S.homeBanners })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
