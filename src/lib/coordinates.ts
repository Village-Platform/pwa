// Coordinates as the Android app writes them (ui/components/Coordinates.kt).

/** A point on the map, in degrees. */
export type LatLng = { lat: number; lng: number };

/** Default centre for maps with no location yet: أجهور الكبرى, Qalyubia (OpenStreetMap node 332495459). */
export const AGHOUR_DEFAULT: LatLng = { lat: 30.2992, lng: 31.1491 };

/** Six decimals is about 11 cm: finer than a phone's GPS, and what the server keeps. */
const SCALE = 6;

/**
 * |value| × 10⁶, rounded half up on the number's shortest decimal form (what String() prints), like
 * Android's BigDecimal.valueOf(value).setScale(6, HALF_UP). Rounding the binary value instead (toFixed)
 * turns 31.2173455 into 31.217345.
 */
function scaled(value: number): bigint {
  const [mantissa, exponent = "0"] = String(Math.abs(value)).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  let digits = whole + fraction;
  const cut = whole.length + Number(exponent) + SCALE; // digits kept before rounding
  if (cut < 0) return 0n;
  digits = digits.padEnd(cut + 1, "0");
  const kept = cut === 0 ? 0n : BigInt(digits.slice(0, cut));
  return digits[cut] >= "5" ? kept + 1n : kept;
}

function parts(value: number) {
  const n = scaled(value);
  const text = n.toString().padStart(SCALE + 1, "0");
  // A value that rounds to zero has no sign ("0.000000", never "-0.000000").
  const sign = value < 0 && n !== 0n ? "-" : "";
  return { sign, whole: text.slice(0, -SCALE), fraction: text.slice(-SCALE) };
}

/** "30.360100": a fixed six-decimal form for the form fields and the API. Latin digits always. */
export function formatCoordinate(value: number) {
  const { sign, whole, fraction } = parts(value);
  return `${sign}${whole}.${fraction}`;
}

/** "30.3601": the shortest form, for links. Never scientific notation. */
export function compactCoordinate(value: number) {
  const { sign, whole, fraction } = parts(value);
  const trimmed = fraction.replace(/0+$/, "");
  return trimmed ? `${sign}${whole}.${trimmed}` : `${sign}${whole}`;
}

// Parsing lives in format.ts (beside normalizeDigits); new code imports it from here.
export { parseCoordinates, validCoordinates } from "./format";
