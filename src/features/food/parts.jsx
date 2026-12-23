import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Icon from "../../components/Icon.jsx";
import { ApiError } from "../../api/client";
import { Badge, BrandMark, SurfaceCard } from "../../components/ui.jsx";
import { onlyType, subtotalCents, totalCents } from "../../lib/food/cart";
import { restaurantOpen } from "../../lib/food/model";
import { DELIVERY, PICKUP } from "../../lib/food/orderType";
import { nextOpening, nextOpeningText } from "../../lib/food/openingHours";
import { prefersReducedMotion } from "../../lib/bannerTarget";
import { arabicNumber, egp } from "../../lib/format";
import { S } from "../../lib/strings";

// Small pieces shared by the food screens (Android ui/food/FoodScreen.kt internals and ItemSheet.kt).

/** A failed load in words, for MessageBox: the server's (or DorfSys's) Arabic message, never a technical one. */
export function errorText(error) {
  return error instanceof ApiError && error.message ? error.message : S.genericError;
}

/**
 * «مفتوح», or for a closed restaurant when it opens next («يفتح 5:00 م», «يفتح بكرة 12:00 م»), from its
 * opening hours. One that is inside its hours but has stopped taking orders, or whose hours are
 * unknown, says only «مقفول دلوقتي»: the hours cannot say when it will take orders again.
 */
export function OpenBadge({ restaurant }) {
  if (restaurantOpen(restaurant)) return <Badge tone="green">{S.foodOpen}</Badge>;
  const next = restaurant.open_now ? null : nextOpening(restaurant.opening_hours);
  return <Badge tone="gray">{next ? nextOpeningText(next) : S.foodClosed}</Badge>;
}

/** The restaurant's logo from DorfSys (an absolute URL), or the app's mark when it has none or it fails. */
export function RestaurantLogo({ url, size = 56 }) {
  const [failed, setFailed] = useState(false);
  const src = url?.trim() && !failed ? url : null;
  return (
    <div
      className="bg-surface2 grid place-items-center overflow-hidden shrink-0"
      style={{ width: size, height: size, borderRadius: size * 0.28 }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="opacity-40" style={{ width: size * 0.6, height: size * 0.6 }}>
          <BrandMark className="w-full h-full object-contain" />
        </div>
      )}
    </div>
  );
}

/** Shown over a list that came from the offline copy. */
export function OfflineBanner() {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-surface2 px-3 py-2.5 text-[13px]" role="status">
      <Icon name="cloudOff" size={20} className="text-muted" />
      <span>{S.foodOffline}</span>
    </div>
  );
}

/** The cart icon with the number of items on it; the number is hidden while the cart is empty. */
export function CartButton({ count, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={S.foodCartDescription(count)}
      className="relative w-12 h-12 grid place-items-center rounded-full active:bg-surface2"
    >
      <Icon name="cart" size={24} />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-onPrimary text-[10px] font-bold grid place-items-center"
        >
          {count}
        </span>
      )}
    </button>
  );
}

/** − n +, from `min` to `max` (with min 0, 0 removes a cart line). */
export function QuantityStepper({ quantity, onChange, max, min = 1 }) {
  const step = (label, icon, to, enabled) => (
    <button
      type="button"
      aria-label={label}
      disabled={!enabled}
      onClick={() => onChange(to)}
      className="w-12 h-12 grid place-items-center rounded-full text-ink disabled:text-line"
    >
      <Icon name={icon} />
    </button>
  );
  return (
    <div className="flex items-center rounded-full bg-surface2 shrink-0">
      {step(S.foodDecrease, "minus", quantity - 1, quantity > min)}
      <span className="text-center font-bold" aria-label={S.foodQuantity(quantity)} role="status">
        {quantity}
      </span>
      {step(S.foodIncrease, "plus", quantity + 1, quantity < max)}
    </div>
  );
}

/** A message in red, for an error that is a sentence rather than an ApiError. */
export function AlertText({ children }) {
  return (
    <div className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad" role="alert">
      {children}
    </div>
  );
}

/**
 * Plays a Web Animation on `el`, then calls `done`. Calls it at once where there is nothing to play: no
 * element, no Web Animations (jsdom), or the user asked for reduced motion.
 */
export function play(el, keyframes, options, done = undefined) {
  if (!el || typeof el.animate !== "function" || prefersReducedMotion()) return done?.();
  const animation = el.animate(keyframes, options);
  if (done) animation.finished.then(done, done);
}

/** A springy overshoot, close to Compose's DampingRatioMediumBouncy. */
const BOUNCY = "cubic-bezier(.34,1.56,.64,1)";

