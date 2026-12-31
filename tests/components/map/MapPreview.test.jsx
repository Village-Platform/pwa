import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MapPreview from "@/components/map/MapPreview";
import { S } from "@/lib/strings";

vi.mock("@/lib/maplibre", () => ({ loadMapLibre: () => Promise.reject(new Error("no WebGL")) }));

const preview = (props = {}) => (
  <MapPreview latitude={30.36} longitude={31.21} title="المنشأة" onOpen={props.onOpen ?? (() => {})} {...props} />
);

describe("MapPreview", () => {
  it("offers satellite, credits Esri under it and keeps the pick, without opening the place", () => {
    const onOpen = vi.fn();
    render(preview({ onOpen }));
    expect(screen.getByText(S.mapAttributionVillage)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.mapStylePick }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: S.mapStyleSatellite }));
    expect(localStorage.getItem("aghour.mapStyle")).toBe("satellite");
    expect(screen.getByText(S.mapAttributionSatellite)).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "المنشأة" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    localStorage.removeItem("aghour.mapStyle");
  });

  it("can hide the layers button", () => {
    render(preview({ showStyleButton: false }));
    expect(screen.queryByRole("button", { name: S.mapStylePick })).not.toBeInTheDocument();
  });
});
