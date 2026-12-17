import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Home from "@/features/home/Home.jsx";
import { Api } from "@/api/endpoints";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json } from "../../helpers";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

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
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    String(url).includes("/categories")
      ? json(200, { data: [{ id: 2, name: "صيدليات" }] })
      : json(200, { data: [], meta: { total_pages: 1, total: 0, unread_count: 0 } }),
  );
});

describe("Home emergency card", () => {
  it("shows 3 urgent numbers once Home has loaded, and opens the directory", async () => {
    open();
    const card = await screen.findByRole("button", { name: new RegExp(S.emergencyAll) });
    expect(card).toHaveTextContent(S.emergencyNumbers);
    for (const n of ["123", "122", "180"]) expect(card).toHaveTextContent(n);
    expect(card.querySelectorAll("a")).toHaveLength(0);
    expect(Api.emergencyNumbers).toHaveBeenCalled();
    fireEvent.click(card);
    expect(screen.getByTestId("where")).toHaveTextContent("/emergency");
  });
});
