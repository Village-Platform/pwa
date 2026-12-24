import { api, installationId } from "./client";

export interface DeviceInput {
  /** FCM registration token for this browser. Null while push is off: the server keeps the rest. */
  token: string | null;
  locale?: string;
  app_version?: string;
  /** "ios" on an iPhone or iPad, "web" in other browsers (lib/version.ts); "android" is the native app. */
  platform: "android" | "ios" | "web";
}

// This browser as a device, keyed by the installation id (like the Android app's install).
export const devices = {
  /** Registers or refreshes this install: platform, version and push token. Signed in, the device belongs to the user. */
  registerDevice: (device: DeviceInput) => api<unknown>(`devices/${installationId()}`, { method: "PUT", body: device }),
  /** On logout: the device stops receiving the user's personal notifications. */
  detachDevice: () => api<unknown>(`devices/${installationId()}/detach`, { method: "POST" }),
};
