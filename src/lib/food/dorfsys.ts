import { ApiError } from "../../api/client";
import type {
  FoodOpeningHours,
  FoodArrival,
  FoodCategory,
  FoodItem,
  FoodMenu,
  FoodMyOrders,
  FoodOptionGroup,
  FoodOrder,
  FoodOrderRequest,
  FoodOrderSummary,
  FoodPlace,
  FoodPosition,
  FoodRating,
  FoodRestaurant,
  FoodTracking,
  FoodVariant,
} from "../../api/types";
import { appConfigValue } from "../appConfig";
import { fieldErrors } from "../errors";
import { S } from "../strings";
import { canonicalBody } from "./idempotency";
import { toRating, toRestaurantRating, type RatingRequest } from "./rating";
import { toOrderType, toOrderTypes } from "./orderType";
import { restaurantCanOrder } from "./model";
import { toPaymentMethod, toPaymentMethods } from "./payment";
import { dorfsysToken, invalidateDorfsysToken } from "./token";

/*
 * DorfSys, the food ordering server (Android data/food/FoodRepository.kt). It is another company's
 * server, so it gets its own fetch wrapper, never api/client.ts:
 * - no X-Installation-Id / X-App-* headers and no Cache-Control request header: DorfSys's CORS
 *   preflight allows neither, so every call would fail. Freshness goes through fetch's `cache` option;
 * - never the Aghour token. Reads need no token; ordering sends the DorfSys one (./token.ts);
 * - the base URL is `dorfsys_api_url` from app_config, read on each call, so the server can move
 *   without a release.
 *
 * Caching, as Android's OkHttp cache: DorfSys answers `Cache-Control: public, max-age=60` and an ETag.
 * Answers are kept in memory for 60 s, and the browser's HTTP cache revalidates after that (a
 * body-less 304 when nothing changed). Pull to refresh (`fresh`) skips both. Dev builds always ask
 * DorfSys (#98). With no network at all, the last copy saved in Cache Storage (up to 7 days old) is
 * shown, marked `offline`; a server error is shown as is, never hidden behind a stale copy.
 */

/** A DorfSys failure. `message` is DorfSys's Arabic text, or ours for a network or config problem. */
export class DorfsysError extends ApiError {
  /** `Retry-After` in seconds (rate_limited), or null. */
  retryAfter: number | null;

  constructor(
    message: string,
    {
      status = 0,
      code = null,
      details = null,
      retryAfter = null,
    }: {
      status?: number;
      code?: string | null;
      details?: ApiError["details"];
      retryAfter?: number | null;
    } = {},
  ) {
    super(message, { status, code, details });
    this.name = "DorfsysError";
    this.retryAfter = retryAfter;
  }
}

/** An answer, and whether it is the saved copy shown because the network failed. */
export interface Loaded<T> {
  data: T;
  offline: boolean;
}

export const DORFSYS_TIMEOUT_MS = 20_000;
const MEMORY_MS = 60_000;
/** Cache Storage name for the offline copies (public reads only). */
export const OFFLINE_CACHE = "dorfsys-read";
const OFFLINE_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const SAVED_AT = "x-saved-at";

/** `dorfsys_api_url` with one trailing slash, or null when it is unset or not an http(s) URL. */
export function dorfsysBaseUrl(): string | null {
  const raw = appConfigValue("dorfsys_api_url");
  const trimmed = typeof raw === "string" ? raw.trim().replace(/\/+$/, "") : "";
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed + "/");
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The full URL of a DorfSys path ("aghour/restaurants"). Throws when DorfSys is not configured. */
export function dorfsysUrl(path: string): string {
  const base = dorfsysBaseUrl();
  if (!base) throw new DorfsysError(S.foodNotConfigured);
  return new URL(path, base).toString();
}

