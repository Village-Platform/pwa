import { useSyncExternalStore } from "react";
import { registerSW } from "virtual:pwa-register";

// Service-worker updates, the web side of Android's flexible in-app update (#76). A new deploy installs in
// the background and waits; the app then shows UpdateReadyBar, and only a tap on «حدّث دلوقتي» swaps to the
// new build and reloads. Nothing reloads by itself, so a half-filled form is never lost.
//
// Browsers check sw.js on navigation, which a standalone app that stays open for days rarely does, so the
// app also asks every hour and whenever it comes back to the front (at most once an hour).

export const CHECK_EVERY_MS = 60 * 60 * 1000;

let ready = false;
const listeners = new Set<() => void>();
let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;

/** Registers the service worker. Called once from main.jsx. */
export function startSwUpdates() {
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      ready = true;
      listeners.forEach((l) => l());
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      let last = Date.now();
      const check = (force: boolean) => {
        if (document.visibilityState !== "visible" || navigator.onLine === false) return;
        if (!force && Date.now() - last < CHECK_EVERY_MS) return;
        last = Date.now();
        reg.update().catch(() => {});
      };
      setInterval(() => check(true), CHECK_EVERY_MS);
      document.addEventListener("visibilitychange", () => check(false));
    },
  });
}

/** Activates the waiting service worker and reloads into the new build. */
export function applyUpdate() {
  void updateSW?.(true);
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const get = () => ready;

/** True once a new build has installed and is waiting for the user. */
export const useUpdateReady = () => useSyncExternalStore(subscribe, get, get);
