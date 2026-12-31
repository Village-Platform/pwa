import { useCallback, useEffect, useRef, useState } from "react";
import type { FoodOrderSummary } from "../../api/types";
import { orderHistory } from "../../lib/food/orderHistory";
import { session } from "../../lib/session";

export interface MyOrdersState {
  orders: FoodOrderSummary[];
  /** The cursor for the next page (`next_before`); null on the last page. */
  nextBefore: string | null;
  loading: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  error: unknown;
  loadMoreError: unknown;
}

/** Not after a failed page: that waits for the retry tap, or the scroll trigger would loop. */
export const canLoadMore = (s: MyOrdersState) =>
  s.nextBefore != null && !s.loading && !s.loadingMore && !s.refreshing && s.loadMoreError == null;

/**
 * The orders of the account, or of the guest on this device, newest first (Android FoodOrdersViewModel). Pages by cursor (`before` = the last
 * page's `next_before`), not by page number: an order placed meanwhile cannot shift the next page.
 */
export function useMyOrders() {
  const [state, setState] = useState<MyOrdersState>({
    orders: [],
    nextBefore: null,
    loading: true,
    loadingMore: false,
    refreshing: false,
    error: null,
    loadMoreError: null,
  });
  const latest = useRef(state);
  latest.current = state;
  const alive = useRef(true);
  const patch = useCallback((p: (s: MyOrdersState) => Partial<MyOrdersState>) => {
    if (alive.current) setState((s) => ({ ...s, ...p(s) }));
  }, []);

  /**
   * A guest's delivered orders say whether they can be rated only when asked one by one: done once the
   * list is on screen, so it never waits for that. An account's page already says.
   */
  const addRatings = useCallback(async () => {
    if (session.get().user) return;
    try {
      const page = await orderHistory(null, { ratings: true });
      patch(() => ({ orders: page.orders }));
    } catch {
      // Quiet: the list stays without the buttons.
    }
  }, [patch]);

  const firstPage = useCallback(async () => {
    try {
      const page = await orderHistory();
      patch(() => ({
        loading: false,
        refreshing: false,
        orders: page.orders,
        nextBefore: page.next_before,
        loadMoreError: null,
      }));
      void addRatings();
    } catch (error) {
      patch(() => ({ loading: false, refreshing: false, error }));
    }
  }, [patch, addRatings]);

  const load = useCallback(() => {
    patch(() => ({ loading: true, error: null }));
    return firstPage();
  }, [patch, firstPage]);

  /** Pull to refresh. */
  const refresh = useCallback(() => {
    patch(() => ({ refreshing: true, error: null }));
    return firstPage();
  }, [patch, firstPage]);

  /** Back on the page (an order's status may have moved): the first page again, without a spinner. */
  const refreshSilently = useCallback(async () => {
    const s = latest.current;
    if (s.loading || s.refreshing || s.loadingMore || s.orders.length === 0) return;
    try {
      const page = await orderHistory();
      patch((cur) => {
        // Keep the pages already loaded below the first one; only the newest page is replaced.
        const fresh = new Set(page.orders.map((o) => o.tracking_token));
        const older = cur.orders.slice(page.orders.length).filter((o) => !fresh.has(o.tracking_token));
        return {
          orders: [...page.orders, ...older],
          nextBefore: older.length === 0 ? page.next_before : cur.nextBefore,
        };
      });
      void addRatings();
    } catch {
      // Quiet: what is on screen stays.
    }
  }, [patch, addRatings]);

  const loadMore = useCallback(async () => {
    const s = latest.current;
    const cursor = s.nextBefore;
    if (!canLoadMore(s) || cursor == null) return;
    // Set at once (not only through React state) so a second trigger in the same tick does nothing.
    latest.current = { ...s, loadingMore: true, loadMoreError: null };
    patch(() => ({ loadingMore: true, loadMoreError: null }));
    try {
      const page = await orderHistory(cursor);
      patch((cur) => {
        const known = new Set(cur.orders.map((o) => o.tracking_token));
        return {
          loadingMore: false,
          orders: [...cur.orders, ...page.orders.filter((o) => !known.has(o.tracking_token))],
          nextBefore: page.next_before,
        };
      });
    } catch (loadMoreError) {
      patch(() => ({ loadingMore: false, loadMoreError }));
    }
  }, [patch]);

  /** The retry under a failed page. */
  const retryMore = useCallback(() => {
    latest.current = { ...latest.current, loadMoreError: null };
    return loadMore();
  }, [loadMore]);

  useEffect(() => {
    alive.current = true;
    firstPage();
    const onVisible = () => document.visibilityState === "visible" && refreshSilently();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [firstPage, refreshSilently]);

  return { ...state, canLoadMore: canLoadMore(state), load, refresh, loadMore, retryMore };
}