/** Integer seconds from a `Retry-After` header, or null (DorfSys sends seconds, never a date). */
export function retryAfterSeconds(res: Response): number | null {
  const value = res.headers.get("Retry-After")?.trim();
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

/** DorfSys's error envelope `{ error: { code, message, details } }` as a DorfsysError. */
export async function errorFrom(res: Response): Promise<DorfsysError> {
  let body: { error?: { message?: string; code?: string; details?: ApiError["details"] } } | null = null;
  try {
    body = await res.json();
  } catch {
    // not JSON (a proxy's error page): the generic message
  }
  const error = body?.error;
  return new DorfsysError(error?.message || S.genericError, {
    status: res.status,
    code: error?.code ?? null,
    details: error?.details ?? null,
    retryAfter: retryAfterSeconds(res),
  });
}

/** Headers for every DorfSys call: CORS-safelisted only, so a GET needs no preflight. */
export const dorfsysHeaders = (): Record<string, string> => ({ Accept: "application/json", "Accept-Language": "ar" });

// ---- Public reads ----

const memory = new Map<string, { data: unknown; at: number }>();

/** Test helper: forget the in-memory answers. */
export function __clearDorfsysMemory() {
  memory.clear();
}

/** Where a restaurant's transfers go is never saved: money must not follow an old copy (pwa#65). */
const withoutTransfers = (key: string, value: unknown) => (key === "transfer_to" ? undefined : value);

async function saveOffline(url: string, data: unknown) {
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.put(
      url,
      new Response(JSON.stringify(data, withoutTransfers), {
        headers: { "Content-Type": "application/json", [SAVED_AT]: String(Date.now()) },
      }),
    );
  } catch {
    // Storage full or blocked (private mode): there is just no offline copy.
  }
}

async function readOffline(url: string): Promise<unknown> {
  if (typeof caches === "undefined") return memory.get(url)?.data;
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    const res = await cache.match(url);
    if (!res) return memory.get(url)?.data;
    const savedAt = Number(res.headers.get(SAVED_AT));
    if (!savedAt || Date.now() - savedAt > OFFLINE_MAX_AGE_MS) {
      await cache.delete(url);
      return memory.get(url)?.data;
    }
    return await res.json();
  } catch {
    return memory.get(url)?.data;
  }
}

/** GET a public DorfSys route. `fresh`: pull to refresh, past every cache. */
async function read<T>(path: string, fresh: boolean): Promise<Loaded<T>> {
  const url = dorfsysUrl(path);
  const dev = import.meta.env.DEV;
  const kept = memory.get(url);
  if (!fresh && !dev && kept && Date.now() - kept.at < MEMORY_MS) return { data: kept.data as T, offline: false };

  let res: Response;
  try {
    res = await fetch(url, {
      headers: dorfsysHeaders(),
      cache: fresh || dev ? "no-cache" : "default",
      signal: AbortSignal.timeout(DORFSYS_TIMEOUT_MS),
    });
  } catch {
    // No answer at all (offline, DNS, timeout): the last saved copy, however old (up to 7 days).
    const saved = await readOffline(url);
    if (saved !== undefined) return { data: saved as T, offline: true };
    throw new DorfsysError(S.networkError);
  }
  if (!res.ok) throw await errorFrom(res);
  let data: T;
  try {
    data = await res.json();
  } catch {
    throw new DorfsysError(S.genericError, { status: res.status });
  }
  memory.set(url, { data, at: Date.now() });
  saveOffline(url, data);
  return { data, offline: false };
}

const map = <T, R>(loaded: Loaded<T>, fn: (data: T) => R): Loaded<R> => ({ ...loaded, data: fn(loaded.data) });
const list = <T>(value: unknown): T[] => (Array.isArray(value) ? value : []);
const int = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const text = (value: unknown) => (typeof value === "string" ? value : null);

// The defaults Android's DTOs give missing fields, so screens can trust the shapes.
type Raw = Record<string, unknown>;

