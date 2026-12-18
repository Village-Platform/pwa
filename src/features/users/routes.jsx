import UserProfile from "./UserProfile.jsx";

export const routes = [
  // Anyone's public profile: opened from a firm's owner card and an article's author.
  { path: "/users/:id", element: <UserProfile /> },
];
