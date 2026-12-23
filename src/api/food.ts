import { api } from "./client";
import type { DorfsysToken, Envelope } from "./types";

// Food ordering on our backend. Menus, carts and orders go to DorfSys directly (lib/food/dorfsys.ts);
// the backend only signs the DorfSys token (Android AghourApi.dorfsysToken / dorfsysGuestToken).
export const food = {
  /**
   * The signed-in user's token, or with `guest` a guest's (backend#372: the name and phone they typed,
   * unchecked). 401 guest (guest ordering off), 403 feature_unavailable (outside the rollout),
   * 422 validation_failed (details name the field), 503 ordering_unavailable, 429 rate_limited.
   */
  dorfsysToken: (guest?: { name: string; phone: string }) =>
    api<Envelope<DorfsysToken>>("dorfsys/token", { method: "POST", ...(guest ? { body: guest } : {}) }),
};
