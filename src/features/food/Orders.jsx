import { useNavigate } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { Badge, MessageBox, ScreenTitle, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";
import { ApiError } from "../../api/client";
import { statusLabel, statusTone } from "../../lib/food/status";
import { egp, relativeTime } from "../../lib/format";
import { useOnVisible } from "../../lib/hooks";
import { S } from "../../lib/strings";
import { orderPath } from "./Checkout.jsx";
import { errorText } from "./parts.jsx";
import { useMyOrders } from "./useMyOrders";

/**
 * "طلباتي" (Android FoodOrdersScreen): every food order of the account, newest first, each with its
 * status; a tap opens its live screen. Back on the page (from an order, or the app) the first page
 * reloads quietly, since a status may have moved.
 */
export default function Orders() {
  const nav = useNavigate();
  const list = useMyOrders();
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
    </div>
  );
}

function OrderRow({ order, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full text-start">
      <SurfaceCard className="flex items-center gap-2 p-3.5 active:bg-surface2">
        <div className="flex-1 min-w-0 space-y-1">
          <p className="font-bold text-[15px] truncate">{order.restaurant_name}</p>
          <p className="text-[13px] text-muted">{relativeTime(order.created_at)}</p>
          <p className="text-sm">{egp(order.total_cents)}</p>
        </div>
        <Badge tone={statusTone(order.status)}>{statusLabel(order.status)}</Badge>
        <Icon name="chevron" size={20} className="text-muted" />
      </SurfaceCard>
    </button>
  );
}
