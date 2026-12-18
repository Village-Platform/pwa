import { Navigate } from "react-router-dom";
import Account from "./Account.jsx";
import { Login, Register } from "./Auth.jsx";
import { ChangePassword, DeleteAccount } from "./AccountSecurity.jsx";
import EditProfile from "./EditProfile.jsx";

export const routes = [
  // حسابي is a pushed screen opened from the avatar in the Home and Explore headers (no tab).
  { path: "/account", element: <Account /> },
  { path: "/login", element: <Login /> },
  { path: "/register", element: <Register /> },
  // Appearance is a dialog in حسابي now and topic settings were removed: old links land there.
  { path: "/settings", element: <Navigate to="/account" replace /> },
  { path: "/settings/notifications", element: <Navigate to="/account" replace /> },
  { path: "/edit-profile", element: <EditProfile />, guards: ["user"] },
  { path: "/change-password", element: <ChangePassword />, guards: ["user"] },
  { path: "/delete-account", element: <DeleteAccount />, guards: ["user"] },
];
