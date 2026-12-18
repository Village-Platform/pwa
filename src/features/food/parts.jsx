import { useState } from "react";
import Icon from "../../components/Icon.jsx";
import { Badge, BrandMark } from "../../components/ui.jsx";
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
