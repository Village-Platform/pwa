import Icon from "../../components/Icon.jsx";
import { arabicNumber } from "../../lib/format";
import { hasDriver, statusLabel } from "../../lib/food/status";
import { orderProgress } from "../../lib/food/tracking";
import { S } from "../../lib/strings";
import OrderStepBar from "../food/OrderStepBar";
import { arabicClock, statusTitle, useArrival, useReadyEstimate } from "../food/orderWords";

// Food ordering's entry points on Home (Android ui/home/HomeFood.kt). Food has no tab: it opens from
// the first slide of «الإعلانات الرئيسية» and from the strip under it.

/**
 * Food ordering as the carousel's first slide, drawn by the app: green, a gold food mark,
 * «اطلب أكل», a line and a white «اطلب» pill. Fills the slide frame HomeBanners gives it.
 * Text heights are Android's: Noto Sans Arabic's own line (2.125em), as Compose draws these styles.
 */
export function HomeFoodSlide({ onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${S.foodTitle}، ${S.foodHomeSubtitle}`}
      className="absolute inset-0 block text-start overflow-hidden bg-linear-to-br from-primary to-primary/78 text-onPrimary"
    >
      {/* A large faint mark in the empty top-end corner: the slide's picture, in the brand's colours. */}
      <span className="absolute -top-3.5 end-2 opacity-12" aria-hidden="true">
        <Icon name="restaurant" size={130} />
      </span>
      <span className="relative flex h-full items-end gap-2.5 px-[18px] py-4">
        <span className="flex-1 min-w-0 self-center flex flex-col gap-1.5">
          <span className="w-[46px] h-[46px] rounded-full bg-gold text-onGold grid place-items-center">
            <Icon name="restaurant" size={28} />
          </span>
          <span className="block text-[22px] leading-[2.125] font-extrabold">{S.foodTitle}</span>
          <span className="block text-xs leading-[2.125] opacity-88 line-clamp-2">{S.foodHomeSubtitle}</span>
        </span>
        <span className="shrink-0 flex items-center gap-1 rounded-full bg-onPrimary text-primary px-3.5 py-2 text-sm leading-[2.125] font-bold">
          {S.foodHomeOrder}
          {/* Forward: the back arrow turned around (Icon already mirrors it for RTL). */}
          <span className="-scale-x-100 grid">
            <Icon name="back" size={16} />
          </span>
        </span>
      </span>
    </button>
  );
}

/** Under the carousel: the order on its way, the cart waiting to be ordered, or a way into food. */
export function HomeFoodStrip({ strip, onOrder, onCart, onOpen }) {
  if (!strip) return null;
  if (strip.kind === "entry") {
    return (
      <div className="px-4 mt-2.5">
        <button
          type="button"
          onClick={onOpen}
          className="w-full flex items-center gap-2 rounded-[14px] bg-highlight px-4 py-[11px] text-start active:opacity-80"
        >
          <span className="text-goldInk">
            <Icon name="restaurant" size={18} />
          </span>
          <span className="flex-1 min-w-0 truncate text-xs leading-[2.125] font-semibold text-ink">
            {S.foodHomeEntry}
          </span>
          <span className="shrink-0 text-sm leading-[2.125] font-bold text-brand">{S.foodHomeOrder}</span>
        </button>
      </div>
    );
  }
  if (strip.kind === "order") return <ActiveOrderCard active={strip.active} onClick={() => onOrder(strip.active)} />;
  return (
    <div className="px-4 mt-2.5">
      <button
        type="button"
        onClick={onCart}
        className="w-full flex items-center gap-2 rounded-[14px] bg-highlight px-4 py-[11px] text-start active:opacity-80"
      >
        <span className="text-goldInk">
          <Icon name="cart" size={18} />
        </span>
        <span className="flex-1 min-w-0 truncate text-xs leading-[2.125] font-semibold text-ink">
          {S.foodHomeCart(arabicNumber(strip.count), strip.restaurant)}
        </span>
        <span className="shrink-0 text-sm leading-[2.125] font-bold text-brand">{S.foodHomeOpenCart}</span>
      </button>
    </div>
  );
}

/**
 * «When does it arrive?», answered without opening the order (Android ActiveOrderCard): the time, or while
 * there is none the status, then who has the food, over the tracking screen's own step bar.
 */
function ActiveOrderCard({ active, onClick }) {
  const { order, tracking } = active;
  const arrival = useArrival(order, tracking);
  const ready = useReadyEstimate(order);
  const time = arrival ? S.foodTrackArrival(arabicClock(arrival.at)) : ready;
  const status = statusLabel(order.status, order.order_type);
  const now = statusTitle(order, tracking);
  const progress = orderProgress(order);
  return (
    <div className="px-4 mt-2.5">
      <button
        type="button"
        onClick={onClick}
        className="block w-full rounded-xl border border-line bg-surface p-4 text-start active:bg-surface2"
      >
        <span className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface2 text-brand">
            <Icon name={hasDriver(order) ? "delivery" : "restaurant"} size={24} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold">{time ?? now}</span>
            <span className="block truncate text-sm text-muted">
              {time == null
                ? order.restaurant_name
                : hasDriver(order)
                  ? now
                  : S.foodHomeActiveOrder(order.restaurant_name, status)}
            </span>
          </span>
          <span className="shrink-0 text-sm font-bold text-brand">{S.foodHomeTrack}</span>
        </span>
        {progress && (
          <span className="mt-3.5 block">
            <OrderStepBar progress={progress} status={status} />
          </span>
        )}
      </button>
    </div>
  );
}
