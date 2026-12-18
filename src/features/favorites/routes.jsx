import Favorites from "./Favorites.jsx";

export const routes = [{ path: "/favorites", element: <Favorites />, guards: ["user"] }];
