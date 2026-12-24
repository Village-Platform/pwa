import { Navigate, useLocation } from "react-router-dom";
import { useFoodFlags } from "../lib/food/flags";
import { useSession } from "../lib/session";

/**
 * «طلباتي» and one order's screen: signed-in users, and guests while guests may order (it is how they
 * follow what they ordered; DorfSys shows a guest token only its own orders). Anyone else signs in.
 */
export default function RequireOrderer({ children }) {
  const { user } = useSession();
  const guestOrdering = useFoodFlags().guestOrdering === true;
  const location = useLocation();
  if (!user && !guestOrdering) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return children;
}
