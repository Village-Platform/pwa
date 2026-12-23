import Cart from "./Cart.jsx";
import Checkout from "./Checkout.jsx";
import Menu from "./Menu.jsx";
import Order from "./Order.jsx";
import Orders from "./Orders.jsx";
import Restaurants from "./Restaurants.jsx";

// Food ordering (DorfSys). Menus live under /food/restaurants/ so a slug can never be "cart" or "orders".
export const routes = [
  // Not a tab: food opens from Home's carousel and Explore's chips, and the screen has a back button.
  { path: "/food", element: <Restaurants />, guards: ["foodTab"], guest: true },
  { path: "/food/restaurants/:slug", element: <Menu />, guards: ["foodTab"], guest: true },
  // Guests may fill the cart. Checkout takes their name and phone while guests may order
  // (backend#372), and otherwise sends them to sign in (signing out there goes back to the cart).
  { path: "/food/cart", element: <Cart />, guards: ["foodOrdering"], guest: true },
  { path: "/food/checkout", element: <Checkout />, guards: ["foodOrdering"], guest: true },
  // The user's orders (accounts only: a guest sees just the order they placed) and one order's live
  // status (also opened by a food_order push, and where a guest's checkout lands).
  { path: "/food/orders", element: <Orders />, guards: ["foodOrdering", "user"] },
  { path: "/food/orders/:token", element: <Order />, guards: ["foodOrdering", "orderer"], guest: true },
];
