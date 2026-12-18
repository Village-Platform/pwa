import { ApiError } from "../../api/client";
import type { FoodCategory, FoodItem, FoodMenu, FoodOptionGroup, FoodRestaurant, FoodVariant } from "../../api/types";
import { appConfigValue } from "../appConfig";
import { S } from "../strings";
import { restaurantCanOrder } from "./model";

/*
 * DorfSys, the food ordering server (Android data/food/FoodRepository.kt). It is another company's
 * server, so it gets its own fetch wrapper, never api/client.ts:
 * - no X-Installation-Id / X-App-* headers and no Cache-Control request header: DorfSys's CORS
 *   preflight allows neither, so every call would fail. Freshness goes through fetch's `cache` option;
 * - never the Aghour token. Reads need no token (ordering, in feat/food-checkout, sends the DorfSys one);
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

async function saveOffline(url: string, data: unknown) {
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.put(
      url,
      new Response(JSON.stringify(data), {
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
  name: String(r.name ?? ""),
  name_ar: text(r.name_ar),
  logo_url: text(r.logo_url),
  address: text(r.address),
  open_now: r.open_now === true,
  accepting_orders: r.accepting_orders === true,
  delivery_fee_cents: int(r.delivery_fee_cents),
  service_fee_cents: int(r.service_fee_cents),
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

export const restaurant = (slug: string, fresh = false): Promise<Loaded<FoodRestaurant>> =>
  read<Raw>(`public/restaurants/${encodeURIComponent(slug)}`, fresh).then((l) => map(l, toRestaurant));

/** The menu as DorfSys lists it: unavailable items, sizes and extras are already left out. */
export const menu = (slug: string, fresh = false): Promise<Loaded<FoodMenu>> =>
  read<Raw>(`public/restaurants/${encodeURIComponent(slug)}/menu`, fresh).then((l) => map(l, toMenu));

// TODO(feat/food-checkout): placeOrder (Bearer DorfSys token + Idempotency-Key) on top of dorfsysUrl,
// dorfsysHeaders and errorFrom. TODO(feat/food-orders): myOrders, order, tracking, cancelOrder (never cached).
