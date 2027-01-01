import SupporterPay from "./SupporterPay";
import SupporterPlans from "./SupporterPlans";
import SupporterStatus from "./SupporterStatus";
import SupportRedirect from "./SupportRedirect";

// A plan belongs to an account, so a guest signs in first and comes back.
export const routes = [
  { path: "/support", element: <SupportRedirect /> },
  { path: "/support/plans", element: <SupporterPlans />, guards: ["user"] },
  { path: "/support/pay", element: <SupporterPay />, guards: ["user"] },
  { path: "/support/status", element: <SupporterStatus />, guards: ["user"] },
];
