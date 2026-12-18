import Emergency from "./Emergency";

// Public, no tab. Home's card opens it; ?q=, ?filter= and ?section= are kept in the URL.
export const routes = [{ path: "/emergency", element: <Emergency /> }];
