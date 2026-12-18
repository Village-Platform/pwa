import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import Icon from "@/components/Icon.jsx";

const d = (name) =>
  render(<Icon name={name} />)
    .container.querySelector("path")
    .getAttribute("d");

// Android draws these rows with Icons.Outlined.*: the paths are the outlined ones (they start like
// androidx.compose.material.icons.outlined.*), not the filled shapes the PWA used before.
describe("Icon", () => {
  it.each([
    ["palette", "M12 22C6.49 22 2 17.51"], // Outlined.Palette (المظهر)
    ["volunteerActivism", "M16 13c3.09 -2.81"], // Outlined.VolunteerActivism (ادعم التطبيق)
    ["chat", "M4 4h16v12L5.17 16"], // AutoMirrored.Outlined.Chat (كلمنا واتساب)
    ["news", "M22 3l-1.67 1.67"], // Outlined.Newspaper (the add sheet's «خبر»)
    ["satellite", "M21 14h2c0 4.97"], // Outlined.SatelliteAlt (the map style «قمر صناعي»)
  ])("%s is Android's outlined path", (name, start) => {
    expect(d(name).startsWith(start)).toBe(true);
  });

  it("keeps the filled variants where Android uses Icons.Filled", () => {
    expect(d("volunteerActivismFilled")).not.toBe(d("volunteerActivism"));
    expect(d("verified")).not.toBe(d("verifiedOutline"));
    expect(d("restaurantFilled")).not.toBe(d("restaurant"));
  });

  it("mirrors Android's AutoMirrored icons in RTL", () => {
    const svg = (name) => render(<Icon name={name} />).container.querySelector("svg");
    expect(svg("chat")).toHaveClass("-scale-x-100");
    expect(svg("logout")).toHaveClass("-scale-x-100");
    expect(svg("palette")).not.toHaveClass("-scale-x-100");
  });
});
