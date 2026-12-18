import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { Api } from "@/api/endpoints";
import Emergency from "@/features/emergency/Emergency";
import { __resetEmergencyForTest } from "@/features/emergency/store";
import ToastHost from "@/components/Toast.jsx";
import { S } from "@/lib/strings";

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.search}</p>;
}

const open = (entry = "/emergency") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/emergency"
          element={
            <>
              <Emergency />
              <Where />
              <ToastHost />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

const search = () => screen.getByRole("searchbox", { name: S.emergencySearchLabel });
const callLink = (name: string, number: string) =>
  screen.getByRole("link", { name: S.emergencyCallLabel(name, number) });

beforeEach(() => {
  vi.restoreAllMocks();
  __resetEmergencyForTest();
  // Offline: the bundled list stays.
  vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
});

describe("Emergency directory", () => {
  it("asks the server on open and shows the title and subtitle", () => {
    open();
    expect(Api.emergencyNumbers).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: S.emergencyTitle })).toBeInTheDocument();
    expect(screen.getByText(S.emergencySubtitle)).toBeInTheDocument();
    expect(screen.getByText(S.emergencyCopyHint)).toBeInTheDocument();
  });

  it("shows the urgent numbers as tel: tiles, not repeated in the sections", () => {
    open();
    expect(callLink("الإسعاف", "123")).toHaveAttribute("href", "tel:123");
    expect(callLink("شرطة النجدة", "122")).toHaveAttribute("href", "tel:122");
    expect(callLink("المطافئ والحماية المدنية", "180")).toHaveAttribute("href", "tel:180");
    expect(screen.getAllByRole("link", { name: S.emergencyCallLabel("الإسعاف", "123") })).toHaveLength(1);
    // Other numbers are rows.
    expect(callLink("خط نجدة الطفل", "16000")).toHaveAttribute("href", "tel:16000");
    expect(screen.getByRole("heading", { name: "الحالات الحرجة والطوارئ" })).toHaveClass("text-bad");
  });

  it("hides the tiles while searching, and shows only what matches (in the URL)", () => {
    open();
    fireEvent.change(search(), { target: { value: "طوخ" } });
    expect(screen.queryByRole("link", { name: S.emergencyCallLabel("الإسعاف", "123") })).not.toBeInTheDocument();
    const rows = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(rows).toEqual(["tel:0132460004", "tel:0132460003", "tel:0132465116"]);
    expect(screen.getByTestId("where")).toHaveTextContent("?q=%D8%B7%D9%88%D8%AE");
  });

  it("finds the ambulance by its number in Arabic digits", () => {
    open();
    fireEvent.change(search(), { target: { value: "١٢٣" } });
    expect(callLink("الإسعاف", "123")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("filters with a chip and goes back to all", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "الطرق" }));
    expect(screen.getByRole("button", { name: "الطرق" })).toHaveAttribute("aria-pressed", "true");
    const sections = screen.getAllByRole("region");
    expect(sections).toHaveLength(1);
    expect(
      within(sections[0])
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["tel:128", "tel:01221110000"]);
    expect(screen.getByTestId("where")).toHaveTextContent("?filter=roads");
    fireEvent.click(screen.getByRole("button", { name: S.all }));
    expect(screen.getAllByRole("region")).toHaveLength(4);
  });

  it("opens with the search and filter from the URL; an unknown filter means all", () => {
    open("/emergency?filter=nope");
    expect(screen.getByRole("button", { name: S.all })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("region")).toHaveLength(4);
  });

  it("restores the search from the URL", () => {
    open("/emergency?q=2979");
    expect(search()).toHaveValue("2979");
    expect(callLink("غرفة عمليات محافظة القليوبية", "114")).toBeInTheDocument();
  });

  it("says so when nothing matches", () => {
    open();
    fireEvent.change(search(), { target: { value: "مفيش حاجة كده" } });
    expect(screen.getByText(S.emergencyNoResults)).toBeInTheDocument();
    expect(screen.queryAllByRole("region")).toHaveLength(0);
  });

  it("copies the number on long press / right click and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    open();
    const prevented = !fireEvent.contextMenu(callLink("شرطة النجدة", "122"));
    await act(async () => {});
    expect(prevented).toBe(true);
    expect(writeText).toHaveBeenCalledWith("122");
    expect(screen.getByRole("status")).toHaveTextContent(S.copied);
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  });

  it("leaves the browser's own menu alone without a clipboard", () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    open();
    expect(fireEvent.contextMenu(callLink("مركز شرطة طوخ", "0132460003"))).toBe(true);
  });

  it("gives the alternative number its own call link", () => {
    open();
    const alt = screen.getByRole("link", { name: S.emergencyCallLabel("غرفة عمليات محافظة القليوبية", "0133222979") });
    expect(alt).toHaveAttribute("href", "tel:0133222979");
    expect(alt).toHaveTextContent(S.emergencyCallAction);
    expect(screen.getByText(S.emergencyAlternative)).toBeInTheDocument();
    expect(callLink("غرفة عمليات محافظة القليوبية", "114")).toHaveAttribute("href", "tel:114");
  });
});
