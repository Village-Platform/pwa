import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import LocationPicker from "@/features/firms/LocationPicker";
import { S } from "@/lib/strings";

// No WebGL in jsdom: the map cards show their placeholder.
vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));
// The full-screen picker is tested on its own; here it answers at once.
vi.mock("@/components/map/MapPicker", () => ({
  default: ({ initial, onConfirm }) => (
    <div>
      <span>initial:{initial ? `${initial.lat},${initial.lng}` : "none"}</span>
      <button onClick={() => onConfirm(30.1234567, 31.7654321)}>confirm-pick</button>
    </div>
  ),
}));

function Harness({ lat = "", lng = "" }) {
  const [c, setC] = useState({ lat, lng });
  return (
    <>
      <LocationPicker latitude={c.lat} longitude={c.lng} onChange={(a, b) => setC({ lat: a, lng: b })} />
      <output>{`${c.lat}|${c.lng}`}</output>
    </>
  );
}
const value = () => screen.getByRole("status").textContent;

describe("LocationPicker", () => {
  it("applies a pasted link as six-decimal values and clears the field", () => {
    render(<Harness />);
    expect(screen.getByText(S.locationNotSet)).toBeInTheDocument();
    const paste = screen.getByLabelText(S.pasteLocationLink);
    fireEvent.change(paste, { target: { value: "https://maps.google.com/?q=30.36,31.21" } });
    expect(value()).toBe("30.360000|31.210000");
    expect(paste).toHaveValue("");
    expect(screen.getByText(S.locationSet)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.firmPlaceLabel })).toBeInTheDocument(); // the map preview
  });

  it("shows an error for text without coordinates", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText(S.pasteLocationLink), { target: { value: "hello" } });
    expect(screen.getByText(S.invalidLocationPasted)).toBeInTheDocument();
    expect(value()).toBe("|");
  });

  it("clears the location", () => {
    render(<Harness lat="30.360100" lng="31.217300" />);
    fireEvent.click(screen.getByRole("button", { name: S.clearLocation }));
    expect(value()).toBe("|");
    expect(screen.getByText(S.locationNotSet)).toBeInTheDocument();
  });

  it("fills in the GPS fix", async () => {
    const watchPosition = vi.fn((ok) => {
      ok({ coords: { latitude: 30.3601234, longitude: 31.2173, accuracy: 8 }, timestamp: Date.now() });
      return 1;
    });
    Object.defineProperty(navigator, "geolocation", {
      value: { watchPosition, clearWatch: vi.fn() },
      configurable: true,
    });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: S.useCurrentLocation }));
    expect(await screen.findByText(S.locationSet)).toBeInTheDocument();
    expect(value()).toBe("30.360123|31.217300");
  });

  it("shows why the GPS failed", async () => {
    const watchPosition = vi.fn((_ok, fail) => {
      fail({ code: 1 });
      return 1;
    });
    Object.defineProperty(navigator, "geolocation", {
      value: { watchPosition, clearWatch: vi.fn() },
      configurable: true,
    });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: S.useCurrentLocation }));
    expect(await screen.findByText(S.locationPermissionRequired)).toBeInTheDocument();
  });

  it("takes the map picker's point, starting from the current one", () => {
    render(<Harness lat="30.5" lng="31.5" />);
    fireEvent.click(screen.getByRole("button", { name: S.openMapPicker }));
    expect(screen.getByText("initial:30.5,31.5")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "confirm-pick" }));
    expect(value()).toBe("30.123457|31.765432");
    expect(screen.queryByText("confirm-pick")).not.toBeInTheDocument();
  });

  it("opens the picker from the map preview too, and on Aghour with no location", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: S.openMapPicker }));
    expect(screen.getByText("initial:none")).toBeInTheDocument();
  });

  it("keeps the typed numbers behind 'edit by hand'", () => {
    render(<Harness />);
    expect(screen.queryByLabelText(S.latitude)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.manualCoordinates }));
    fireEvent.change(screen.getByLabelText(S.latitude), { target: { value: "30.1" } });
    expect(value()).toBe("30.1|");
  });
});
