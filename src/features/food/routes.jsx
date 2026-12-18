import Cart from "./Cart.jsx";
import Checkout from "./Checkout.jsx";
import Menu from "./Menu.jsx";
import OrderPlaceholder from "./OrderPlaceholder.jsx";
import Restaurants from "./Restaurants.jsx";

// Food delivery (DorfSys). Menus live under /food/restaurants/ so a slug can never be "cart" or "orders".
export const routes = [
  { path: "/food", element: <Restaurants />, guards: ["foodTab"], tab: true },
  { path: "/food/restaurants/:slug", element: <Menu />, guards: ["foodTab"] },
  // Guests may fill the cart; checkout sends them to sign in (and signing out there goes back to the cart).
  { path: "/food/cart", element: <Cart />, guards: ["foodOrdering"] },
  { path: "/food/checkout", element: <Checkout />, guards: ["foodOrdering"] },
  // TODO(feat/food-orders): the order screen, and /food/orders ["foodOrdering", "user"].
  { path: "/food/orders/:token", element: <OrderPlaceholder />, guards: ["foodOrdering", "user"] },
];
