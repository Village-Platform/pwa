import { S } from "../strings";

/**
 * `Retry-After` (seconds) in words: minutes rounded up, or hours (rounded up) past 90 minutes, for the
 * daily cap. Null when there is nothing to say.
 */
export function retryAfterText(seconds: number | null | undefined): string | null {
  if (seconds == null || seconds <= 0) return null;
  const minutes = Math.ceil(seconds / 60);
  return minutes > 90 ? S.foodRetryAfterHours(Math.ceil(minutes / 60)) : S.foodRetryAfterMinutes(minutes);
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Latin digits as Arabic-Indic ones (Android arabicDigits). */
export const arabicDigits = (text: string) => text.replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);

/**
 * How far the driver is (Android DriverMapCard.distanceText): under a kilometre in metres rounded to
 * 10, else kilometres with one decimal ("1.0" → "1"), the Arabic decimal separator and Arabic digits.
 */
export function distanceText(meters: number): string {
  if (meters < 1000) return S.foodDriverDistanceM(arabicDigits(String(Math.floor((meters + 5) / 10) * 10)));
  const km = (meters / 1000).toFixed(1).replace(/\.0$/, "").replace(".", "٫");
  return S.foodDriverDistanceKm(arabicDigits(km));
}
