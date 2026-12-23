import { Navigate } from "react-router-dom";
import Account from "./Account.jsx";
import { Login, Register } from "./Auth.jsx";
import { ChangePassword, DeleteAccount } from "./AccountSecurity.jsx";
import EditProfile from "./EditProfile.jsx";
import Settings from "./Settings";

export const routes = [
  // حسابي is a pushed screen opened from the avatar in the Home and Explore headers (no tab).
  { path: "/account", element: <Account />, guest: true },
  { path: "/login", element: <Login />, guest: true },
  { path: "/register", element: <Register />, guest: true },
  { path: "/settings", element: <Settings />, guards: ["user"] },
  // Topic settings were removed: old links land in حسابي.
  { path: "/settings/notifications", element: <Navigate to="/account" replace /> },
  { path: "/edit-profile", element: <EditProfile />, guards: ["user"] },
  { path: "/change-password", element: <ChangePassword />, guards: ["user"] },
  { path: "/delete-account", element: <DeleteAccount />, guards: ["user"] },
];
