import Market from "./Market.jsx";
import Listing from "./Listing.jsx";
import ListingForm from "./ListingForm.jsx";
import MyListings from "./MyListings.jsx";

export const routes = [
  { path: "/market", element: <Market />, tab: true },
  { path: "/market/:id", element: <Listing /> },
  // Sellers add and manage their listings (the server reviews new ones and some edits).
  { path: "/market/new", element: <ListingForm />, guards: ["user"] },
  { path: "/market/:id/edit", element: <ListingForm />, guards: ["user"] },
  { path: "/my-listings", element: <MyListings />, guards: ["user"] },
];
