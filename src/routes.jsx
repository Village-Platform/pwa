import RequireUser from "./components/RequireUser.jsx";
import RequireReviewer from "./components/RequireReviewer.jsx";
import { routes as home } from "./features/home/routes.jsx";
import { routes as firms } from "./features/firms/routes.jsx";
import { routes as news } from "./features/news/routes.jsx";
import { routes as account } from "./features/account/routes.jsx";
import { routes as notifications } from "./features/notifications/routes.jsx";
import { routes as review } from "./features/review/routes.jsx";
import { routes as users } from "./features/users/routes.jsx";
import { routes as emergency } from "./features/emergency/routes";
import { routes as support } from "./features/support/routes.jsx";
import { routes as favorites } from "./features/favorites/routes.jsx";
import { routes as market } from "./features/market/routes.jsx";
import { routes as food } from "./features/food/routes.jsx";
import { routes as stories } from "./features/stories/routes.jsx";
import { routes as search } from "./features/search/routes.jsx";
import { routes as guide } from "./features/guide/routes.jsx";
import FoodGate from "./features/food/FoodGate.jsx";
import RequireOrderer from "./components/RequireOrderer.jsx";

/**
 * Every screen, composed from the features. Each feature owns its screens and its `routes.jsx`
 * (src/features/<name>/). To add a feature: create its folder, export `routes` from it, add one
 * import and one spread here.
 *
 * A route entry is { path, element, guards?, tab? }:
 *   path    React Router path. URL paths double as deep links: a shared /firms/12 opens the firm.
 *   element the screen
 *   guards  wrappers, outermost first (see GUARDS below):
 *           "user"  signed-in users only (guests are sent to Login, then back here)
 *           "reviewer" admin or super_admin only (a hint; the server authorizes)
 *           "foodTab" the Food tab is on (food_browsing or food_ordering); off → Home
 *           "foodOrdering" the caller may order (food_ordering, or food_guest_ordering for a guest); tab off → Home, else → /food
 *           "orderer" signed in, or a guest while guests may order (food_guest_ordering); else Login
 *   tab     true: shown with the bottom tab bar (an exact path match, so only top-level screens)
 *
 * Guests view everything: a screen without the "user" guard is open to them, and an action on it
 * (react, comment, save, report…) asks them to sign in itself (lib/requireUser.ts).
 *
 * Order does not matter: React Router ranks routes by specificity (/firms/new beats /firms/:id).
 * Tab order in the bar is set by components/TabBar.jsx, not here.
 *
 * Food ordering has no tab (it opens from Home and Explore), so its screens are never `tab`. Turning
 * food off while one is open still sends the user Home: the foodTab guard (FoodGate) does that.
 */
export const routes = [
  ...home,
  ...firms,
  ...news,
  ...account,
  ...notifications,
  ...review,
  ...users,
  ...emergency,
  ...support,
  ...favorites,
  ...market,
  ...food,
  ...stories,
  ...guide,
  ...search,
];

const GUARDS = {
  user: ({ children }) => <RequireUser>{children}</RequireUser>,
  reviewer: ({ children }) => <RequireReviewer>{children}</RequireReviewer>,
  foodTab: ({ children }) => <FoodGate>{children}</FoodGate>,
  foodOrdering: ({ children }) => <FoodGate ordering>{children}</FoodGate>,
  orderer: ({ children }) => <RequireOrderer>{children}</RequireOrderer>,
  // A new flag-gated screen: add `name: ({ children }) => <FeatureGate flag="name">{children}</FeatureGate>`.
};

/** Wraps a route's element in its guards, outermost first. */
export function guarded({ element, guards = [] }) {
  return guards.reduceRight((el, name) => {
    const Guard = GUARDS[name];
    if (!Guard) throw new Error(`Unknown route guard: ${name}`);
    return <Guard>{el}</Guard>;
  }, element);
}

export const TAB_PATHS = routes.filter((r) => r.tab).map((r) => r.path);
