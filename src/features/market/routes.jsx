import Market from "./Market.jsx";
import Listing from "./Listing.jsx";
import ListingForm from "./ListingForm.jsx";
import MyListings from "./MyListings.jsx";
import WantedHub from "./WantedHub.jsx";
import WantedForm from "./WantedForm.jsx";
import SavedSearchResults from "./SavedSearchResults.jsx";

export const routes = [
  { path: "/market", element: <Market />, tab: true },
  { path: "/market/:id", element: <Listing /> },
  // Sellers add and manage their listings (the server reviews new ones and some edits).
  { path: "/market/new", element: <ListingForm />, guards: ["user"] },
  { path: "/market/:id/edit", element: <ListingForm />, guards: ["user"] },
  { path: "/my-listings", element: <MyListings />, guards: ["user"] },
  // Real estate: طلبات الشراء والإيجار (browsing is open to guests) and the user's alerts (نبهني).
  { path: "/market/wanted", element: <WantedHub /> },
  { path: "/market/wanted/new", element: <WantedForm />, guards: ["user"] },
  { path: "/market/alerts/:id", element: <SavedSearchResults />, guards: ["user"] },
];
