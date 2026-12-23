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
import { routes as guide } from "./features/guide/routes.jsx";
import FoodGate from "./features/food/FoodGate.jsx";
import { MemberOnly, RequireOrderer } from "./components/GuestGate.jsx";

/**
 * Every screen, composed from the features. Each feature owns its screens and its `routes.jsx`
 * (src/features/<name>/). To add a feature: create its folder, export `routes` from it, add one
 * import and one spread here.
 *
 * A route entry is { path, element, guards?, tab?, guest? }:
 *   path    React Router path. URL paths double as deep links: a shared /firms/12 opens the firm.
 *   element the screen
 *   guards  wrappers, outermost first (see GUARDS below):
 *           "user"  signed-in users only (guests are sent to Login, then back here)
 *           "reviewer" admin or super_admin only (a hint; the server authorizes)
 *           "foodTab" the Food tab is on (food_browsing or food_ordering); off → Home
 *           "foodOrdering" the caller may order (food_ordering, or food_guest_ordering for a guest); tab off → Home, else → /food
 *           "orderer" signed in, or a guest while guests may order (food_guest_ordering); else Login
 *   tab     true: shown with the bottom tab bar (an exact path match, so only top-level screens)
 *   guest   true: open to guests while guests may order food (backend#372). Every other screen asks
 *           such a guest to sign in (GuestGate.jsx), as our backend refuses them there. Only food,
 *           the story viewer, Home, حسابي and signing in are open.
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
];

const GUARDS = {
  user: ({ children }) => <RequireUser>{children}</RequireUser>,
  reviewer: ({ children }) => <RequireReviewer>{children}</RequireReviewer>,
  foodTab: ({ children }) => <FoodGate>{children}</FoodGate>,
  foodOrdering: ({ children }) => <FoodGate ordering>{children}</FoodGate>,
  orderer: ({ children }) => <RequireOrderer>{children}</RequireOrderer>,
  member: ({ children }) => <MemberOnly>{children}</MemberOnly>,
  // A new flag-gated screen: add `name: ({ children }) => <FeatureGate flag="name">{children}</FeatureGate>`.
};

/** Wraps a route's element in its guards, outermost first; "member" first unless the route is `guest`. */
export function guarded({ element, guards = [], guest = false }) {
  return (guest ? guards : ["member", ...guards]).reduceRight((el, name) => {
    const Guard = GUARDS[name];
    if (!Guard) throw new Error(`Unknown route guard: ${name}`);
    return <Guard>{el}</Guard>;
  }, element);
}

export const TAB_PATHS = routes.filter((r) => r.tab).map((r) => r.path);
