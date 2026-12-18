import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "../components/Toast.jsx";
import { useSession } from "./session";

/**
 * Runs `action` for a signed-in user; a guest sees `message` as a toast and goes to Login, then back
 * here (Android EngagementActions: Toast + onLogin). For hearts, reactions and comments.
 */
export function useRequireUser(): (message: string, action: () => void) => void {
  const { user } = useSession();
  const nav = useNavigate();
  const location = useLocation();
  const from = location.pathname + location.search;
  return useCallback(
    (message: string, action: () => void) => {
      if (user) return action();
      toast(message);
      nav("/login", { state: { from } });
    },
    [user, nav, from],
  );
}