export const toRestaurant = (r: Raw): FoodRestaurant => ({
  slug: String(r.slug ?? ""),
  rating: toRestaurantRating(r.rating),
  name: String(r.name ?? ""),
  name_ar: text(r.name_ar),
  logo_url: text(r.logo_url),
  address: text(r.address),
  open_now: r.open_now === true,
  accepting_orders: r.accepting_orders === true,
  delivery_fee_cents: int(r.delivery_fee_cents),
  service_fee_cents: int(r.service_fee_cents),
  opening_hours:
    r.opening_hours && typeof r.opening_hours === "object" && !Array.isArray(r.opening_hours)
      ? (r.opening_hours as FoodOpeningHours)
      : null,
  order_types: toOrderTypes(r.order_types),
  payment_methods: toPaymentMethods(r.payment_methods),
  contact_phone: text(r.contact_phone),
});

const toVariant = (v: Raw): FoodVariant => ({
  id: int(v.id),
  name: String(v.name ?? ""),
  name_ar: text(v.name_ar) ?? "",
  price_cents: int(v.price_cents),
});

const toGroup = (g: Raw): FoodOptionGroup => ({
  id: int(g.id),
  name: String(g.name ?? ""),
  required: g.required === true,
  max_choices: int(g.max_choices, 1),
  options: list<Raw>(g.options).map((o) => ({
    id: int(o.id),
    name: String(o.name ?? ""),
    price_delta_cents: int(o.price_delta_cents),
  })),
});

const toItem = (i: Raw): FoodItem => ({
  id: int(i.id),
  name: String(i.name ?? ""),
  description: text(i.description) ?? "",
  price_cents: int(i.price_cents),
  photo_url: text(i.photo_url),
  variants: list<Raw>(i.variants).map(toVariant),
  option_groups: list<Raw>(i.option_groups).map(toGroup),
});

export const toMenu = (m: Raw): FoodMenu => ({
  restaurant_slug: String(m.restaurant_slug ?? ""),
  rating: toRestaurantRating(m.rating),
  categories: list<Raw>(m.categories).map((c): FoodCategory => ({
    id: int(c.id),
    name: String(c.name ?? ""),
    items: list<Raw>(c.items).map(toItem),
  })),
});

/** Restaurants listed in Aghour, the ones taking orders now first (otherwise DorfSys's order). */
export const restaurants = (fresh = false): Promise<Loaded<FoodRestaurant[]>> =>
  read<Raw>("aghour/restaurants", fresh).then((l) =>
    map(l, (d) =>
      list<Raw>(d?.restaurants)
        .map(toRestaurant)
        .sort((a, b) => Number(restaurantCanOrder(b)) - Number(restaurantCanOrder(a))),
    ),
  );

/**
 * One restaurant, picked out of `restaurants`: DorfSys has no route for one (the old
 * `public/restaurants/{slug}` is gone). A slug no longer listed is `not_found`.
 */
export async function restaurant(slug: string, fresh = false): Promise<Loaded<FoodRestaurant>> {
  const all = await restaurants(fresh);
  const found = all.data.find((r) => r.slug === slug);
  if (!found) throw new DorfsysError(S.foodRestaurantGone, { status: 404, code: CODE_NOT_FOUND });
  return { data: found, offline: all.offline };
}

/** The menu as DorfSys lists it: unavailable items, sizes and extras are already left out. */
export const menu = (slug: string, fresh = false): Promise<Loaded<FoodMenu>> =>
  read<Raw>(`aghour/restaurants/${encodeURIComponent(slug)}/menu`, fresh).then((l) => map(l, toMenu));

// ---- Ordering ----

/** What placing an order came to (Android PlaceOrderResult). */
export type PlaceOrderResult =
  | { kind: "placed"; trackingToken: string }
  /**
   * Never reached DorfSys: no DorfSys server configured, or no DorfSys token (the backend refused it,
   * `feature_unavailable` / `ordering_unavailable`, or no network). This attempt made no order, but
   * says nothing about an earlier one, so the key stays.
   */
  | {
      kind: "notSent";
      message: string;
      code: string | null;
      /** The token request's 422 (a guest's name or phone, backend#372): { field: message }. */
      fieldErrors?: Record<string, string>;
    }
  /**
   * DorfSys refused it (a 4xx in its error shape): no order exists under this key. `itemIds`: the
   * refused menu items (`item_unavailable`, `invalid_options`); `fields`: the refused fields.
   */
  | {
      kind: "rejected";
      message: string;
      code: string | null;
      itemIds: number[];
      fields: string[];
      retryAfterSeconds: number | null;
    }
  /** No clear answer (network, timeout, 5xx, an answer we can't read): an order may exist. */
  | { kind: "ambiguous"; message: string };

