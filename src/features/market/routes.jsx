import Market from "./Market.jsx";
import Listing from "./Listing.jsx";

// TODO(feat/marketplace-sell): /market/new, /market/:id/edit and /my-listings.
export const routes = [
  { path: "/market", element: <Market />, tab: true },
  { path: "/market/:id", element: <Listing /> },
];
