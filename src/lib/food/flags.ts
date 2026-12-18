import type { AppConfig } from "../../api/types";
import { useAppConfig } from "../appConfig";

/**
 * Who sees the Food tab and who may order (Android AppConfigDto.foodTabOn / foodOrderingOn, #97).
 * - ordering: `food_ordering` on and a DorfSys URL set;
 * - tab: ordering, or `food_browsing` on (everyone can browse restaurants and menus) with a URL set.
 * Both are null while the app config is unknown: the tab stays hidden and no open screen is closed.
 */
export interface FoodFlags {
  tab: boolean | null;
  ordering: boolean | null;
}

const hasUrl = (url: unknown) => typeof url === "string" && url.trim() !== "";

export function foodFlags(config: AppConfig | null): FoodFlags {
  if (!config) return { tab: null, ordering: null };
  const url = hasUrl(config.dorfsys_api_url);
  const ordering = config.features.food_ordering === true && url;
  return { tab: ordering || (config.features.food_browsing === true && url), ordering };
}

export function useFoodFlags(): FoodFlags {
  return foodFlags(useAppConfig());
}
