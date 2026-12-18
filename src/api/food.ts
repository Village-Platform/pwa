import { api } from "./client";
import type { DorfsysToken, Envelope } from "./types";

// Food ordering on our backend. Menus, carts and orders go to DorfSys directly (lib/food/dorfsys.ts);
// the backend only signs the DorfSys token for the signed-in user (Android AghourApi.dorfsysToken).
export const food = {
  /** 401 guest, 403 feature_unavailable (outside the rollout), 503 ordering_unavailable, 429 rate_limited. */
  dorfsysToken: () => api<Envelope<DorfsysToken>>("dorfsys/token", { method: "POST" }),
};
