import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import { Dialog, MessageBox, ScreenTitle, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";
import { asset } from "../../lib/asset";
import { variantName } from "../../lib/food/model";
import { PICKUP } from "../../lib/food/orderType";
import { isTransfer } from "../../lib/food/payment";
import {
  CANCELLED,
  DELIVERED,
  hasDriver,
  PENDING,
  isFinal,
  pendingSecondsLeft,
  reachedAt,
  statusLabel,
  timelineSteps,
} from "../../lib/food/status";
import { cashToPrepare, deliveryPin, orderProgress, showsTrackingMap } from "../../lib/food/tracking";
import { arabicDigits, arabicNumber, clockTime, egp, relativeTime } from "../../lib/format";
import { directionsUrl } from "../../lib/mapLinks";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import OrderStepBar from "./OrderStepBar";
import { arabicClock, statusLine, statusTitle, useArrival, useReadyEstimate } from "./orderWords";
import { OrderPaymentCard } from "./Payment.jsx";
import { AlertText, errorText } from "./parts.jsx";
import RatingCard from "./RatingCard";
import TrackingMap from "./TrackingMap";
import { useRestaurants } from "./useFood";
import { useOrderWatch } from "./useOrderWatch";
import { useReorder } from "./useReorder.jsx";

/**
 * One order's live status (Android FoodOrderScreen, aghour#426). While there is something to put on it, a map
 * with a sheet over it; otherwise (no pin, finished) a plain page. Both hold the same OrderDetails. It refreshes itself only while the page is visible, and a push for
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

  const title = order?.restaurant_name?.trim() || routeName || S.foodOrderTitle;
  const hasMap = order != null && showsTrackingMap(order, watch.driverPosition);
  const details = order && (
    <OrderDetails
      token={token}
      order={order}
      watch={watch}
      hasMap={hasMap}
      rate={location.state?.rate === true}
      // Asked once: a reload keeps history's state, and must not undo a later «مش دلوقتي».
      onRateAsked={() => nav(location.pathname, { replace: true, state: { restaurantName: routeName } })}
      onCancel={() => setConfirmCancel(true)}
      onReorder={() => (user ? reorder.start(token, order) : nav("/login", { state: { from: location.pathname } }))}
      reordering={reorder.busyToken != null}
    />
  );

  return (
    <>
      {hasMap ? (
        <TrackingLayout
          order={order}
          watch={watch}
          title={title}
          onBack={() => (history.length > 1 ? nav(-1) : nav("/"))}
        >
          {details}
        </TrackingLayout>
      ) : (
        <div className="compose-text pb-6">
          <ScreenTitle title={title} />
          {order ? (
            <div className="p-4">
              <OrderArt order={order} />
              <SurfaceCard className="p-5">{details}</SurfaceCard>
            </div>
          ) : watch.notFound ? (
            <MessageBox text={S.foodOrderNotFound} />
          ) : watch.error ? (
            <MessageBox text={errorText(watch.error)} onRetry={watch.retry} />
          ) : (
            <SkeletonRows count={3} />
          )}
        </div>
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
    </>
  );
}

/** The map's share of the screen, and how far the sheet covers its lower edge. */
const SHEET_OVERLAP = 24;
/** The row of buttons over the map's top edge. */
const TOP_BUTTONS = 60;

/** The map behind, the sheet over its lower half. The sheet scrolls by itself, so the map keeps its own drags. */
function TrackingLayout({ order, watch, title, onBack, children }) {
  const phone = order.restaurant_phone?.trim();
  return (
    <div className="compose-text relative h-dvh overflow-hidden bg-surface">
      <h1 className="sr-only">{title}</h1>
      <div className="absolute inset-x-0 top-0 h-[52%]">
        <TrackingMap
          driver={watch.driverPosition}
          stale={watch.stale}
          route={watch.tracking?.route ?? NO_ROUTE}
          // Until the order leaves it; for pickup, all along.
          restaurant={hasDriver(order) ? null : order.restaurant}
          house={order.order_type === PICKUP ? null : deliveryPin(order)}
          topInset={TOP_BUTTONS}
          bottomInset={SHEET_OVERLAP}
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 pt-safe">
        <div className="flex items-center justify-between px-3 py-2">
          <button
            type="button"
            onClick={onBack}
            aria-label={S.back}
            className="pointer-events-auto grid h-12 w-12 place-items-center rounded-full border border-line bg-surface active:bg-surface2"
          >
            <Icon name="back" />
          </button>
          {phone && (
            <a
              href={telUrl(phone)}
              className="pointer-events-auto flex min-h-12 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-semibold active:bg-surface2"
            >
              <Icon name="phoneOutline" size={18} className="text-brand" />
              {S.foodOrderCall}
            </a>
          )}
        </div>
      </div>
      <div
        className="absolute inset-x-0 bottom-0 z-10 overflow-y-auto overscroll-contain rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgb(0_0_0/0.16)]"
        style={{ top: `calc(52% - ${SHEET_OVERLAP}px)` }}
      >
        {children}
      </div>
    </div>
  );
}

const NO_ROUTE = [];
const telUrl = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** Above a page with no map: home when it arrived, the restaurant while it is collected there. */
function OrderArt({ order }) {
  if (order.status === CANCELLED) return null;
  const art = order.order_type === PICKUP ? "shop" : order.status === DELIVERED ? "house" : null;
  if (!art) return null;
  return <img src={asset(`map/${art}.svg`)} alt="" width={112} height={112} className="mx-auto mt-2 mb-5" />;
}

/** Everything about the order, most pressing first: on the sheet, and on the plain page. */
function OrderDetails({ token, order, watch, hasMap, rate, onRateAsked, onCancel, onReorder, reordering }) {
  const phone = order.restaurant_phone?.trim();
  const address = order.delivery_address?.trim();
  const pickup = order.order_type === PICKUP;
  const final = isFinal(order.status);
  const arrival = useArrival(order, watch.tracking);
  const progress = orderProgress(order);
  const cash = cashToPrepare(order);
  return (
    <div>
      <Headline order={order} watch={watch} arrival={arrival} />
      {progress && (
        <div className="mt-4">
          <OrderStepBar progress={progress} status={statusLabel(order.status, order.order_type)} />
        </div>
      )}
      <div className="mt-4 space-y-3 empty:hidden">
        <RatingCard
          key={token}
          token={token}
          order={order}
          asked={rate}
          onAsked={onRateAsked}
          onSaved={watch.rated}
          onMovedOn={() => watch.refresh(true)}
        />
        {watch.message && <AlertText>{watch.message}</AlertText>}
      </div>
      <div className="mt-4">
        {/* With the arrival time as the headline, what is happening now goes here. */}
        {arrival && (
          <DetailRow
            icon={hasDriver(order) ? "delivery" : "restaurant"}
            title={statusTitle(order, watch.tracking)}
            line={statusLine(order, watch)}
          />
        )}
        {cash != null && (
          <DetailRow
            icon="wallet"
            title={S.foodTrackCash(egp(cash))}
            line={pickup ? S.foodTrackCashShop : S.foodTrackCashDriver}
          />
        )}
        {pickup
          ? !final && <PickupRow slug={order.restaurant_slug} name={order.restaurant_name} />
          : address && <DetailRow icon="place" title={S.foodAddress} line={address} />}
        <ItemsRow order={order} />
      </div>
      {/* Cash is said above while it is due, so the card is for transfers and finished orders. */}
      {(isTransfer(order.payment_method) || final) && (
        <div className="mt-1">
          <OrderPaymentCard order={order} />
        </div>
      )}
      <div className="mt-4 space-y-2.5 empty:hidden">
        {pickup && !final && order.restaurant && (
          <a
            href={directionsUrl(order.restaurant.lat, order.restaurant.lng)}
            target="_blank"
            rel="noreferrer"
            className="flex h-[50px] w-full items-center justify-center rounded-xl bg-primary font-bold text-onPrimary active:opacity-80"
          >
            {S.foodTrackDirections}
          </a>
        )}
        {/* Finished (delivered or cancelled): the same again, through the cart. */}
        {final && (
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
        {/* The map has its own call button. */}
        {phone && !hasMap && (
          <a
            href={telUrl(phone)}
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
    </div>
  );
}

/** When it arrives, or while nobody can say, what is happening now; and one line about it. */
function Headline({ order, watch, arrival }) {
  const ready = useReadyEstimate(order);
  const title = arrival ? S.foodTrackArrival(arabicClock(arrival.at)) : statusTitle(order, watch.tracking);
  const line = arrival
    ? S.foodTrackWindow(arabicClock(arrival.from), arabicClock(arrival.to))
    : statusLine(order, watch);
  const age =
    hasDriver(order) && watch.stale && watch.driverPosition
      ? arabicDigits(relativeTime(watch.driverPosition.recorded_at))
      : "";
  return (
    <div>
      {/* Announced when it changes; the countdown under it is not part of that. */}
      <div role="status">
        <h2 className="text-2xl leading-[1.6] font-bold">{title}</h2>
        {line && <p className="text-sm text-muted">{line}</p>}
        {ready && <p className="text-sm font-semibold text-goldInk">{ready}</p>}
      </div>
      {order.status === PENDING && <PendingCountdown createdAt={order.created_at} onExpired={watch.refresh} />}
      {/* The driver's phone has gone quiet: say how old the grey scooter is. */}
      {age && (
        <p className="mt-2.5 flex items-center gap-2 rounded-xl bg-highlight p-3 text-xs font-semibold text-goldInk">
          <Icon name="clock" size={20} />
          {S.foodTrackStale(age)}
        </p>
      )}
    </div>
  );
}

/** One fact about the order: an icon, the fact, and a word about it. */
function DetailRow({ icon, title, line, end }) {
  return (
    <span className="flex w-full items-center gap-3 border-t border-line py-3 text-start">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface2 text-brand">
        <Icon name={icon} size={21} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">{title}</span>
        {line && (
          <span dir="auto" className="block text-sm whitespace-pre-line text-muted">
            {line}
          </span>
        )}
      </span>
      {end}
    </span>
  );
}

/** Where to collect the order. The order has no restaurant address, so it comes from the restaurants. */
function PickupRow({ slug, name }) {
  const address = useRestaurants()
    .data?.find((r) => r.slug === slug)
    ?.address?.trim();
  return <DetailRow icon="storefront" title={name} line={address} />;
}

/** The items, folded: opens to what was ordered, the totals, and when each status was reached. */
function ItemsRow({ order }) {
  const [open, setOpen] = useState(false);
  const count = order.items.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="block w-full">
        <DetailRow
          icon="shoppingBag"
          title={S.foodOrderSummary(arabicNumber(count), order.restaurant_name)}
          line={open ? S.foodTrackDetailsHide : S.foodTrackDetailsShow}
          end={<Icon name={open ? "expandLess" : "expandMore"} size={24} className="text-muted" />}
        />
      </button>
      {open && (
        <div className="pb-3">
          <OrderLines order={order} />
          <h3 className="mt-4 mb-2.5 text-sm font-bold">{S.foodOrderTimeline}</h3>
          <OrderTimeline order={order} />
        </div>
      )}
    </>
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
      <span aria-hidden="true">{S.foodPendingTimeLeft(arabicDigits(clock))}</span>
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
  const reached = (step) => reachedAt(order, step) != null || step === order.status;
  return (
    <ol>
      {rows.map((step, i) => {
        const time = reachedAt(order, step);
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

function OrderLines({ order }) {
  return (
    <div>
      <div className="space-y-2.5">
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
    </div>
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
