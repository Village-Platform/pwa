import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import MapView from "@/components/map/MapView";
import { S } from "@/lib/strings";

describe("MapView without WebGL", () => {
  it("says the map is unavailable instead of staying blank", async () => {
    // jsdom has no WebGL, so MapLibre never loads, as on a phone or browser without it.
    render(
      <MapView
        center={{ lat: 30.36, lng: 31.21 }}
        zoom={15}
        className="relative h-40"
        fallback={<div data-testid="placeholder" />}
      />,
    );
    expect(screen.getByTestId("placeholder")).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent(S.mapUnavailable);
  });
});
