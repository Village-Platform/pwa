import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import { Dialog, MessageBox, ScreenTitle, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";
import { variantName } from "../../lib/food/model";
import { PICKUP } from "../../lib/food/orderType";
import {
  CANCELLED,
  DELIVERED,
  hasDriver,
  PENDING,
  PREPARING,
  isFinal,
  orderHint,
  pendingSecondsLeft,
  statusIcon,
  statusLabel,
  timelineSteps,
} from "../../lib/food/status";
import { clockTime, egp } from "../../lib/format";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import DriverMapCard from "./DriverMapCard.jsx";
import { OrderPaymentCard } from "./Payment.jsx";
import { AlertText, ORDER_TYPE_ICON, errorText } from "./parts.jsx";
import RatingCard from "./RatingCard";
import { useRestaurants } from "./useFood";
import { useOrderWatch } from "./useOrderWatch";
import { useReorder } from "./useReorder.jsx";

/**
 * One order's live status (Android FoodOrderScreen, #84, #92, #93): what it is now, the driver while it
 * is on the way, the timeline of steps reached, the address, the items and totals, a call button, and
 * cancel while it is still `pending`. It refreshes itself only while the page is visible, and a push for
 * the order refreshes it at once. A guest (backend#372) follows their orders here; «اطلب
 * تاني» is for accounts, so it asks them to sign in.
 */
export default function Order() {
  const { token } = useParams();
  const location = useLocation();
  const routeName = location.state?.restaurantName;
  const nav = useNavigate();
  const { user } = useSession();
  const watch = useOrderWatch(token);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const reorder = useReorder();
  const order = watch.order;

  return (
    <div className="compose-text pb-6">
      <ScreenTitle title={order?.restaurant_name?.trim() || routeName || S.foodOrderTitle} />
      {order ? (
        <OrderBody
          token={token}
          rate={location.state?.rate === true}
          // Asked once: a reload keeps history's state, and must not undo a later «مش دلوقتي».
          onRateAsked={() => nav(location.pathname, { replace: true, state: { restaurantName: routeName } })}
          order={order}
          watch={watch}
          onCancel={() => {
            setConfirmCancel(true);
          }}
          onReorder={() => (user ? reorder.start(token, order) : nav("/login", { state: { from: location.pathname } }))}
          reordering={reorder.busyToken != null}
        />
      ) : watch.notFound ? (
        <MessageBox text={S.foodOrderNotFound} />
      ) : watch.error ? (
        <MessageBox text={errorText(watch.error)} onRetry={watch.retry} />
      ) : (
        <SkeletonRows count={3} />
      )}
      {confirmCancel && (
        <Dialog
          title={S.foodOrderCancelTitle}
          body={S.foodOrderCancelBody}
          confirm={S.foodOrderCancelYes}
          danger
          onConfirm={() => {
            setConfirmCancel(false);
            watch.cancel();
          }}
          onCancel={() => setConfirmCancel(false)}
          cancelLabel={S.foodOrderCancelNo}
        />
      )}
      {reorder.dialogs}
    </div>
  );
}

function OrderBody({ token, order, watch, rate, onRateAsked, onCancel, onReorder, reordering }) {
  const phone = order.restaurant_phone?.trim();
  const address = order.delivery_address?.trim();
  return (
    <div className="px-4 pt-2 space-y-3.5">
      {watch.message && <AlertText>{watch.message}</AlertText>}
      <StatusCard order={order} onExpired={watch.refresh} />
      <RatingCard
        key={token}
        token={token}
        order={order}
        asked={rate}
        onAsked={onRateAsked}
        onSaved={watch.rated}
        onMovedOn={() => watch.refresh(true)}
      />
      {hasDriver(order) && (
        <DriverMapCard
          tracking={watch.tracking}
          driverPosition={watch.driverPosition}
          stale={watch.stale}
          deliveryLat={order.delivery_lat}
          deliveryLng={order.delivery_lng}
        />
      )}
      <SurfaceCard className="p-4">
        <h2 className="font-bold text-[15px] mb-2.5">{S.foodOrderTimeline}</h2>
        <OrderTimeline order={order} />
      </SurfaceCard>
      {order.order_type === PICKUP && order.status !== CANCELLED && order.status !== DELIVERED && (
        <PickupCard slug={order.restaurant_slug} name={order.restaurant_name} />
      )}
      {address && order.order_type !== PICKUP && (
        <SurfaceCard className="p-4">
          <h2 className="font-bold text-[15px] mb-2">{S.foodAddress}</h2>
          <div className="flex items-start gap-2 text-sm">
            <Icon name="place" size={20} className="text-muted shrink-0" />
            <p dir="auto" className="whitespace-pre-line">
              {address}
            </p>
          </div>
        </SurfaceCard>
      )}
      <ItemsCard order={order} />
      <OrderPaymentCard order={order} />
      {/* Finished (delivered or cancelled): the same again, through the cart. */}
      {isFinal(order.status) && (
        <button
          type="button"
          onClick={onReorder}
          disabled={reordering}
          aria-busy={reordering || undefined}
          className="flex h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-primary font-bold text-onPrimary active:opacity-80 disabled:opacity-70"
        >
          {reordering && (
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-onPrimary border-t-transparent"
            />
          )}
          {S.foodReorder}
        </button>
      )}
      {phone && (
        <a
          href={`tel:${phone.replace(/[^\d+]/g, "")}`}
          className="flex h-[50px] w-full items-center justify-center rounded-2xl border border-line bg-surface font-bold"
        >
          {S.foodOrderCall}
        </a>
      )}
      {order.status === PENDING && (
        <button
          type="button"
          onClick={onCancel}
          disabled={watch.cancelling}
          aria-busy={watch.cancelling || undefined}
          className="flex h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-surface2 font-bold text-bad disabled:opacity-70"
        >
          {watch.cancelling && (
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-bad border-t-transparent"
            />
          )}
          {S.foodOrderCancel}
        </button>
      )}
    </div>
  );
}

/** When a pickup order being prepared should be ready, as the restaurant last said; null when unknown. */
function readyEstimate(order) {
  if (order.order_type !== PICKUP || order.status !== PREPARING) return null;
  const at = order.estimated_ready_at ? Date.parse(order.estimated_ready_at) : NaN;
  if (Number.isNaN(at)) return null;
  return at > Date.now() ? S.foodReadyAt(clockTime(order.estimated_ready_at)) : S.foodReadyAnyMinute;
}

/** Where to collect the order. The order has no restaurant address, so it comes from the restaurants. */
function PickupCard({ slug, name }) {
  const address = useRestaurants()
    .data?.find((r) => r.slug === slug)
    ?.address?.trim();
  return (
    <SurfaceCard className="p-4">
      <h2 className="font-bold text-[15px] mb-2">{S.foodPickupFrom}</h2>
      <div className="flex items-start gap-2 text-sm">
        <Icon name="storefront" size={20} className="text-muted shrink-0" />
        <div>
          <p>{name}</p>
          {address && (
            <p dir="auto" className="text-muted">
              {address}
            </p>
          )}
        </div>
      </div>
    </SurfaceCard>
  );
}

function StatusCard({ order, onExpired }) {
  const { icon, className } = statusIcon(order.status);
  const hint = orderHint(order);
  const readyText = readyEstimate(order);
  return (
    <SurfaceCard className="flex flex-col items-center gap-2.5 p-5 text-center">
      {/* The status is announced when it changes; the countdown under it is not part of that. */}
      <div className="flex flex-col items-center gap-2.5" role="status">
        <Icon name={icon} size={40} className={className} />
        <p className="text-lg font-bold">{statusLabel(order.status, order.order_type)}</p>
        {hint && <p className="text-sm text-muted">{hint}</p>}
        {readyText && <p className="text-sm font-semibold text-goldInk">{readyText}</p>}
      </div>
      {order.order_type && (
        <p className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Icon name={ORDER_TYPE_ICON[order.order_type]} size={18} className="text-brand" />
          {S.foodOrderType[order.order_type]}
        </p>
      )}
      {order.status === PENDING && <PendingCountdown createdAt={order.created_at} onExpired={onExpired} />}
    </SurfaceCard>
  );
}

/**
 * How long the restaurant still has to answer a pending order, counted down on this device's clock: an
 * estimate. DorfSys decides when the order expires, so at zero this only asks for the order again
 * (`onExpired`) and says it is checking; it never marks the order expired itself.
 */
function PendingCountdown({ createdAt, onExpired }) {
  const [left, setLeft] = useState(() => pendingSecondsLeft(createdAt));
  const expired = useRef(onExpired);
  expired.current = onExpired;
  useEffect(() => {
    const tick = () => {
      const next = pendingSecondsLeft(createdAt);
      setLeft(next);
      return next;
    };
    if (tick() == null) return;
    const timer = setInterval(() => {
      if (tick() === 0) {
        clearInterval(timer);
        expired.current?.();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [createdAt]);

  if (left == null) return null;
  if (left === 0) return <p className="text-[13px] text-muted">{S.foodPendingChecking}</p>;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <p className="text-sm font-semibold text-goldInk">
      {/* A screen reader hears minutes, not a clock that changes every second. */}
      <span aria-hidden="true">{S.foodPendingTimeLeft(clock)}</span>
      <span className="sr-only">{S.foodPendingTimeLeftSpoken(Math.ceil(left / 60))}</span>
    </p>
  );
}

/** A dot per step with a line to the next: filled once the order reached it, with the time. */
export function OrderTimeline({ order }) {
  const cancelled = order.status === CANCELLED;
  // A cancelled order keeps only the steps it reached, then ends in "cancelled".
  const steps = timelineSteps(order);
  const rows = cancelled ? [...steps.filter((s) => order.steps[s] != null), CANCELLED] : steps;
  const reached = (step) => order.steps[step] != null || step === order.status;
  return (
    <ol>
      {rows.map((step, i) => {
        const time = order.steps[step];
        const isReached = reached(step);
        const current = step === order.status;
        const last = i === rows.length - 1;
        const dotColor = step === CANCELLED ? "bg-muted" : "bg-primary";
        return (
          <li key={step} className="flex h-10 items-start" aria-current={current ? "step" : undefined}>
            <div className="flex h-full w-4 flex-col items-center">
              <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${isReached ? dotColor : "border-2 border-line"}`} />
              {!last && (
                <span className={`w-0.5 flex-1 ${isReached && reached(rows[i + 1]) ? "bg-primary" : "bg-line"}`} />
              )}
            </div>
            <span className={`ms-3 flex-1 text-sm ${isReached ? "" : "text-muted"} ${current ? "font-bold" : ""}`}>
              {statusLabel(step, order.order_type)}
            </span>
            {time && <span className="text-xs text-muted">{clockTime(time)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function ItemsCard({ order }) {
  return (
    <SurfaceCard className="p-4">
      <h2 className="font-bold text-[15px]">{S.foodOrderItems}</h2>
      <div className="mt-2.5 space-y-2.5">
        {order.items.map((line, i) => {
          const extras = [line.variant ? variantName(line.variant) : "", ...line.options.map((o) => o.name)]
            .map((s) => s.trim())
            .filter(Boolean);
          return (
            <div key={i} className="flex items-start gap-2 text-sm">
              <div className="flex-1 min-w-0">
                <p>
                  {line.quantity}× {line.name}
                </p>
                {extras.length > 0 && <p className="text-xs text-muted">{extras.join("، ")}</p>}
              </div>
              <span>{egp(line.unit_price_cents * line.quantity)}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-2.5 border-t border-line pt-2.5 space-y-1.5 text-sm">
        <Amount label={S.foodSubtotal} cents={order.subtotal_cents} />
        {order.delivery_fee_cents > 0 && <Amount label={S.foodDelivery} cents={order.delivery_fee_cents} />}
        {order.service_fee_cents > 0 && <Amount label={S.foodService} cents={order.service_fee_cents} />}
        <Amount label={S.foodTotal} cents={order.total_cents} bold />
      </div>
    </SurfaceCard>
  );
}

function Amount({ label, cents, bold = false }) {
  return (
    <div className={`flex ${bold ? "font-bold" : ""}`}>
      <span className={`flex-1 ${bold ? "" : "text-muted"}`}>{label}</span>
      <span>{egp(cents)}</span>
    </div>
  );
}
