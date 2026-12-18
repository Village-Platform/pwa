import { useSyncExternalStore } from "react";
import { Api } from "../../api/endpoints";
import type { EmergencyDirectoryDto } from "../../api/types";
import { BUNDLED_EMERGENCY } from "./bundled";
import { isEmpty, toDirectory, type EmergencyDirectory } from "./directory";

// The emergency directory, offline first, like Android's EmergencyContactsRepository: the last saved
// server answer (localStorage), else the bundled list; then GET emergency_numbers replaces it, at most
// every 5 minutes. An empty answer is taken as a dashboard mistake and keeps what is shown.
// Per device, not per user. Not in the service worker's runtime cache: localStorage is the offline copy.
const KEY = "aghour.emergency";
const MIN_INTERVAL = 5 * 60 * 1000;

const bundled = () => toDirectory(BUNDLED_EMERGENCY);

function readSaved(): EmergencyDirectory | null {
  try {
    const dto = JSON.parse(localStorage.getItem(KEY) || "null") as EmergencyDirectoryDto | null;
    if (!dto || !Array.isArray(dto.categories)) return null;
    const dir = toDirectory(dto);
    return isEmpty(dir) ? null : dir;
  } catch {
    return null;
  }
}

let snapshot: EmergencyDirectory = readSaved() ?? bundled();
let lastFetch = 0;
let inFlight: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

/**
 * Reads the directory from the server, at most every 5 minutes unless `force`. Resolves to true when
 * the server answered (even with an empty directory, which is ignored), false on failure.
 */
export function refreshEmergency(force = false): Promise<boolean> {
  if (inFlight) return inFlight;
  if (!force && lastFetch && Date.now() - lastFetch < MIN_INTERVAL) return Promise.resolve(true);
  inFlight = (async () => {
    try {
      const res = await Api.emergencyNumbers();
      lastFetch = Date.now();
      const dto = res.data;
      const dir = dto ? toDirectory(dto) : null;
      if (dir && !isEmpty(dir)) {
        snapshot = dir;
        listeners.forEach((l) => l());
        try {
          localStorage.setItem(KEY, JSON.stringify(dto));
        } catch {
          // Storage full or blocked: the directory still shows; it is just not kept for next time.
        }
      }
      return true;
    } catch {
      return false;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** The directory to show now: never empty (the bundled list at worst). */
export function useEmergencyDirectory(): EmergencyDirectory {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => snapshot,
  );
}

/** Test helper: start again from what localStorage holds (or the bundled list), as on a fresh launch. */
export function __resetEmergencyForTest() {
  snapshot = readSaved() ?? bundled();
  lastFetch = 0;
  inFlight = null;
  listeners.forEach((l) => l());
}
