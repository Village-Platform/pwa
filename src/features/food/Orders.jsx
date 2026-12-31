import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { Badge, GhostButton, MessageBox, Modal, ScreenTitle, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";
import { ApiError } from "../../api/client";
import { checkoutStore, GUEST_ID } from "../../lib/food/checkoutStore";
import { awaitsRating } from "../../lib/food/rating";
import { DELIVERED, isFinal, statusLabel, statusTone } from "../../lib/food/status";
import { arabicNumber, egp, relativeTime } from "../../lib/format";
import { useOnVisible } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { orderPath } from "./Checkout.jsx";
import { errorText } from "./parts.jsx";
import RatingCard from "./RatingCard";
import { useMyOrders } from "./useMyOrders";
import { useReorder } from "./useReorder.jsx";

/**
 * "طلباتي" (Android FoodOrdersScreen): every food order of the account, or of the guest on this
 * device, newest first, each with its status; a tap opens its live screen. Back on the page (from an
 * order, or the app) the first page reloads quietly, since a status may have moved.
 *
 * While orders wait for a rating (dorfsys#423) a banner on top opens `?rate=1`: only those, each rated
 * in a sheet, older pages loaded until all of them are there.
 */
export default function Orders() {
  const { user } = useSession();
  // One list per person: signing in elsewhere (another tab) must not mix a guest's orders into the account's.
  return <OrderList key={user?.id ?? "guest"} user={user} />;
}

/** DorfSys's page size: a newly delivered order shows up among these. */
const FIRST_PAGE = 20;

function OrderList({ user }) {
  const nav = useNavigate();
  const { state: routeState } = useLocation();
  const [params, setParams] = useSearchParams();
  const list = useMyOrders();
  const reorder = useReorder();

  // A rating was sent from here: what earns the thanks once none are left.
  const [ratedHere, setRatedHere] = useState(false);
  // Not while there is nothing to rate (rating off, or refused): then the whole list shows. A guest's
  // count is unknown until DorfSys has been asked; an account's only while rating is off.
  const filtering = params.get("rate") === "1" && (list.toRate == null ? user == null : list.toRate > 0 || ratedHere);
  const rateable = list.orders.filter(awaitsRating);
  const shown = filtering ? rateable : list.orders;
  const more = filtering && list.canLoadMore && (list.toRate == null || rateable.length < list.toRate);
  // Unrated orders can be on any page.
  useEffect(() => {
    if (more) list.loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each page that arrives
  }, [more, list.orders.length]);
  // A guest's answers come after the list.
  const searching = filtering && (more || list.loadingMore || list.toRate == null);
  const done = filtering && !list.loading && !searching && rateable.length === 0 && list.loadMoreError == null;

  // Re-check after every page: on a tall screen the end of the list can still be visible.
  const sentinel = useOnVisible(
    () => !filtering && list.canLoadMore && list.loadMore(),
    [list.orders.length, list.canLoadMore, filtering],
  );

  const [dismissed, setDismissed] = useState(() => checkoutStore.rateBannerDismissed(user?.id ?? GUEST_ID));
  // Closed once, it stays away until another order is delivered.
  const banner =
    !filtering &&
    list.toRate > 0 &&
    (dismissed == null ||
      list.orders.slice(0, FIRST_PAGE).some((o) => awaitsRating(o) && !dismissed.includes(o.tracking_token)));

  /** The order in the rating sheet. */
  const [rating, setRating] = useState(null);
  const [thanks, setThanks] = useState(false);
  const root = useRef(null);
  /** Where focus goes once the button just used has left: the place of a row. */
  const focusAt = useRef(null);
  useEffect(() => setRating(null), [filtering]);
  useEffect(() => {
    if (focusAt.current == null || rating) return;
    const buttons = root.current.querySelectorAll("[data-rate]");
    const target =
      buttons[Math.min(focusAt.current, buttons.length - 1)] ??
      root.current.querySelector(done ? "[data-done]" : "[data-row]");
    // Still loading: the next render tries again.
    if (!target || (searching && !buttons.length)) return;
    focusAt.current = null;
    target.focus();
  });

  const closeAfter = (token) => {
    focusAt.current = Math.max(
      0,
      shown.filter(awaitsRating).findIndex((o) => o.tracking_token === token),
    );
    // A sheet opened since, while this one was still sending, stays.
    setRating((o) => (o?.tracking_token === token ? null : o));
  };

  const dismiss = () => {
    const tokens = list.orders.filter((o) => o.status === DELIVERED).map((o) => o.tracking_token);
    checkoutStore.dismissRateBanner(user?.id ?? GUEST_ID, tokens);
    setDismissed(tokens);
    focusAt.current = 0;
  };

  return (
    <div ref={root} className="compose-text pb-6">
      <ScreenTitle title={filtering ? S.foodRatePast : S.foodMyOrders} />
      {/* Always there, so a screen reader hears it fill. */}
      <p role="status" className={thanks && !done ? "px-4 py-1 text-center text-sm font-bold text-brand" : "sr-only"}>
        {thanks ? S.foodRateThanks : ""}
      </p>
      <PullToRefresh onRefresh={list.refresh}>
        {list.loading ? (
          <SkeletonRows count={4} />
        ) : list.error && list.orders.length === 0 ? (
          <MessageBox text={errorText(list.error)} onRetry={list.load} />
        ) : list.orders.length === 0 && !filtering ? (
          <MessageBox text={S.foodOrdersEmpty} />
        ) : (
          <>
            <div className="px-4 pt-1 space-y-2.5">
              {banner && (
                <RateBanner
                  count={list.toRate}
                  onOpen={() => {
                    focusAt.current = 0;
                    setParams({ rate: "1" }, { state: { fromList: true } });
                  }}
                  onDismiss={dismiss}
                />
              )}
              {shown.map((o) => (
                <OrderRow
                  key={o.tracking_token}
                  order={o}
                  onClick={() => nav(orderPath(o.tracking_token), { state: { restaurantName: o.restaurant_name } })}
                  // «اطلب تاني» is for accounts, as on the order's own screen.
                  onReorder={() =>
                    user ? reorder.start(o.tracking_token) : nav("/login", { state: { from: "/food/orders" } })
                  }
                  reordering={reorder.busyToken === o.tracking_token}
                  reorderDisabled={reorder.busyToken != null}
                  onRate={() => {
                    setThanks(false);
                    setRating(o);
                  }}
                />
              ))}
            </div>
            {done && (
              <div className="flex flex-col items-center px-6 py-10 text-center">
                <p data-done tabIndex={-1} className="text-base font-bold outline-none">
                  {S.foodRatePastDone}
                </p>
                <GhostButton
                  type="button"
                  className="mt-4 w-[180px]"
                  onClick={() => (routeState?.fromList ? nav(-1) : setParams({}, { replace: true }))}
                >
                  {S.foodAllOrders}
                </GhostButton>
              </div>
            )}
            {(list.loadingMore || (searching && list.loadMoreError == null)) && <SkeletonRows count={1} />}
            {list.loadMoreError != null && (
              <div className="flex flex-col items-center py-3 text-[13px]" role="alert">
                <p className="text-muted">
                  {list.loadMoreError instanceof ApiError ? list.loadMoreError.message : S.genericError}
                </p>
                <button type="button" onClick={list.retryMore} className="mt-1 h-10 px-3 font-bold text-brand">
                  {S.retry}
                </button>
              </div>
            )}
            {!filtering && <div ref={sentinel} className="h-1" />}
          </>
        )}
      </PullToRefresh>
      {rating && (
        <Modal sheet title={rating.restaurant_name} onClose={() => setRating(null)}>
          <div className="mt-3">
            <RatingCard
              key={rating.tracking_token}
              token={rating.tracking_token}
              order={rating}
              asked
              onSaved={(saved) => {
                list.markRated(rating.tracking_token, saved);
                setThanks(true);
                setRatedHere(true);
                closeAfter(rating.tracking_token);
              }}
              onMovedOn={() => {
                list.markClosed(rating.tracking_token);
                closeAfter(rating.tracking_token);
              }}
              onLater={() => setRating(null)}
            />
          </div>
        </Modal>
      )}
      {reorder.dialogs}
    </div>
  );
}

/** «قيّم طلباتك اللي فاتت» and how many; the ✕ puts it away. */
function RateBanner({ count, onOpen, onDismiss }) {
  return (
    <SurfaceCard className="flex items-center overflow-hidden !border-brand">
      <button type="button" onClick={onOpen} className="flex min-h-14 flex-1 items-center gap-3 px-3.5 text-start">
        <Icon name="star" size={22} className="text-brand" />
        <span className="font-bold">{S.foodRatePast}</span>
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold text-onPrimary">
          {arabicNumber(count)}
        </span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={S.foodRatePastHide}
        className="grid h-14 w-12 place-items-center"
      >
        <Icon name="close" size={20} className="text-muted" />
      </button>
    </SurfaceCard>
  );
}

/**
 * The row opens the order. A finished one also has «اطلب تاني» under it: a second button, so it sits
 * beside the row's button in the card, not inside it.
 */
function OrderRow({ order, onClick, onReorder, reordering, reorderDisabled, onRate }) {
  const rate = awaitsRating(order);
  return (
    <SurfaceCard className="overflow-hidden">
      <button
        type="button"
        data-row
        onClick={onClick}
        className="w-full flex items-center gap-2 p-3.5 text-start active:bg-surface2"
      >
        <div className="flex-1 min-w-0 space-y-1">
          <p className="font-bold text-[15px] truncate">{order.restaurant_name}</p>
          <p className="text-[13px] text-muted">{relativeTime(order.created_at)}</p>
          <p className="text-sm">
            {egp(order.total_cents)}
            {order.order_type && <span className="text-muted"> · {S.foodOrderType[order.order_type]}</span>}
          </p>
        </div>
        <Badge tone={statusTone(order.status)}>{statusLabel(order.status, order.order_type)}</Badge>
        <Icon name="chevron" size={20} className="text-muted" />
      </button>
      {isFinal(order.status) && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-2">
          {rate && (
            <button
              type="button"
              data-rate
              onClick={onRate}
              className="me-auto my-1 h-9 rounded-full border border-brand px-3.5 text-sm font-bold text-brand"
            >
              {S.foodRate}
            </button>
          )}
          <button
            type="button"
            onClick={onReorder}
            disabled={reorderDisabled}
            aria-busy={reordering || undefined}
            className="flex h-11 items-center gap-2 px-3 text-sm font-bold text-brand disabled:opacity-60"
          >
            {reordering && (
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-brand border-t-transparent"
              />
            )}
            {S.foodReorder}
          </button>
        </div>
      )}
    </SurfaceCard>
  );
}
