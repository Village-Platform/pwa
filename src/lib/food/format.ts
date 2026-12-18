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
