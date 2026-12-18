import { useEffect, useSyncExternalStore } from "react";
import { Api } from "../api/endpoints";
import type { AppConfig, ContactConfig, SupportConfig } from "../api/types";
import { session } from "./session";

// The server's app config (GET app_config, set in the admin dashboard): feature flags, support and
// contact details, dorfsys_api_url. Same rules as Android's data/config/AppConfigStore.kt (#96, #98):
// - read on start and when the app comes back to the foreground, at most every 5 minutes
//   (every time in dev builds);
// - the server works out `features` per caller from the token, so a sign-in, sign-out or another
//   account refetches at once, and an answer to a request sent for the previous caller is dropped;
// - the whole answer is kept in localStorage per owner (user id or "guest"), so an offline launch
//   shows the last answer for the same person and never another person's.
// Fails closed: before any answer a flag is null (unknown; gates stay open), and once a fetch has
// failed with nothing saved, the config is empty (every flag off, support and contact hidden).
const KEY = "aghour.appConfig";
/** Pre-#96 storage: global flags only. Read once as the guest's answer, then deleted. */
const OLD_KEY = "aghour.features";
const MIN_INTERVAL = 5 * 60 * 1000;
const EMPTY: AppConfig = { features: {} };

interface Saved {
  config: AppConfig;
  /** When it was read, in ms (0 = retry on the next chance). */
  at: number;
  /** `String(user.id)`, or "guest". */
  owner: string;
}

const currentOwner = () => {
  const id = session.get().user?.id;
  return id == null ? "guest" : String(id);
};

function load(): Saved | null {
  try {
    const old = localStorage.getItem(OLD_KEY);
    if (old != null) {
      localStorage.removeItem(OLD_KEY);
      const features = JSON.parse(old)?.features;
      if (features && !localStorage.getItem(KEY)) {
        localStorage.setItem(KEY, JSON.stringify({ config: { features }, at: 0, owner: "guest" }));
      }
    }
    const s: Saved | null = JSON.parse(localStorage.getItem(KEY) || "null");
    return s && s.owner === currentOwner() && s.config ? s : null;
  } catch {
    return null;
  }
}

// The server's flags, each coerced to a strict boolean.
const normalize = (c: AppConfig): AppConfig => ({
  ...c,
  features: Object.fromEntries(Object.entries(c.features || {}).map(([k, v]) => [k, v === true])),
});

let saved = load();
let snapshot: AppConfig | null = saved ? normalize(saved.config) : null;
const listeners = new Set<() => void>();
const publish = (next: AppConfig | null) => {
  snapshot = next && normalize(next);
  listeners.forEach((l) => l());
};

// Each fetch takes a number; only the latest one's answer (or failure) is applied.
let latest = 0;
let inFlight: { seq: number; owner: string } | null = null;

/** Fetches the config. `force` skips the 5-minute limit and any fetch already running. */
export async function refreshAppConfig(force = false): Promise<void> {
  const owner = currentOwner();
  if (!force) {
    if (inFlight?.seq === latest && inFlight.owner === owner) return;
    const fresh = saved && saved.owner === owner && Date.now() - saved.at < MIN_INTERVAL;
    if (fresh && !import.meta.env.DEV) return;
  }
  const seq = ++latest;
  inFlight = { seq, owner };
  const current = () => seq === latest && owner === currentOwner();
  try {
    const res = await Api.appConfig();
    if (!current()) return;
    saved = { config: { ...EMPTY, ...res.data }, at: Date.now(), owner };
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {}
    publish(saved.config);
  } catch {
    if (!current()) return;
    // Offline or server error: keep this person's last answer and retry on the next foreground.
    // Another person's answer (or none) gives the empty config.
    if (saved?.owner === owner) {
      saved = { ...saved, at: 0 };
      publish(saved.config);
    } else {
      saved = null;
      publish(EMPTY);
    }
  } finally {
    if (inFlight?.seq === seq) inFlight = null;
  }
}

let started = false;
/** Called once from main.jsx: first read, foreground reads, and a fresh read for every new caller. */
export function startAppConfig() {
  if (started) return;
  started = true;
  refreshAppConfig();
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && refreshAppConfig());
  let owner = currentOwner();
  session.subscribe(() => {
    if (currentOwner() === owner) return;
    owner = currentOwner();
    // Until the new caller's answer lands: their own saved one, else unknown (gates stay open). Never the
    // previous caller's: a guest's food_ordering=false would close the order a signed-out push tap
    // returns to after sign-in (Android #91), since flags are per user.
    saved = load();
    publish(saved ? saved.config : null);
    refreshAppConfig(true);
  });
}
/** @deprecated Old name of startAppConfig. */
export const startFeatureFlags = startAppConfig;

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const useSnapshot = () => useSyncExternalStore(subscribe, () => snapshot);

/** The whole config, or null while nothing is known yet. */
export const useAppConfig = (): AppConfig | null => useSnapshot();

/** One top-level config value, read outside React (e.g. by an API module). Undefined while unknown. */
export function appConfigValue<K extends keyof AppConfig>(key: K): AppConfig[K] | undefined {
  return snapshot?.[key];
}

/** true / false for one flag, or null while nothing is known yet. A flag the server omits is false. */
export function useFlag(key: string): boolean | null {
  const config = useSnapshot();
  return config ? config.features[key] === true : null;
}

// Android's rules (data/config AppConfigDto): support is available when at least one account
// (InstaPay or Vodafone Cash) is set, contact when the Facebook page or the WhatsApp number is set.
// A blank value counts as not set.
const filled = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Support with blank values as null, or null when no account is set. */
export function supportAvailable(s: SupportConfig | null | undefined): SupportConfig | null {
  if (!s) return null;
  const out: SupportConfig = {
    instapay: filled(s.instapay),
    instapay_link: filled(s.instapay_link),
    vodafone_cash: filled(s.vodafone_cash),
    message: filled(s.message),
  };
  return out.instapay || out.vodafone_cash ? out : null;
}

/** Contact with blank values as null, or null when neither channel is set. */
export function contactAvailable(c: ContactConfig | null | undefined): ContactConfig | null {
  if (!c) return null;
  const out: ContactConfig = { facebook_url: filled(c.facebook_url), whatsapp: filled(c.whatsapp) };
  return out.facebook_url || out.whatsapp ? out : null;
}

/**
 * The support details, or null when unknown or unavailable: entry points stay hidden until the
 * server says so (Android's `supportOn`).
 */
export const useSupport = (): SupportConfig | null => supportAvailable(useSnapshot()?.support);
/** The contact details (blanks as null), or null when unknown or neither channel is set. */
export const useContact = (): ContactConfig | null => contactAvailable(useSnapshot()?.contact);

/** Re-read when a screen needs the freshest answer (e.g. a gated screen opened from a deep link). */
export function useRefreshFeatures() {
  useEffect(() => {
    refreshAppConfig();
  }, []);
}

/** Test helper: forget everything and start from `config` (or from nothing when null). */
export function __setAppConfigForTest(config: AppConfig | null) {
  latest++;
  inFlight = null;
  saved = config ? { config, at: Date.now(), owner: currentOwner() } : null;
  publish(saved && saved.config);
}

/** Test helper: forget everything and start from these flags (or from nothing when null). */
export function __setFeaturesForTest(features: Record<string, unknown> | null) {
  __setAppConfigForTest(features ? { features: features as Record<string, boolean> } : null);
}
