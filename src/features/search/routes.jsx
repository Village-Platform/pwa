import Search from "./Search.jsx";

// Public, no tab. Home's search box opens it; ?q= and ?type=articles are kept in the URL.
export const routes = [{ path: "/search", element: <Search /> }];
