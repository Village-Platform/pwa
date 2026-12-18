import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { Api } from "@/api/endpoints";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const respond = (banners) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/home_banners")) return banners();
    if (path.endsWith("/categories")) return json(200, { data: [{ id: 2, name: "صيدليات", icon_url: null }] });
    return json(200, { data: [], meta: { total_pages: 1, total: 0, unread_count: 0 } });
  });

const open = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/emergency" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  session.clear();
  vi.restoreAllMocks();
  __resetEmergencyForTest();
  vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
});

describe("Home emergency card", () => {
  it("shows 3 urgent numbers once Home has loaded, and opens the directory", async () => {
    respond(() => json(200, { data: [] }));
    open();
    const card = await screen.findByRole("button", { name: new RegExp(S.emergencyAll) });
    expect(card).toHaveTextContent(S.emergencyNumbers);
    for (const n of ["123", "122", "180"]) expect(card).toHaveTextContent(n);
    expect(card.querySelectorAll("a")).toHaveLength(0);
    await waitFor(() => expect(Api.emergencyNumbers).toHaveBeenCalled());
    fireEvent.click(card);
    expect(screen.getByTestId("where")).toHaveTextContent("/emergency");
  });
});

describe("Home banners", () => {
  beforeEach(() => session.signIn({ token: "t", user: testUser() }));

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
