import type { AppConfig } from "../../api/types";
import { useAppConfig } from "../appConfig";

/**
 * Who sees the Food tab and who may order (Android AppConfigDto.foodTabOn / foodOrderingOn, #97).
 * - ordering: `food_ordering` on and a DorfSys URL set. The backend sends it to accounts only;
 * - tab: ordering, or `food_browsing` on (everyone can browse restaurants and menus) with a URL set.
 * - guestOrdering: the tab, and `food_guest_ordering` on (Android foodGuestOrderingOn);
 * - mayOrder: either of the two (Android mayOrder): the cart and checkout are open.
 * All are null while the app config is unknown: the tab stays hidden and no open screen is closed.
 */
export interface FoodFlags {
  tab: boolean | null;
  ordering: boolean | null;
  /**
   * Guests may order without an account (`food_guest_ordering`, backend#372), and in turn see only
   * food and stories: every other screen asks them to sign in. A guest gets it with `ordering` false.
   */
  guestOrdering: boolean | null;
  /** The caller may order: an account by `ordering`, a guest by `guestOrdering`. */
  mayOrder: boolean | null;
}

const hasUrl = (url: unknown) => typeof url === "string" && url.trim() !== "";

export function foodFlags(config: AppConfig | null): FoodFlags {
  if (!config) return { tab: null, ordering: null, guestOrdering: null, mayOrder: null };
  const url = hasUrl(config.dorfsys_api_url);
  const ordering = config.features.food_ordering === true && url;
  const tab = ordering || (config.features.food_browsing === true && url);
  const guestOrdering = tab && config.features.food_guest_ordering === true;
  return { tab, ordering, guestOrdering, mayOrder: ordering || guestOrdering };
}

export function useFoodFlags(): FoodFlags {
  return foodFlags(useAppConfig());
}
