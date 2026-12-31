import type { FoodOrderSummary, FoodRating, FoodRestaurantRating } from "../../api/types";

/*
 * Rating a delivered order (dorfsys#417, Android aghour#441). The reasons offered follow the score:
 * DorfSys takes the good ones only with 4 or 5 stars and the others only with 1 to 3, and refuses the
 * whole rating otherwise.
 */

export type RatingSide = "food" | "delivery";

export const MAX_COMMENT = 500;

/** Waiting for its first rating. `can_rate` stays true for a day after one, to change it. */
export const awaitsRating = (o: Pick<FoodOrderSummary, "can_rate" | "rating">) => o.can_rate === true && !o.rating;

const TAGS: Record<RatingSide, { bad: readonly string[]; good: readonly string[] }> = {
  food: {
    bad: ["food_cold", "food_missing_items", "food_wrong_order", "food_bad_taste", "food_small_portion"],
    good: ["food_tasty", "food_hot", "food_portion_good", "food_well_packed"],
  },
  delivery: {
    bad: ["delivery_late", "delivery_rude", "delivery_lost"],
    good: ["delivery_fast", "delivery_polite"],
  },
};

/** The reasons to offer for `score` stars; none before there are any. */
export const tagsFor = (side: RatingSide, score: number | null): readonly string[] =>
  score == null ? [] : TAGS[side][score >= 4 ? "good" : "bad"];

/** What the card holds while the customer fills it in. */
export interface RatingDraft {
  food: number | null;
  delivery: number | null;
  tags: string[];
  comment: string;
}

export const draftFrom = (rating: FoodRating | null | undefined): RatingDraft => ({
  food: rating?.food ?? null,
  delivery: rating?.delivery ?? null,
  tags: rating?.tags ?? [],
  comment: rating?.comment ?? "",
});

/** The body of `PUT aghour/orders/{token}/rating`. */
export interface RatingRequest {
  food: number;
  delivery?: number;
  tags: string[];
  comment: string;
}

/**
 * The draft as sent, or null until the food has stars. Only the reasons that go with the scores as they
 * are now are sent (a changed score leaves the other kind behind), and no delivery score for a pickup.
 */
export function ratingRequest(draft: RatingDraft, pickup: boolean): RatingRequest | null {
  if (draft.food == null) return null;
  const delivery = pickup ? null : draft.delivery;
  const offered = [...tagsFor("food", draft.food), ...tagsFor("delivery", delivery)];
  return {
    food: draft.food,
    ...(delivery != null && { delivery }),
    tags: offered.filter((tag) => draft.tags.includes(tag)),
    comment: draft.comment.trim().slice(0, MAX_COMMENT),
  };
}

const score = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;

/** An order's `rating`: null when there is none, or none this version can read. */
export function toRating(value: unknown): FoodRating | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  const food = score(r.food);
  if (food == null) return null;
  return {
    food,
    delivery: score(r.delivery),
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string") : [],
    comment: typeof r.comment === "string" ? r.comment : "",
  };
}

/** A restaurant's `rating`: null is «جديد», undefined (missing or unreadable) shows nothing. */
export function toRestaurantRating(value: unknown): FoodRestaurantRating | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== "object") return undefined;
  const { average, count } = value as Record<string, unknown>;
  return typeof average === "number" && average >= 1 && average <= 5 && typeof count === "number" && count > 0
    ? { average, count }
    : undefined;
}
