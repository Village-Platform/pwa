import type { FoodRestaurantRating } from "../../api/types";
import { Badge } from "../../components/ui.jsx";
import { arabicDigits } from "../../lib/format";
import { S } from "../../lib/strings";
import { Star } from "./Stars";

/**
 * «★ ٤٫٦ (٢٣ تقييم)» on a restaurant; «جديد» while it has too few ratings (`null`); nothing when
 * DorfSys says nothing about ratings (dorfsys#418).
 */
export default function RestaurantRating({ rating }: { rating?: FoodRestaurantRating | null }) {
  if (rating === undefined) return null;
  if (rating === null)
    return (
      <Badge tone="green" icon={undefined}>
        {S.foodRatingNew}
      </Badge>
    );
  const average = arabicDigits(rating.average.toFixed(1).replace(".", "٫"));
  const count = S.foodRatingCount(rating.count);
  return (
    <span
      role="img"
      aria-label={S.foodRatingSpoken(average, count)}
      className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[13px]"
    >
      <Star filled size={16} />
      {average} ({count})
    </span>
  );
}
