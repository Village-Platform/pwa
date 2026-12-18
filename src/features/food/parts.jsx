import { useState } from "react";
import Icon from "../../components/Icon.jsx";
import { Badge, BrandMark, SurfaceCard } from "../../components/ui.jsx";
import { subtotalCents, totalCents } from "../../lib/food/cart";
import { egp } from "../../lib/format";
import { S } from "../../lib/strings";

// Small pieces shared by the food screens (Android ui/food/FoodScreen.kt internals and ItemSheet.kt).

export function OpenBadge({ open }) {
  return open ? <Badge tone="green">{S.foodOpen}</Badge> : <Badge tone="gray">{S.foodClosed}</Badge>;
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
      className="w-11 h-11 grid place-items-center rounded-full text-ink disabled:text-line"
    >
      <Icon name={icon} />
    </button>
  );
  return (
    <div className="flex items-center rounded-full bg-surface2 shrink-0">
      {step(S.foodDecrease, "minus", quantity - 1, quantity > min)}
      <span className="min-w-6 text-center font-bold" aria-label={S.foodQuantity(quantity)} role="status">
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

/** "شوف السلة": the item count and the items' total, at the bottom of the menu. */
export function CartBar({ count, totalCents: total, onClick }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 bg-page px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
      <button
        type="button"
        onClick={onClick}
        className="mx-auto flex w-full max-w-xl min-h-[52px] items-center gap-3 rounded-[14px] bg-primary px-4 text-onPrimary font-bold active:opacity-80"
      >
        <span className="grid h-7 min-w-7 place-items-center rounded-lg bg-onPrimary/20 px-1 text-sm">{count}</span>
        <span className="flex-1 text-start text-[15px]">{S.foodViewCart}</span>
        <span className="text-[15px]">{egp(total)}</span>
      </button>
    </div>
  );
}

/** The items, the fees and the estimated total (DorfSys prices the order). */
export function Totals({ cart }) {
  return (
    <SurfaceCard className="p-3.5 space-y-2">
      <TotalRow label={S.foodSubtotal} value={egp(subtotalCents(cart))} />
      <TotalRow
        label={S.foodDelivery}
        value={cart.deliveryFeeCents === 0 ? S.foodFreeDelivery : egp(cart.deliveryFeeCents)}
      />
      {cart.serviceFeeCents > 0 && <TotalRow label={S.foodService} value={egp(cart.serviceFeeCents)} />}
      <hr className="border-line" />
      <TotalRow label={S.foodTotal} value={egp(totalCents(cart))} bold />
      <p className="text-xs text-muted pt-0.5">{S.foodTotalNote}</p>
    </SurfaceCard>
  );
}

function TotalRow({ label, value, bold = false }) {
  return (
    <div className={`flex items-center ${bold ? "text-base font-black" : "text-sm"}`}>
      <span className="flex-1">{label}</span>
      <span>{value}</span>
    </div>
  );
}
