import { session } from "../lib/session";
import { S } from "../lib/strings";
import { APP_PLATFORM, APP_VERSION } from "../lib/version";

// Must end with /api/v1/ (same contract as the Android app's API_BASE_URL).
export const API_BASE = import.meta.env.VITE_API_URL || "https://aghour.dorfsys.com/api/v1/";

/** Category icon_url etc. are relative to the API host. */
export const assetUrl = (rel: string | null | undefined) => (rel ? new URL(rel, API_BASE).toString() : null);

// One id per browser install, like Android's installation id. Sent on every call: the server keys
// the guest notification inbox and (later) web push registrations by it. Not a secret.
const INSTALL_KEY = "aghour.installationId";
export function installationId() {
  let id = localStorage.getItem(INSTALL_KEY);
  if (!id) {
    id = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(INSTALL_KEY, id);
  }
  return id;
}

export class ApiError extends Error {
  status: number;
  code: string | null;
  /** 422 validation_failed: { field: [messages] }. See lib/errors.ts fieldErrors(). */
  details: Record<string, string[] | string> | null;

  constructor(
    message: string,
    {
      status = 0,
      code = null,
      details = null,
    }: { status?: number; code?: string | null; details?: ApiError["details"] } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** An array is sent as the same key repeated, in order (`f[category_id_in][]=3&f[category_id_in][]=7`). */
export type QueryValue = string | number | boolean | null | undefined | ReadonlyArray<string | number>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** A plain object is sent as JSON, FormData as multipart. */
  body?: unknown;
  query?: Record<string, QueryValue>;
}

/** A request that gets no answer in this time fails with a clear message instead of loading forever. */
export const REQUEST_TIMEOUT_MS = 20_000;
/** After the guest token can't be fetched (offline, 429 rate limit, 5xx), wait this long before asking again. */
const GUEST_RETRY_MS = 30_000;

// One in-flight guest-token request shared by every caller (the Home screen fires several at once).
// Resolves to null when no token can be had right now: the request then goes out without one, which
// the server accepts for public reads while API_TOKEN_REQUIRED is unset, instead of every call failing.
let guestPromise: Promise<string | null> | null = null;
let guestRetryAt = 0;
async function guestToken(): Promise<string | null> {
  const saved = session.get().guestToken;
  if (saved) return saved;
  if (Date.now() < guestRetryAt) return null;
  guestPromise ??= raw<{ data: { token: string } }>("auth/guest", { method: "POST" })
    .then((res) => {
      session.setGuestToken(res.data.token);
      return res.data.token;
    })
    .catch(() => {
      guestRetryAt = Date.now() + GUEST_RETRY_MS;
      return null;
    })
    .finally(() => (guestPromise = null));
  return guestPromise;
}

/** Test helper: forget a guest-token failure. */
export function __resetGuestBackoffForTest() {
  guestRetryAt = 0;
}

/** The headers every call carries. */
function headers(token: string | null | undefined): Record<string, string> {
  const h: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": "ar",
    "X-Installation-Id": installationId(),
    // Counted by the server per platform and version (Observability::Requests).
    "X-App-Platform": APP_PLATFORM,
    "X-App-Version": APP_VERSION,
    // The platform the server's feature-flag rules match on (FeatureFlags::Context reads X-Platform,
    // else the registered device's platform). Android always has a registered device; a browser only
    // has one once push is on, so send it on every call.
    "X-Platform": APP_PLATFORM,
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

/** The answer's body as JSON, or an ApiError carrying the server's message, code and details. */
function parseAnswer<T>(status: number, text: string): T {
  const ok = status >= 200 && status < 300;
  // An empty body is fine (some writes answer with nothing). A body that is not JSON is not this API:
  // a captive-portal or proxy page. Treat it as an error rather than handing `null` to a screen.
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      if (ok) throw new ApiError(S.genericError, { status });
    }
  }
  if (!ok) {
    // The server's { error: { code, message } } envelope already carries an Arabic sentence.
    throw new ApiError(json?.error?.message || S.genericError, {
      status,
      code: json?.error?.code,
      details: json?.error?.details,
    });
  }
  return json as T;
}