/**
 * "شوف السلة": the item count and the items' total, at the bottom of the menu (Android CartBar). It
 * slides up with the first item and away with the last, keeping its last numbers while it leaves; the
 * count pops on every add, where the eye goes next. `cart` is this restaurant's cart, or null.
 */
export function CartBar({ cart, count, totalCents: total, onClick }) {
  const [shown, setShown] = useState(cart ? { count, total } : null);
  const [leaving, setLeaving] = useState(false);
  const bar = useRef(null);
  const badge = useRef(null);
  // Derived state: follow the cart while there is one (React's "adjust state during render").
  if (cart && (shown?.count !== count || shown?.total !== total || leaving)) {
    setShown({ count, total });
    setLeaving(false);
  } else if (!cart && shown && !leaving) {
    setLeaving(true);
  }

  const visible = !!shown;
  useLayoutEffect(() => {
    if (visible && !leaving)
      play(
        bar.current,
        [
          { transform: "translateY(100%)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 220, easing: "ease-out" },
      );
  }, [visible, leaving]);
  useEffect(() => {
    if (!leaving) return;
    let gone = false;
    play(
      bar.current,
      [
        { transform: "none", opacity: 1 },
        { transform: "translateY(100%)", opacity: 0 },
      ],
      { duration: 180, easing: "ease-in", fill: "forwards" },
      () => !gone && setShown(null),
    );
    return () => {
      gone = true;
    };
  }, [leaving]);
  const shownCount = shown?.count;
  useEffect(() => {
    if (shownCount != null)
      play(badge.current, [{ transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 320, easing: BOUNCY });
  }, [shownCount]);

  if (!shown) return null;
  return (
    <div
      ref={bar}
      className="fixed inset-x-0 bottom-0 z-30 bg-page px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]"
    >
      <button
        type="button"
        onClick={onClick}
        disabled={leaving}
        className="mx-auto flex w-full max-w-xl min-h-[52px] items-center gap-3 rounded-[14px] bg-primary px-4 text-onPrimary font-bold active:opacity-80"
      >
        <span ref={badge} className="grid h-7 min-w-7 place-items-center rounded-lg bg-onPrimary/20 px-1 text-sm">
          {arabicNumber(shown.count)}
        </span>
        <span className="flex-1 text-start text-[15px]">{S.foodViewCart}</span>
        <span className="text-[15px]">{egp(shown.total)}</span>
      </button>
    </div>
  );
}

/** The round green + with a white ring, on a menu item (the whole row is the button; this only shows it). */
export function AddCircle({ className = "" }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full border-2 border-surface bg-primary text-onPrimary ${className}`}
    >
      <Icon name="plus" size={20} />
    </span>
  );
}

/** The total, small label over a big number, beside a bottom bar's button (cart and checkout). */
export function BarTotal({ cents }) {
  return (
    <div className="shrink-0">
      <p className="text-xs text-muted">{S.foodTotal}</p>
      <p className="text-lg font-extrabold">{egp(cents)}</p>
    </div>
  );
}

/** The mark of each way to get an order. */
export const ORDER_TYPE_ICON = { delivery: "delivery", pickup: "storefront" };

/** The items, the fees and the estimated total (DorfSys prices the order). Pickup has no delivery fee. */
export function Totals({ cart, orderType = onlyType(cart) }) {
  const fee = cart.deliveryFeeCents === 0 ? S.foodFreeDelivery : egp(cart.deliveryFeeCents);
  return (
    <SurfaceCard className="p-3.5 space-y-2">
      <TotalRow label={S.foodSubtotal} value={egp(subtotalCents(cart))} />
      {/* The cart, before the user picks delivery or pickup: the fee is an "if", and not in the total. */}
      {orderType !== PICKUP && (
        <TotalRow label={S.foodDelivery} value={orderType === DELIVERY ? fee : S.foodDeliveryIf(fee)} />
      )}
      {cart.serviceFeeCents > 0 && <TotalRow label={S.foodService} value={egp(cart.serviceFeeCents)} />}
      <hr className="border-line" />
      <TotalRow label={S.foodTotal} value={egp(totalCents(cart, orderType))} bold />
      <p className="text-xs text-muted pt-0.5">{S.foodTotalNote}</p>
    </SurfaceCard>
  );
}

function TotalRow({ label, value, bold = false }) {
  return (
    <div className={`flex items-center ${bold ? "text-base font-extrabold" : "text-sm"}`}>
      <span className="flex-1">{label}</span>
      <span>{value}</span>
    </div>
  );
}