const UNAUTHORIZED = "unauthorized";

/**
 * POST aghour/restaurants/{slug}/orders with the DorfSys token and `idempotencyKey`. Never throws.
 * A 401 `unauthorized` (a stale or rotated token) gets a fresh token and one more try under the same key.
 */
export async function placeOrder(
  slug: string,
  body: FoodOrderRequest,
  idempotencyKey: string,
): Promise<PlaceOrderResult> {
  let url: string;
  try {
    url = dorfsysUrl(`aghour/restaurants/${encodeURIComponent(slug)}/orders`);
  } catch {
    return { kind: "notSent", message: S.foodNotConfigured, code: null };
  }
  const payload = JSON.stringify(canonicalBody(body));
  for (let attempt = 0; ; attempt++) {
    let token: string;
    try {
      token = await dorfsysToken();
    } catch (e) {
      // Nothing went to DorfSys this time; an earlier attempt may still have.
      const err = e instanceof ApiError ? e : null;
      return {
        kind: "notSent",
        message: err?.message || S.genericError,
        code: err?.code ?? null,
        fieldErrors: fieldErrors(err),
      };
    }
    const result = await postOrder(url, payload, token, idempotencyKey);
    if (result.kind === "rejected" && result.code === UNAUTHORIZED && attempt === 0) {
      invalidateDorfsysToken();
      continue;
    }
    return result;
  }
}

async function postOrder(url: string, payload: string, token: string, key: string): Promise<PlaceOrderResult> {
  let res: Response;
  let answer: string;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        ...dorfsysHeaders(),
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": key,
      },
      body: payload,
      cache: "no-store",
      signal: AbortSignal.timeout(DORFSYS_TIMEOUT_MS),
    });
    answer = await res.text();
  } catch {
    return { kind: "ambiguous", message: S.foodOrderNetworkError };
  }
  let json: Raw | null = null;
  try {
    json = answer ? JSON.parse(answer) : null;
  } catch {
    // read below as "no body"
  }
  if (res.ok) {
    const trackingToken = json?.tracking_token;
    // A 2xx we can't read: the order was most likely made.
    return typeof trackingToken === "string" && trackingToken
      ? { kind: "placed", trackingToken }
      : { kind: "ambiguous", message: S.foodOrderUnreadable };
  }
  const error = json?.error as Raw | undefined;
  // A 5xx, or a 4xx not in DorfSys's shape (a proxy's page), may hide an order.
  if (res.status >= 500 || !error || typeof error !== "object")
    return { kind: "ambiguous", message: S.foodOrderServerError };
  const details = (error.details ?? {}) as Raw;
  return {
    kind: "rejected",
    message: text(error.message) || S.genericError,
    code: text(error.code),
    itemIds: list<unknown>(details.items).filter((v): v is number => Number.isInteger(v)),
    fields: list<unknown>(details.fields).filter((v): v is string => typeof v === "string"),
    // DorfSys sends seconds (a minute for too many pending orders, until tomorrow for the daily cap).
    retryAfterSeconds: retryAfterSeconds(res),
  };
}

// ---- The user's orders ----
// Personal and live: DorfSys answers `private, no-store`, so these skip every cache (and the offline copy).

/** DorfSys error codes the order screens branch on. */
export const CODE_NOT_FOUND = "not_found";
export const CODE_NOT_CANCELLABLE = "not_cancellable";
export const CODE_RATING_CLOSED = "rating_closed";
export const CODE_ORDER_NOT_DELIVERED = "order_not_delivered";

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

