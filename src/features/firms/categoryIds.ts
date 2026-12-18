/**
 * Explore keeps its category filter in the URL as `?category=3,7`: sorted, unique, positive ids.
 * An old single-id link (`?category=5`) is the one-item case. Anything malformed is dropped.
 */
export function parseCategoryIds(value: string | null | undefined): number[] {
  const ids = (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  return [...new Set(ids)].sort((a, b) => a - b);
}

/** The `?category=` value for a selection, or null when nothing is selected (the param is removed). */
export function formatCategoryIds(ids: readonly number[]): string | null {
  const clean = parseCategoryIds(ids.join(","));
  return clean.length ? clean.join(",") : null;
}
