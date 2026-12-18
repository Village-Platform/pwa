import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Dialog, GhostButton, GoldButton, MessageBox, ScreenTitle, SurfaceCard } from "../../components/ui.jsx";
import {
  MAX_ITEMS,
  cartStore,
  itemCount,
  lineDetails,
  lineKey,
  lineTotalCents,
  useCart,
  useFlagged,
} from "../../lib/food/cart";
import { egp } from "../../lib/format";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { AlertText, QuantityStepper, Totals } from "./parts.jsx";
import { forgetJustPlaced, wasJustPlaced } from "./useCheckout";

export const menuPath = (slug) => `/food/restaurants/${encodeURIComponent(slug)}`;

/**
 * The cart (Android CartScreen): its lines with quantities, the fees and an estimated total. The
 * button goes to checkout, or for a guest to sign in first and then to checkout. Lines DorfSys refused
 * at checkout are marked until removed, and the button waits until they are.
 */
export default function Cart() {
  const nav = useNavigate();
  const location = useLocation();
  const cart = useCart();
  const flagged = useFlagged();
  const { user } = useSession();
  const [confirmClear, setConfirmClear] = useState(false);
  // Back from the order just placed: the emptied cart has nothing to show.
  const [leave] = useState(() => !cart && wasJustPlaced());
  useEffect(() => forgetJustPlaced(), []);
  if (leave) return <Navigate to="/food" replace />;

  const count = itemCount(cart);
  const refused = !!cart && cart.lines.some((l) => flagged.has(l.menuItemId));

  const backToMenu = () => {
    // Opened from this restaurant's menu: go back to it rather than stacking another copy.
    if (location.state?.fromMenu === cart.restaurantSlug) nav(-1);
    else nav(menuPath(cart.restaurantSlug));
  };
  const next = () => (user ? nav("/food/checkout") : nav("/login", { state: { from: "/food/checkout" } }));

  return (
    <div className={cart ? "pb-28" : "pb-6"}>
      <ScreenTitle
        title={S.foodCart}
        subtitle={cart ? S.foodCartFrom(cart.restaurantName) : null}
        action={
          cart && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="h-10 px-3 rounded-full text-sm font-semibold text-bad active:bg-surface2"
            >
              {S.foodClearCart}
            </button>
          )
        }
      />
      {!cart ? (
        <MessageBox text={S.foodCartEmpty} />
      ) : (
        <div className="px-4 pt-2 space-y-2.5">
          {refused && <AlertText>{S.foodItemsRefused}</AlertText>}
          {cart.lines.map((line) => (
            <CartLineRow
              key={lineKey(line)}
              line={line}
              max={MAX_ITEMS - (count - line.quantity)}
              unavailable={flagged.has(line.menuItemId)}
              onQuantity={(q) => cartStore.setQuantity(lineKey(line), q)}
            />
          ))}
          <Totals cart={cart} />
          <GhostButton className="w-full" onClick={backToMenu}>
            {S.foodBackToMenu}
          </GhostButton>
        </div>
      )}
      {cart && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {/* Refused items go first: DorfSys would refuse the order again. */}
          <GoldButton className="mx-auto block w-full max-w-xl" disabled={refused} onClick={next}>
            {user ? S.foodGoToCheckout : S.foodSignInToOrder}
          </GoldButton>
        </div>
      )}
      {confirmClear && (
        <Dialog
          title={S.foodClearCart}
          confirm={S.foodClearCart}
          danger
          onConfirm={() => {
            setConfirmClear(false);
            cartStore.clear();
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
}

function CartLineRow({ line, max, unavailable, onQuantity }) {
  const details = lineDetails(line);
  return (
    <SurfaceCard className="flex items-center gap-2 p-3">
      <div className="flex-1 min-w-0 space-y-0.5">
        <p className="font-bold text-[15px]">{line.name}</p>
        {details && <p className="text-[13px] text-muted">{details}</p>}
        <p className="font-bold text-sm">{egp(lineTotalCents(line))}</p>
        {unavailable && <p className="text-[13px] font-bold text-bad">{S.foodLineUnavailable}</p>}
      </div>
      {/* Down to 0 here: the last one removes the line. */}
      <QuantityStepper quantity={line.quantity} onChange={onQuantity} max={max} min={0} />
    </SurfaceCard>
  );
}