export const toSummary = (o: Raw): FoodOrderSummary => ({
  tracking_token: String(o.tracking_token ?? ""),
  can_rate: o.can_rate === true,
  rating: toRating(o.rating),
  restaurant_slug: String(o.restaurant_slug ?? ""),
  restaurant_name: String(o.restaurant_name ?? ""),
  status: String(o.status ?? ""),
  cancel_reason: text(o.cancel_reason),
  total_cents: int(o.total_cents),
  created_at: text(o.created_at),
  order_type: toOrderType(o.order_type),
});

const toPlace = (p: unknown): FoodPlace | null => {
  if (!p || typeof p !== "object") return null;
  const lat = num((p as Raw).lat);
  const lng = num((p as Raw).lng);
  return lat == null || lng == null ? null : { lat, lng };
};

/** All three times or nothing: half an estimate can't be shown. */
const toArrival = (a: unknown): FoodArrival | null => {
  if (!a || typeof a !== "object") return null;
  const { at, from, to } = a as Raw;
  const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));
  return isTime(at) && isTime(from) && isTime(to) ? { at, from, to } : null;
};

/** `[[lat, lng], …]`. One unreadable point makes it no route: a line with a gap would cut over houses. */
const toRoute = (r: unknown): FoodPlace[] => {
  const points = list<unknown>(r).map((p) =>
    Array.isArray(p) && p.length === 2 ? toPlace({ lat: p[0], lng: p[1] }) : null,
  );
  return points.length > 1 && points.every((p) => p != null) ? (points as FoodPlace[]) : [];
};

export const toOrder = (o: Raw): FoodOrder => {
  const steps: Record<string, string | null> = {};
  if (o.steps && typeof o.steps === "object") {
    for (const [status, at] of Object.entries(o.steps as Raw)) steps[status] = text(at);
  }
  return {
    can_rate: o.can_rate === true,
    rating: toRating(o.rating),
    status: String(o.status ?? ""),
    cancel_reason: text(o.cancel_reason),
    restaurant_slug: String(o.restaurant_slug ?? ""),
    created_at: text(o.created_at),
    steps,
    items: list<Raw>(o.items).map((i) => {
      const variant = i.variant && typeof i.variant === "object" ? (i.variant as Raw) : null;
      return {
        menu_item_id: num(i.menu_item_id),
        name: String(i.name ?? ""),
        quantity: int(i.quantity, 1),
        unit_price_cents: int(i.unit_price_cents),
        variant: variant
          ? { id: num(variant.id), name: String(variant.name ?? ""), name_ar: text(variant.name_ar) ?? "" }
          : null,
        options: list<Raw>(i.options).map((op) => ({
          menu_option_id: num(op.menu_option_id),
          group_name: String(op.group_name ?? ""),
          name: String(op.name ?? ""),
          price_delta_cents: int(op.price_delta_cents),
        })),
      };
    }),
    subtotal_cents: int(o.subtotal_cents),
    delivery_fee_cents: int(o.delivery_fee_cents),
    service_fee_cents: int(o.service_fee_cents),
    total_cents: int(o.total_cents),
    restaurant_name: String(o.restaurant_name ?? ""),
    restaurant_phone: text(o.restaurant_phone),
    delivery_address: text(o.delivery_address),
    delivery_lat: num(o.delivery_lat),
    delivery_lng: num(o.delivery_lng),
    order_type: toOrderType(o.order_type),
    estimated_ready_at: text(o.estimated_ready_at),
    payment_method: toPaymentMethod(o.payment_method),
    transfer_to: text(o.transfer_to),
    transfer_cents: int(o.transfer_cents),
    payment_received_at: text(o.payment_received_at),
    cash_due_cents: int(o.cash_due_cents),
    restaurant: toPlace(o.restaurant),
    estimated_arrival: toArrival(o.estimated_arrival),
  };
};

const toPosition = (p: unknown): FoodPosition | null => {
  if (!p || typeof p !== "object") return null;
  const lat = num((p as Raw).lat);
  const lng = num((p as Raw).lng);
  return lat == null || lng == null ? null : { lat, lng, recorded_at: text((p as Raw).recorded_at) };
};

