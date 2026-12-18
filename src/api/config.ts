import { api } from "./client";
import type { AppConfig, Envelope } from "./types";

// The server's app config (feature flags, support, contact…), cached per user by lib/appConfig.ts.
export const config = {
  appConfig: () => api<Envelope<AppConfig>>("app_config"),
};
