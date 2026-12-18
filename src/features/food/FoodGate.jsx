import { Navigate } from "react-router-dom";
import { useRefreshFeatures } from "../../lib/features";
import { useFoodFlags } from "../../lib/food/flags";

/**
 * Closes a food screen when its flag is known to be off (Android FoodNav): the tab off → Home; with
 * `ordering`, ordering off → the restaurants. While the app config is unknown the screen shows.
 */
export default function FoodGate({ ordering = false, children }) {
  useRefreshFeatures();
  const flags = useFoodFlags();
  if (flags.tab === false) return <Navigate to="/" replace />;
  if (ordering && flags.ordering === false) return <Navigate to="/food" replace />;
  return children;
}
