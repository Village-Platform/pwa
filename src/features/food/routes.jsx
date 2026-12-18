import Menu from "./Menu.jsx";
import Restaurants from "./Restaurants.jsx";

// Food delivery (DorfSys). Menus live under /food/restaurants/ so a slug can never be "cart" or "orders".
export const routes = [
  { path: "/food", element: <Restaurants />, guards: ["foodTab"], tab: true },
  { path: "/food/restaurants/:slug", element: <Menu />, guards: ["foodTab"] },
  // TODO(feat/food-checkout): /food/cart ["foodOrdering"], /food/checkout ["foodOrdering", "user"].
  // TODO(feat/food-orders): /food/orders and /food/orders/:token ["foodOrdering", "user"].
];
