import { useNavigate } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { Badge, MessageBox, ScreenTitle, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";
import { ApiError } from "../../api/client";
import { isFinal, statusLabel, statusTone } from "../../lib/food/status";
import { egp, relativeTime } from "../../lib/format";
import { useOnVisible } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { orderPath } from "./Checkout.jsx";
import { errorText } from "./parts.jsx";
import { useMyOrders } from "./useMyOrders";
import { useReorder } from "./useReorder.jsx";

/**
 * "طلباتي" (Android FoodOrdersScreen): every food order of the account, or of the guest on this
 * device, newest first, each with its status; a tap opens its live screen. Back on the page (from an
 * order, or the app) the first page reloads quietly, since a status may have moved.
 */
export default function Orders() {
  const { user } = useSession();
  // One list per person: signing in elsewhere (another tab) must not mix a guest's orders into the account's.
  return <OrderList key={user?.id ?? "guest"} user={user} />;
}

function OrderList({ user }) {
  const nav = useNavigate();
  const list = useMyOrders();
  const reorder = useReorder();
  // Re-check after every page: on a tall screen the end of the list can still be visible.
  const sentinel = useOnVisible(() => list.canLoadMore && list.loadMore(), [list.orders.length, list.canLoadMore]);

  return (
    <div className="compose-text pb-6">
      <ScreenTitle title={S.foodMyOrders} />
      <PullToRefresh onRefresh={list.refresh}>
        {list.loading ? (
          <SkeletonRows count={4} />
        ) : list.error && list.orders.length === 0 ? (
          <MessageBox text={errorText(list.error)} onRetry={list.load} />
        ) : list.orders.length === 0 ? (
          <MessageBox text={S.foodOrdersEmpty} />
        ) : (
          <>
            <div className="px-4 pt-1 space-y-2.5">
              {list.orders.map((o) => (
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
                  onRate={() =>
                    nav(orderPath(o.tracking_token), { state: { restaurantName: o.restaurant_name, rate: true } })
                  }
                />
              ))}
            </div>
            {list.loadingMore && <SkeletonRows count={1} />}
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
            <div ref={sentinel} className="h-1" />
          </>
        )}
      </PullToRefresh>
      {reorder.dialogs}
    </div>
  );
}

/**
 * The row opens the order. A finished one also has «اطلب تاني» under it: a second button, so it sits
 * beside the row's button in the card, not inside it.
 */
function OrderRow({ order, onClick, onReorder, reordering, reorderDisabled, onRate }) {
  // `can_rate` stays true for a day after rating, to change it: only an unrated order asks.
  const rate = order.can_rate === true && !order.rating;
  return (
    <SurfaceCard className="overflow-hidden">
      <button
        type="button"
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
