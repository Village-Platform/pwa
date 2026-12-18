import { useCallback, useEffect, useRef, useState } from "react";
import type { FoodMenu, FoodRestaurant } from "../../api/types";
import { useAppConfig } from "../../lib/appConfig";
import * as dorfsys from "../../lib/food/dorfsys";
import type { Loaded } from "../../lib/food/dorfsys";

export interface FoodLoad<T> {
  data: T | null;
  /** The data is the saved copy shown because the network failed. */
  offline: boolean;
  /** First load or retry: show the skeleton. */
  loading: boolean;
  /** Pull to refresh: keep the data on screen. */
  refreshing: boolean;
  error: Error | null;
  /** Retry after an error (uses the caches). */
  reload: () => Promise<void>;
  /** Pull to refresh: past every cache. A failure keeps the data and sets `error`. */
  refresh: () => Promise<void>;
}

/**
 * Android FoodViewModel / MenuViewModel loading: reload() and refresh(), only the newest answer applies.
 * The DorfSys URL comes from the app config: nothing is asked while that is unknown (a deep link on a
 * first launch), and a new URL loads again.
 */
function useFoodLoad<T>(fetch: (fresh: boolean) => Promise<Loaded<T>>, deps: readonly unknown[]): FoodLoad<T> {
  const config = useAppConfig();
  const ready = config != null;
  const baseUrl = config?.dorfsys_api_url ?? null;
  const [state, setState] = useState({
    data: null as T | null,
    offline: false,
    loading: true,
    refreshing: false,
    error: null as Error | null,
  });
  const fetchRef = useRef(fetch);
  fetchRef.current = fetch;
  const seq = useRef(0);

  // `reset`: another thing to load (a new slug), so nothing of the old one stays on screen.
  const run = useCallback((fresh: boolean, reset = false): Promise<void> => {
    const id = ++seq.current;
    setState((s) => ({
      ...s,
      ...(reset ? { data: null, offline: false } : {}),
      loading: !fresh,
      refreshing: fresh,
      error: null,
    }));
    return fetchRef.current(fresh).then(
      (loaded) => {
        if (id === seq.current)
          setState({ data: loaded.data, offline: loaded.offline, loading: false, refreshing: false, error: null });
      },
      (error: Error) => {
        if (id === seq.current) setState((s) => ({ ...s, loading: false, refreshing: false, error }));
      },
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    run(false, true);
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- a counter, not a DOM ref
      seq.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, baseUrl, ...deps]);

  return { ...state, reload: () => run(false), refresh: () => run(true) };
}

/** The restaurants listed in Aghour, the ones taking orders first. */
export const useRestaurants = () => useFoodLoad((fresh) => dorfsys.restaurants(fresh), []);

export interface MenuData {
  restaurant: FoodRestaurant;
  menu: FoodMenu;
}

/** One restaurant (open now? fees) and its menu, side by side; either failing fails both. */
export const useMenu = (slug: string) =>
  useFoodLoad<MenuData>(
    (fresh) =>
      Promise.all([dorfsys.restaurant(slug, fresh), dorfsys.menu(slug, fresh)]).then(([r, m]) => ({
        data: { restaurant: r.data, menu: m.data },
        offline: r.offline || m.offline,
      })),
    [slug],
  );
