import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { GoldButton, MessageBox, ScreenTitle, SurfaceCard, TextArea } from "../../components/ui.jsx";
import { lineDetails, lineKey, lineTotalCents, totalCents } from "../../lib/food/cart";
import { retryAfterText } from "../../lib/food/format";
import { egp } from "../../lib/format";
import { S } from "../../lib/strings";
import DeliveryPin from "./DeliveryPin.jsx";
import { AlertText, Totals } from "./parts.jsx";
import { useCheckout } from "./useCheckout";

/** The order screen of a tracking token. TODO(feat/food-orders): the screen itself. */
export const orderPath = (token) => `/food/orders/${encodeURIComponent(token)}`;

/**
 * Checkout (Android CheckoutScreen, #82 and #94): the account's name and phone (read-only: DorfSys takes
 * them from the DorfSys token), the address, an optional pin, notes, and the order. Signed-in users
 * only: a guest is sent to sign in first, and signing out here goes back to the cart.
 */
export default function Checkout() {
  const nav = useNavigate();
  const location = useLocation();
  const co = useCheckout({
    // The order screen takes checkout's place in history; the cart then leaves for the restaurants.
    onPlaced: (token, restaurantName) => nav(orderPath(token), { replace: true, state: { restaurantName } }),
    onBackToCart: () => nav("/food/cart", { replace: true }),
    onEditPhone: () => nav("/edit-profile"),
  });
  const { state, user, cart } = co;
  const [hadUser] = useState(!!user);

  if (!user) {
    return hadUser ? (
      <Navigate to="/food/cart" replace />
    ) : (
      <Navigate to="/login" replace state={{ from: location.pathname }} />
    );
  }

  const editable = !state.locked && !state.placing;
  const message = state.error && [state.error, retryAfterText(state.retryAfterSeconds)].filter(Boolean).join(" ");

  return (
    <div className="pb-44">
      <ScreenTitle title={S.foodCheckout} subtitle={cart ? S.foodCartFrom(cart.restaurantName) : null} />
      {!cart ? (
        <MessageBox text={S.foodCartGone} />
      ) : (
        <>
          <div className="px-4 pt-2 space-y-3.5">
            <SurfaceCard className="p-3.5">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 space-y-0.5">
                  <p className="text-[13px] text-muted">{S.foodYourDetails}</p>
                  <p className="font-bold text-[15px]">{user.name}</p>
                  <p className="text-sm text-start" dir="ltr">
                    {user.phone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => nav("/edit-profile")}
                  className="h-10 px-2 rounded-full text-sm font-semibold text-brand active:bg-surface2"
                >
                  {S.foodEditProfile}
                </button>
              </div>
              <p className="text-xs text-muted pt-1">{S.foodDetailsNote}</p>
            </SurfaceCard>

            <TextArea
              label={S.foodAddress}
              placeholder={S.foodAddressHint}
              rows={3}
              value={state.address}
              readOnly={!editable}
              onChange={(e) => co.setAddress(e.target.value)}
              error={state.addressError}
            />

            <DeliveryPin lat={state.lat} lng={state.lng} enabled={editable} onPin={co.setPin} onClear={co.clearPin} />

            <TextArea
              label={S.foodNotes}
              placeholder={S.foodNotesHint}
              rows={2}
              value={state.notes}
              readOnly={!editable}
              onChange={(e) => co.setNotes(e.target.value)}
            />

            <h2 className="font-bold text-[15px]">{S.foodOrderItems}</h2>
            <SurfaceCard className="p-3.5 space-y-2">
              {cart.lines.map((line) => (
                <div key={lineKey(line)} className="flex gap-1 text-sm">
                  <span className="w-8 shrink-0 text-muted">{line.quantity}×</span>
                  <div className="flex-1 min-w-0">
                    <p>{line.name}</p>
                    {lineDetails(line) && <p className="text-xs text-muted">{lineDetails(line)}</p>}
                  </div>
                  <span>{egp(lineTotalCents(line))}</span>
                </div>
              ))}
            </SurfaceCard>
            <Totals cart={cart} />
          </div>

          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto max-w-xl space-y-2">
              {message && <AlertText>{message}</AlertText>}
              {state.locked && <p className="text-xs text-muted">{S.foodLockedNote}</p>}
              <GoldButton
                className="w-full inline-flex items-center justify-center gap-2"
                onClick={co.placeOrder}
                disabled={state.placing}
                aria-busy={state.placing || undefined}
              >
                {state.placing && (
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-onPrimary border-t-transparent"
                  />
                )}
                {state.locked ? S.foodRetryOrder : S.foodPlaceOrder(egp(totalCents(cart)))}
              </GoldButton>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
