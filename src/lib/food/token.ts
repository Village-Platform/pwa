import { Api } from "../../api/endpoints";
import { onUserChange } from "../session";

/*
 * The DorfSys token (Android data/food/DorfSysTokenProvider.kt): a JWT our backend signs for the
 * signed-in user (`POST dorfsys/token`), which DorfSys checks to take an order from them. It lives
 * about 15 minutes and is kept in memory only: nothing on disk to steal, and a reload just asks again.
 *
 * - reused while more than a minute is left; an unreadable `expires_at` is used for one call only;
 * - callers that arrive together share one request;
 * - `invalidateDorfsysToken()` after DorfSys answers 401 `unauthorized`: the next call gets a fresh one;
 * - forgotten when the user signs out or another account signs in.
 * The backend's failures come back as its ApiError (403 feature_unavailable, 503 ordering_unavailable…).
 */

/** Ask again once less than this is left. */
export const REFRESH_MARGIN_MS = 60_000;

let held: { token: string; expiresAt: number } | null = null;
let inFlight: Promise<string> | null = null;
// Bumped by invalidate(): an answer to a request sent before it is not kept.
let generation = 0;

export function dorfsysToken(): Promise<string> {
  if (held && held.expiresAt - Date.now() > REFRESH_MARGIN_MS) return Promise.resolve(held.token);
  if (inFlight) return inFlight;
  const gen = generation;
  const request = Api.dorfsysToken()
    .then((res) => {
      const { token, expires_at } = res.data;
      const parsed = Date.parse(expires_at);
      // Unreadable: use it for this call only, ask again next time.
      if (gen === generation) held = { token, expiresAt: Number.isNaN(parsed) ? Date.now() : parsed };
      return token;
    })
    .finally(() => {
      if (inFlight === request) inFlight = null;
    });
  inFlight = request;
  return request;
}

export function invalidateDorfsysToken() {
  generation++;
  held = null;
  inFlight = null;
}

// The token was the previous user's.
onUserChange((previous) => {
  if (previous != null) invalidateDorfsysToken();
});
