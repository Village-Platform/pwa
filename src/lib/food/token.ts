import { ApiError } from "../../api/client";
import { Api } from "../../api/endpoints";
import { onUserChange, session } from "../session";
import { S } from "../strings";
import { checkoutStore } from "./checkoutStore";

/*
 * The DorfSys token (Android data/food/DorfSysTokenProvider.kt): a JWT our backend signs for the
 * signed-in user (`POST dorfsys/token`), which DorfSys checks to take an order from them. A guest
 * (backend#372) sends the name and phone saved at checkout instead, and gets a guest token for them;
 * with none saved yet the call fails with `guest_contact_missing`. It lives
 * about 15 minutes and is kept in memory only: nothing on disk to steal, and a reload just asks again.
 *
 * - reused while more than a minute is left; an unreadable `expires_at` is used for one call only;
 * - callers that arrive together share one request;
 * - `invalidateDorfsysToken()` after DorfSys answers 401 `unauthorized`: the next call gets a fresh one;
 * - kept for whom it was issued (the account, or the guest's name and phone): anyone else asks again;
 * - forgotten when the user signs out or another account signs in.
 * The backend's failures come back as its ApiError (403 feature_unavailable, 503 ordering_unavailable…).
 */

/** Ask again once less than this is left. */
export const REFRESH_MARGIN_MS = 60_000;

/** The code of the failure when a guest has no name and phone saved yet. */
export const CODE_NO_GUEST_CONTACT = "guest_contact_missing";

let held: { token: string; expiresAt: number; owner: string } | null = null;
let inFlight: { request: Promise<string>; owner: string } | null = null;
// Bumped by invalidate(): an answer to a request sent before it is not kept.
let generation = 0;

export function dorfsysToken(): Promise<string> {
  const user = session.get().user;
  const guest = user ? null : checkoutStore.guestContact();
  if (!user && !guest) {
    return Promise.reject(new ApiError(S.foodGuestDetailsMissing, { code: CODE_NO_GUEST_CONTACT }));
  }
  const owner = user ? `user:${user.id}` : `guest:${guest!.phone}:${guest!.name}`;
  if (held && held.owner === owner && held.expiresAt - Date.now() > REFRESH_MARGIN_MS) {
    return Promise.resolve(held.token);
  }
  if (inFlight && inFlight.owner === owner) return inFlight.request;
  const gen = generation;
  const request = Api.dorfsysToken(guest ?? undefined)
    .then((res) => {
      const { token, expires_at } = res.data;
      const parsed = Date.parse(expires_at);
      // Unreadable: use it for this call only, ask again next time.
      if (gen === generation) held = { token, expiresAt: Number.isNaN(parsed) ? Date.now() : parsed, owner };
      return token;
    })
    .finally(() => {
      if (inFlight?.request === request) inFlight = null;
    });
  inFlight = { request, owner };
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
