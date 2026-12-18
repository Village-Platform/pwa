/*
 * "This order changed": the web side of Android's `foodOrderUpdates` flow. public/push-sw.js posts
 * `{ type: "food_order", id: <tracking token> }` to every open window when a food_order push arrives,
 * and again when its notification is tapped while that order is already on screen. An open order
 * screen subscribes and refreshes at once.
 */

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
let listening = false;

export function emitFoodOrderUpdate(token: string) {
  listeners.get(token)?.forEach((l) => l());
}

function listen() {
  if (listening || typeof navigator === "undefined" || !navigator.serviceWorker) return;
  listening = true;
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => {
    const data = e.data as { type?: unknown; id?: unknown } | null;
    if (data?.type === "food_order" && typeof data.id === "string" && data.id) emitFoodOrderUpdate(data.id);
  });
}

/** Calls `cb` whenever a push names this order. Returns the unsubscribe function. */
export function onFoodOrderUpdate(token: string, cb: Listener) {
  listen();
  let set = listeners.get(token);
  if (!set) listeners.set(token, (set = new Set()));
  set.add(cb);
  return () => {
    set.delete(cb);
    if (!set.size) listeners.delete(token);
  };
}
