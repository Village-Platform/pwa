/* global clients */
// Imported into the generated service worker (vite.config.js, workbox.importScripts). Shows Firebase Cloud
// Messaging pushes and opens the right screen when one is tapped. Plain JavaScript: service workers can't
// use the app's modules.
//
// Payload (docs/architecture/integrations.md): a `notification` block (title, body) and string `data`
// with `screen` (none, article, firm, category, my_listing, my_wanted_request, saved_search, food_order; any
// other screen opens the inbox),
// `id` (for food_order, the order's tracking token) and, on newer servers, `kind`. `type: supporter_status`
// (its screen is none) opens the supporter's status page.

const scope = new URL(self.registration.scope); // e.g. https://village-platform.github.io/pwa/
const base = scope.pathname; // "/pwa/"

/** Same table as notificationAction() in src/lib/format.ts. Unknown screens open the inbox. */
function pathFor(data) {
  if (data && data.type === "supporter_status") return "support/status";
  const screen = data && data.screen;
  const id = data && data.id;
  switch (screen) {
    case "article":
      return id ? `news/${id}` : "news";
    case "firm":
      return id ? `firms/${id}` : "my-firms";
    case "category":
      return id ? `explore?category=${id}` : "explore";
    case "my_listing":
      // An approved listing opens its page; anything else about your listings opens My listings.
      return data.kind === "listing_approved" && id ? `market/${id}` : "my-listings";
    case "my_wanted_request":
      return "market/wanted?mine=1";
    case "saved_search":
      // New listings match an alert: its results (which also clear its «جديد» count).
      return id ? `market/alerts/${id}` : "market/wanted?tab=alerts";
    case "food_order":
      return id ? `food/orders/${encodeURIComponent(id)}` : "notifications";
    default:
      return "notifications";
  }
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { body: event.data && event.data.text() } };
  }
  const data = payload.data || {};
  const notification = payload.notification || {};
  const title = notification.title || data.title || "أجهور الكبرى";
  // A food order changed: an open order screen for it refreshes at once (Android foodOrderUpdates).
  const tellWindows =
    data.screen === "food_order" && data.id
      ? clients
          .matchAll({ type: "window", includeUncontrolled: true })
          .then((windows) => windows.forEach((w) => w.postMessage({ type: "food_order", id: data.id })))
      : Promise.resolve();
  event.waitUntil(
    tellWindows.then(() => self.registration.showNotification(title, {
      body: notification.body || data.body || "",
      icon: `${base}icons/icon-192.png`,
      badge: `${base}icons/favicon-32.png`,
      dir: "rtl",
      lang: "ar",
      tag: data.notification_id || data.campaign_id || undefined,
      data,
    })),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = new URL(pathFor(data), scope).href;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // That order already on screen: refresh it there instead of loading it again.
      const same = data.screen === "food_order" && data.id && windows.find((w) => w.url === url);
      if (same) {
        same.postMessage({ type: "food_order", id: data.id });
        return same.focus();
      }
      const open = windows.find((w) => w.url.startsWith(scope.href));
      if (open) return open.focus().then((w) => w.navigate(url));
      return clients.openWindow(url);
    }),
  );
});
