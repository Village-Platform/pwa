import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import { Dialog, GhostButton, GoldButton, ScreenTitle, SurfaceCard } from "../../components/ui.jsx";
import {
  MAX_ITEMS,
  cartStore,
  itemCount,
  lineDetails,
  lineKey,
  lineTotalCents,
  totalCents,
  useCart,
  useFlagged,
} from "../../lib/food/cart";
import { useAppConfig } from "../../lib/appConfig";
import { restaurant } from "../../lib/food/dorfsys";
import { offered } from "../../lib/food/orderType";
import { arabicNumber, egp } from "../../lib/format";
import { useFoodFlags } from "../../lib/food/flags";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { AlertText, BarTotal, QuantityStepper, Totals, play } from "./parts.jsx";
import { forgetJustPlaced, wasJustPlaced } from "./useCheckout";

export const menuPath = (slug) => `/food/restaurants/${encodeURIComponent(slug)}`;

/**
 * The cart (Android CartScreen): its lines with quantities, the fees and an estimated total. The
 * button goes to checkout, or for a guest to sign in first and then to checkout, with the total beside
 * it whatever the scroll. Lines DorfSys refused at checkout are marked until removed, and the button
 * waits until they are.
 */
export default function Cart() {
  const nav = useNavigate();
  const location = useLocation();
  const cart = useCart();
  const flagged = useFlagged();
  const { user } = useSession();
  // Signed in, or a guest while guests may order (backend#372): straight to checkout.
  const guestOrdering = useFoodFlags().guestOrdering === true;
  const mayOrder = !!user || guestOrdering;
  const [confirmClear, setConfirmClear] = useState(false);
  // Back from the order just placed: the emptied cart has nothing to show.
  const [leave] = useState(() => !cart && wasJustPlaced());
  useEffect(() => forgetJustPlaced(), []);
  // The saved cart may be older than the restaurant's ways to order and its fee.
  const slug = cart?.restaurantSlug;
  const ready = useAppConfig() != null;
  useEffect(() => {
    if (!slug || !ready) return;
    let gone = false;
    restaurant(slug).then(
      (r) => !gone && !r.offline && cartStore.updateRestaurant(r.data),
      () => {}, // Checkout says what is wrong, if anything is.
    );
    return () => {
      gone = true;
    };
  }, [slug, ready]);
  if (leave) return <Navigate to="/food" replace />;

  const count = itemCount(cart);
  const noKnownType = !!cart && offered(cart.orderTypes).length === 0;
  const refused = !!cart && cart.lines.some((l) => flagged.has(l.menuItemId));

  const backToMenu = () => {
    // Opened from this restaurant's menu: go back to it rather than stacking another copy.
    if (location.state?.fromMenu === cart.restaurantSlug) nav(-1);
    else nav(menuPath(cart.restaurantSlug));
  };
  const next = () => (mayOrder ? nav("/food/checkout") : nav("/login", { state: { from: "/food/checkout" } }));

  return (
    <div className={`compose-text ${cart ? "pb-28" : "pb-6"}`}>
      <ScreenTitle
        title={S.foodCart}
        subtitle={cart ? S.foodCartFrom(cart.restaurantName) : null}
        action={
          // Quiet: emptying the cart is rare, and it asks first.
          cart && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              aria-label={S.foodClearCart}
              className="w-12 h-12 grid place-items-center rounded-full text-muted active:bg-surface2"
            >
              <Icon name="trash" size={24} />
            </button>
          )
        }
      />
      {!cart ? (
        <EmptyCart onBrowse={() => nav("/food")} />
      ) : (
        <div className="px-4 pt-2 space-y-2.5">
          {refused && <AlertText>{S.foodItemsRefused}</AlertText>}
          {noKnownType && <AlertText>{S.foodNoKnownType}</AlertText>}
          {cart.lines.map((line) => (
            <CartLineRow
              key={lineKey(line)}
              line={line}
              max={MAX_ITEMS - (count - line.quantity)}
              unavailable={flagged.has(line.menuItemId)}
              onQuantity={(q) => cartStore.setQuantity(lineKey(line), q)}
            />
          ))}
          <AddMoreRow onClick={backToMenu} />
          <Totals cart={cart} />
        </div>
      )}
      {cart && (
        <div className="fixed inset-x-0 bottom-0 z-30 bg-surface px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-xl items-center gap-3.5">
            <BarTotal cents={totalCents(cart)} />
            {/* Refused items go first: DorfSys would refuse the order again. */}
            <GoldButton className="flex-1" disabled={refused || noKnownType} onClick={next}>
              {mayOrder ? S.foodGoToCheckout : S.foodSignInToOrder}
            </GoldButton>
          </div>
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
  const card = useRef(null);
  const removing = useRef(false);
  // The last one out: the line fades and folds away before it leaves the cart.
  const change = (q) => {
    if (q > 0) return onQuantity(q);
    if (removing.current) return;
    removing.current = true;
    const el = card.current;
    play(
      el,
      [
        { opacity: 1, height: `${el?.offsetHeight ?? 0}px` },
        { opacity: 0, height: "0px", paddingBlock: "0px" },
      ],
      { duration: 200, easing: "ease-in", fill: "forwards" },
      () => onQuantity(0),
    );
  };
  return (
    <SurfaceCard ref={card} className="flex items-center gap-2 overflow-hidden p-3">
      <div className="flex-1 min-w-0 space-y-0.5">
        <p className="font-bold text-[15px]">{line.name}</p>
        {details && <p className="text-[13px] text-muted">{details}</p>}
        <p className="flex items-center gap-1.5">
          <span className="font-bold text-sm">{egp(lineTotalCents(line))}</span>
          {/* "50 ج.م × ٢": how the line's total is made, once there is more than one. */}
          {line.quantity > 1 && (
            <span className="text-xs text-muted">
              {S.foodUnitTimes(egp(line.unitPriceCents), arabicNumber(line.quantity))}
            </span>
          )}
        </p>
        {unavailable && <p className="text-[13px] font-bold text-bad">{S.foodLineUnavailable}</p>}
      </div>
      {/* Down to 0 here: the last one removes the line. */}
      <QuantityStepper quantity={line.quantity} onChange={change} max={max} min={0} />
    </SurfaceCard>
  );
}

/** «زوّد من المنيو»: back to this restaurant's menu, right under the items. */
function AddMoreRow({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-[14px] px-1.5 py-2.5 text-sm font-bold text-brand active:bg-surface2"
    >
      <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-primary/12">
        <Icon name="plus" size={18} />
      </span>
      {S.foodAddMore}
    </button>
  );
}

/** An empty cart: a picture, one line, and the way back to the restaurants. */
function EmptyCart({ onBrowse }) {
  return (
    <div className="flex flex-col items-center gap-3.5 px-8 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid h-[88px] w-[88px] place-items-center rounded-full bg-surface2 text-muted"
      >
        <Icon name="cart" size={40} />
      </span>
      <p className="text-[15px]">{S.foodCartEmpty}</p>
      <GhostButton onClick={onBrowse}>{S.foodBrowseRestaurants}</GhostButton>
    </div>
  );
}
