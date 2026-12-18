import { describe, expect, it } from "vitest";
import { compactCoordinate, formatCoordinate, parseCoordinates } from "@/lib/coordinates";

// Port of Android CoordinatesTest.kt.
describe("coordinates", () => {
  it("formats to six decimals, rounding half up on the decimal form", () => {
    expect(formatCoordinate(30.3601)).toBe("30.360100");
    expect(formatCoordinate(31.2173456)).toBe("31.217346");
    expect(formatCoordinate(31.2173455)).toBe("31.217346");
    expect(formatCoordinate(-0.0000014)).toBe("-0.000001");
    expect(formatCoordinate(-31.2173455)).toBe("-31.217346");
  });

  it("never writes -0 or exponents", () => {
    expect(formatCoordinate(-0.0000004)).toBe("0.000000");
    expect(formatCoordinate(1e-7)).toBe("0.000000");
    expect(formatCoordinate(5e-7)).toBe("0.000001");
    expect(formatCoordinate(179.9999995)).toBe("180.000000");
  });

  it("compact form drops trailing zeros and never uses exponents", () => {
    expect(compactCoordinate(30.1)).toBe("30.1");
    expect(compactCoordinate(31.0)).toBe("31");
    expect(compactCoordinate(0.00001)).toBe("0.00001");
    expect(compactCoordinate(0)).toBe("0");
    expect(compactCoordinate(30.1234567)).toBe("30.123457");
  });

  it("parses coordinates from text and links", () => {
    expect(parseCoordinates("30.36, 31.21")).toEqual({ lat: 30.36, lng: 31.21 });
    expect(parseCoordinates("https://maps.google.com/?q=30.36,31.21")).toEqual({ lat: 30.36, lng: 31.21 });
    expect(parseCoordinates("https://www.google.com/maps/@30.36,31.21,17z")).toEqual({ lat: 30.36, lng: 31.21 });
    expect(parseCoordinates("no numbers here")).toBeNull();
    expect(parseCoordinates("95.0, 31.2")).toBeNull();
  });
});