export const toTracking = (t: Raw): FoodTracking => ({
  status: String(t.status ?? ""),
  driver: t.driver && typeof t.driver === "object" ? { first_name: text((t.driver as Raw).first_name) } : null,
  position: toPosition(t.position),
  distance_m: num(t.distance_m),
  route: toRoute(t.route),
  route_distance_m: num(t.route_distance_m),
  estimated_arrival: toArrival(t.estimated_arrival),
});

/** One uncached DorfSys call. Throws a DorfsysError; a network failure or timeout is status 0. */
async function call(url: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<Raw> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers: {
        ...dorfsysHeaders(),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : null),
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : null),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(DORFSYS_TIMEOUT_MS),
    });
  } catch {
    throw new DorfsysError(S.networkError);
  }
  if (!res.ok) throw await errorFrom(res);
  try {
    return (await res.json()) ?? {};
  } catch {
    throw new DorfsysError(S.genericError, { status: res.status });
  }
}

/**
 * A call that needs the DorfSys token. A 401 `unauthorized` (a stale or rotated token) gets a fresh
 * token and one more try, as placeOrder does. The backend's refusal of a token throws its ApiError.
 */
async function authed(path: string, method = "GET", body?: unknown): Promise<Raw> {
  const url = dorfsysUrl(path);
  for (let attempt = 0; ; attempt++) {
    const token = await dorfsysToken();
    try {
      return await call(url, { method, token, body });
    } catch (e) {
      if (attempt === 0 && e instanceof DorfsysError && e.code === UNAUTHORIZED) {
        invalidateDorfsysToken();
        continue;
      }
      throw e;
    }
  }
}

/** One page of the user's orders, newest first. `before`: the previous page's `next_before`. */
export async function myOrders(before?: string | null): Promise<FoodMyOrders> {
  const query = before ? `?${new URLSearchParams({ before })}` : "";
  const data = await authed(`aghour/me/orders${query}`);
  const toRate = num(data.to_rate_count);
  return {
    orders: list<Raw>(data.orders).map(toSummary),
    next_before: text(data.next_before) || null,
    ...(toRate != null && Number.isInteger(toRate) && toRate >= 0 && { to_rate_count: toRate }),
  };
}

/** One of the user's orders (another user's token is `not_found`). */
export const order = async (token: string): Promise<FoodOrder> =>
  toOrder(await authed(`aghour/orders/${encodeURIComponent(token)}`));

/**
 * Gives the signed-in account the orders placed on this device as a guest (at most 20 tokens, which are the
 * proof). Answers the ones it now owns: one it can't have is left out, not an error.
 */
export async function claimOrders(trackingTokens: string[]): Promise<string[]> {
  const data = await authed("aghour/me/orders/claim", "POST", { tracking_tokens: trackingTokens });
  return list<unknown>(data.claimed).filter((t): t is string => typeof t === "string");
}

/** The driver's first name and latest spot; `not_found` once the order is not out for delivery. */
export async function tracking(token: string): Promise<FoodTracking> {
  const data = await authed(`aghour/orders/${encodeURIComponent(token)}/tracking`);
  return toTracking((data.data ?? {}) as Raw);
}

/**
 * Cancels one of the user's orders while it is still `pending`; 409 `not_cancellable` once the
 * restaurant moved it on. Takes the DorfSys token, like the other order routes.
 */
export const cancelOrder = async (token: string): Promise<FoodOrder> =>
  toOrder(await authed(`aghour/orders/${encodeURIComponent(token)}/cancel`, "POST"));

/**
 * Rates one of the user's (or guest's) delivered orders, or changes the rating within its first 24
 * hours, so a retry is safe. Answers what was saved.
 */
export async function rateOrder(token: string, request: RatingRequest): Promise<FoodRating> {
  const saved = await authed(`aghour/orders/${encodeURIComponent(token)}/rating`, "PUT", request);
  // Saved, whatever it answered: what was sent stands in for an answer this version can't read.
  return toRating(saved) ?? { ...request, delivery: request.delivery ?? null };
}
