import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { FoodOrder, FoodPosition, FoodRating, FoodTracking } from "../../api/types";
import { CODE_NOT_CANCELLABLE, CODE_NOT_FOUND, cancelOrder, tracking } from "../../lib/food/dorfsys";
import { openOrder } from "../../lib/food/orderHistory";
import { onFoodOrderUpdate } from "../../lib/food/orderUpdates";
import { hasDriver, isFinal } from "../../lib/food/status";
import { S } from "../../lib/strings";

/** How often the order is asked for while the screen is visible, and the driver while on the way. */
export const POLL_MS = 20_000;
export const TRACK_MS = 15_000;

export interface OrderWatchState {
  order: FoodOrder | null;
  loading: boolean;
  /** Why the order could not load (only while there is no order on screen). */
  error: unknown;
  notFound: boolean;
  cancelling: boolean;
  /** Why the last cancel did not go through, shown over the order. */
  message: string | null;
  /** The last tracking answer while the order is out for delivery; null before the first one. */
  tracking: FoodTracking | null;
  /** The driver's last known spot: kept, greyed, when a later answer has no position. */
  driverPosition: FoodPosition | null;
}

/** The driver's spot on screen is older than the last answer (no fix in the last 5 minutes). */
export const driverStale = (s: Pick<OrderWatchState, "tracking">) => s.tracking != null && s.tracking.position == null;

const visibleNow = () => typeof document === "undefined" || document.visibilityState === "visible";

/** Whether the page is on screen (the web's STARTED): false in a background tab or a hidden app. */
export function usePageVisible() {
  const [visible, setVisible] = useState(visibleNow);
  useEffect(() => {
    const on = () => setVisible(visibleNow());
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return visible;
}

const errorCode = (e: unknown) => (e instanceof ApiError ? e.code : null);

/**
 * One order's live status (Android FoodOrderViewModel). While the page is visible: a fetch at once, then
 * every 20 s until the order is final or not found; coming back to the page fetches again. Any answer that is
 * not final starts the polling again: DorfSys can undo a delivery marked by mistake (aghour#430). A push for
 * this order refreshes it at once, final or not. One request at a time: a poll skips while one is out,
 * a push waits its turn (the one in flight may have left before the change it reports). A failing poll
 * never replaces an order on screen with an error.
 *
 * While the order is out for delivery it also asks for the driver every 15 s (#93). A tracking 404 means
 * the order moved on: the order is fetched, and its new status ends the loop.
 */
export function useOrderWatch(token: string) {
  const [state, setState] = useState<OrderWatchState>({
    order: null,
    loading: true,
    error: null,
    notFound: false,
    cancelling: false,
    message: null,
    tracking: null,
    driverPosition: null,
  });
  const latest = useRef(state);
  latest.current = state;
  const inFlight = useRef<Promise<void> | null>(null);
  // Final or not found: polling stops. Set with the answer, before React renders it.
  const stopped = useRef(false);
  const schedule = useRef<() => void>(() => {});
  const update = useCallback(
    (patch: (s: OrderWatchState) => Partial<OrderWatchState>) => setState((s) => ({ ...s, ...patch(s) })),
    [],
  );

  const refresh = useCallback(
    async (wait = false) => {
      while (inFlight.current) {
        if (!wait) return;
        await inFlight.current;
      }
      const run = openOrder(token).then(
        (order) => {
          stopped.current = isFinal(order.status);
          update(() => ({ order, loading: false, error: null, notFound: false }));
        },
        (e) => {
          if (errorCode(e) === CODE_NOT_FOUND) stopped.current = true;
          update((s) =>
            errorCode(e) === CODE_NOT_FOUND
              ? { loading: false, notFound: true }
              : s.order
                ? { loading: false }
                : { loading: false, error: e },
          );
        },
      );
      inFlight.current = run;
      try {
        await run;
      } finally {
        if (inFlight.current === run) inFlight.current = null;
        schedule.current();
      }
    },
    [token, update],
  );

  // Polling while visible, and pushes.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    schedule.current = () => {
      clearTimeout(timer);
      if (alive && visibleNow() && !stopped.current) timer = setTimeout(tick, POLL_MS);
    };
    const tick = async () => {
      await refresh();
      // Also when it skipped: one was already out.
      schedule.current();
    };
    const onVisibility = () => (visibleNow() ? tick() : clearTimeout(timer));
    if (visibleNow()) tick();
    document.addEventListener("visibilitychange", onVisibility);
    const off = onFoodOrderUpdate(token, () => refresh(true));
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      off();
    };
  }, [token, refresh]);

  // The driver, while out for delivery and visible. Leaving that status forgets the driver.
  const out = state.order != null && hasDriver(state.order);
  const visible = usePageVisible();
  useEffect(() => {
    if (!out) {
      setState((s) => (s.tracking || s.driverPosition ? { ...s, tracking: null, driverPosition: null } : s));
      return;
    }
    if (!visible) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const t = await tracking(token);
        if (alive) update((s) => ({ tracking: t, driverPosition: t.position ?? s.driverPosition }));
      } catch (e) {
        // Other failures keep the last pin on screen.
        if (alive && errorCode(e) === CODE_NOT_FOUND) await refresh(true);
      }
      if (alive) timer = setTimeout(tick, TRACK_MS);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [out, visible, token, refresh, update]);

  const cancel = useCallback(async () => {
    if (latest.current.cancelling) return;
    update(() => ({ cancelling: true, message: null }));
    try {
      const order = await cancelOrder(token);
      update(() => ({ cancelling: false, order }));
    } catch (e) {
      const notCancellable = errorCode(e) === CODE_NOT_CANCELLABLE;
      const message = notCancellable
        ? S.foodOrderNotCancellable
        : (e instanceof ApiError && e.message) || S.genericError;
      update(() => ({ cancelling: false, message }));
      // The restaurant got there first: show where the order really is.
      if (notCancellable) refresh();
    }
  }, [token, refresh, update]);

  /** A rating DorfSys took: on screen at once, then as the order answers it. */
  const rated = useCallback(
    (rating: FoodRating) => {
      update((s) => (s.order ? { order: { ...s.order, rating } } : {}));
      // Waits its turn, so an answer asked for before the rating cannot be the last one.
      refresh(true);
    },
    [refresh, update],
  );

  const retry = useCallback(() => {
    update(() => ({ loading: true, error: null }));
    refresh();
  }, [refresh, update]);

  return { ...state, stale: driverStale(state), retry, cancel, refresh, rated };
}
