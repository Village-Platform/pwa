import { Navigate } from "react-router-dom";
import { useSession } from "../../lib/session";
import { isSupporter } from "../../lib/supporter";

/** `/support`, where every support button and old links go: the plans, or a supporter's own «الدعم». */
export default function SupportRedirect() {
  const { user } = useSession();
  return <Navigate to={isSupporter(user) ? "/support/status" : "/support/plans"} replace />;
}
