import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import MapPickerDialog from "@/components/map/MapPicker";
import { S } from "@/lib/strings";

vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

describe("MapPickerDialog", () => {
  it("starts on the given point and confirms the centre", () => {
    const onConfirm = vi.fn();
    render(<MapPickerDialog initial={{ lat: 30.5, lng: 31.25 }} onConfirm={onConfirm} onDismiss={() => {}} />);
    expect(screen.getByRole("dialog", { name: S.mapPickerTitle })).toBeInTheDocument();
    expect(screen.getByText("30.500000, 31.250000")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: S.mapPickerPin })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.mapPickerConfirm }));
    expect(onConfirm).toHaveBeenCalledWith(30.5, 31.25);
  });

  it("opens on Aghour without a point", () => {
    render(<MapPickerDialog initial={null} onConfirm={() => {}} onDismiss={() => {}} />);
    expect(screen.getByText("30.360100, 31.217300")).toBeInTheDocument();
  });

  it("closes with the close button (through the history entry it added)", async () => {
    const onDismiss = vi.fn();
    history.replaceState(null, ""); // a page entry, as when the picker opens from the form
    render(<MapPickerDialog initial={null} onConfirm={() => {}} onDismiss={onDismiss} />);
    await waitFor(() => expect(history.state?.mapPicker).toEqual(expect.any(String)));
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(1));
  });

  it("saves the picked map style for every map", () => {
    render(<MapPickerDialog initial={null} onConfirm={() => {}} onDismiss={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: S.mapStylePick }));
    expect(screen.getByRole("menuitemradio", { name: S.mapStyleStreets })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: S.mapStyleDark }));
    expect(localStorage.getItem("aghour.mapStyle")).toBe("dark");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
