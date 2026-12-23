import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useFoodFlags } from "../lib/food/flags";
import { useSession } from "../lib/session";
import { S } from "../lib/strings";
import { BrandLogo, GhostButton, GoldButton, ScreenTitle } from "./ui.jsx";

/*
 * Guests who may order food see only food and stories (backend#372, Android ui/navigation/GuestGate.kt): while
 * `food_guest_ordering` is on, our backend answers a guest token 401 `sign_in_required` everywhere
 * else, so those screens ask them to sign in instead of failing. With the flag off (or unknown) guests
 * browse as before.
 */

/** A guest while guests may order: they see food and stories only. */
export function useGuestFoodOnly() {
  const { user } = useSession();
  const guestOrdering = useFoodFlags().guestOrdering === true;
  return !user && guestOrdering;
}

/** Why to sign in, and a way back to food: shown in place of a screen a guest can't open. */
export function SignInRequired() {
  const nav = useNavigate();
  const location = useLocation();
  const from = location.pathname + location.search;
  return (
    <div className="pb-8">
      <ScreenTitle title="" />
      <div className="px-5 pt-2 space-y-4 text-center">
        <div className="flex justify-center">
          <BrandLogo className="h-24" />
        </div>
        <h1 className="text-2xl font-black">{S.guestSignInTitle}</h1>
        <p className="text-muted">{S.guestSignInBody}</p>
        <GoldButton className="w-full" onClick={() => nav("/login", { state: { from } })}>
          {S.login}
        </GoldButton>
        <GhostButton className="w-full" onClick={() => nav("/food")}>
          {S.guestOrderFood}
        </GhostButton>
      </div>
    </div>
  );
}

/** Every screen but food, the story viewer, Home, حسابي and signing in: guests who may order see SignInRequired. */
export function MemberOnly({ children }) {
  return useGuestFoodOnly() ? <SignInRequired /> : children;
}

/**
 * One order's screen: signed-in users, and guests while guests may order (it is how they follow the
 * order they just placed; DorfSys shows a guest token only its own orders). Anyone else signs in.
 */
export function RequireOrderer({ children }) {
  const { user } = useSession();
  const guestOrdering = useFoodFlags().guestOrdering === true;
  const location = useLocation();
  if (!user && !guestOrdering) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return children;
}