async function raw<T>(
  path: string,
  { method = "GET", body, query, token }: RequestOptions & { token?: string | null } = {},
): Promise<T> {
  const url = new URL(path, API_BASE);
  for (const [k, v] of Object.entries(query || {})) {
    if (Array.isArray(v)) for (const item of v) url.searchParams.append(k, String(item));
    else if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  const h = headers(token);
  // FormData (file uploads) sets its own multipart Content-Type, with the boundary.
  const multipart = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !multipart) h["Content-Type"] = "application/json";

  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method,
      headers: h,
      body: body === undefined ? undefined : multipart ? (body as FormData) : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    text = res.status === 204 ? "" : await res.text();
  } catch (e) {
    throw new ApiError((e as Error)?.name === "TimeoutError" ? S.timeoutError : S.networkError);
  }
  return parseAnswer<T>(res.status, text);
}

const isAuthPath = (p: string) => p.startsWith("auth/");

/** The 401 a guest gets outside food ordering while guests may order (backend#372). */
export const SIGN_IN_REQUIRED = "sign_in_required";

/**
 * Runs `send` with the user token, or a guest token when signed out, and applies the 401 rules:
 * a 401 on the user token signs out; an expired guest token is replaced and, when `retryGuest`,
 * the call is sent once more.
 */
async function withToken<T>(send: (token: string | null) => Promise<T>, { retryGuest = true } = {}): Promise<T> {
  const { token: userToken } = session.get();
  const token = userToken || (await guestToken());
  try {
    return await send(token);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    if (userToken) {
      // Same rule as Android's AuthInterceptor: a 401 on the user token signs out. Only if that token
      // is still the current one: a late answer must not sign out someone who has signed in since.
      if (session.get().token === userToken) session.clear();
      throw new ApiError(S.sessionExpired, { status: 401 });
    }
    // Guests may only order food (backend#372): the token is fine, a new one would be refused too.
    if (e.code === SIGN_IN_REQUIRED) throw e;
    // The guest token expired: forget it, and get a fresh one to try once more.
    session.setGuestToken(null);
    if (!retryGuest) throw e;
    return send(await guestToken());
  }
}

/**
 * Every API call goes through here: attaches the user token, or a guest token when signed out,
 * and turns any failure into an ApiError whose message can be shown as-is.
 */
export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (isAuthPath(path)) return raw<T>(path, opts);
  return withToken((token) => raw<T>(path, { ...opts, token }));
}

/** Photos can take a while on a village connection: an upload gets longer than a plain request. */
export const UPLOAD_TIMEOUT_MS = 120_000;

export interface UploadOptions {
  method?: "POST" | "PUT" | "PATCH";
  form: FormData;
  /** 0..1 as the request body goes out. */
  onProgress?: (fraction: number) => void;
}

/**
 * A multipart request with upload progress (fetch has none), on XMLHttpRequest. Same headers, token
 * and errors as api(). Never retried automatically: the user sends it again.
 */
export function upload<T = unknown>(path: string, { method = "POST", form, onProgress }: UploadOptions): Promise<T> {
  return withToken(
    (token) =>
      new Promise<T>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, new URL(path, API_BASE).toString());
        for (const [k, v] of Object.entries(headers(token))) xhr.setRequestHeader(k, v);
        xhr.timeout = UPLOAD_TIMEOUT_MS;
        if (xhr.upload && onProgress) {
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
          };
        }
        xhr.onload = () => {
          try {
            resolve(parseAnswer<T>(xhr.status, xhr.status === 204 ? "" : xhr.responseText));
          } catch (e) {
            reject(e);
          }
        };
        xhr.onerror = () => reject(new ApiError(S.networkError));
        xhr.ontimeout = () => reject(new ApiError(S.timeoutError));
        xhr.send(form);
      }),
    { retryGuest: false },
  );
}
