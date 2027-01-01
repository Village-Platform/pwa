import { describe, expect, it, vi, type Mock } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Loads public/push-sw.js the way the browser does (as a plain script with `self` and `clients`) and
// checks how it shows pushes and where a tap goes.
type FakeWindow = { url: string; focus: Mock; navigate: Mock; postMessage: Mock };
const fakeWindow = (url: string): FakeWindow => {
  const w: FakeWindow = {
    url,
    focus: vi.fn(() => Promise.resolve(w)),
    navigate: vi.fn(() => Promise.resolve(w)),
    postMessage: vi.fn(),
  };
  return w;
};

function loadWorker(windows: FakeWindow[] = []) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const showNotification = vi.fn(() => Promise.resolve());
  const openWindow = vi.fn((_url: string) => Promise.resolve());
  const self = {
    registration: { scope: "https://example.test/pwa/", showNotification },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
  };
  const clients = { matchAll: () => Promise.resolve(windows), openWindow };
  const code = readFileSync(resolve(process.cwd(), "public/push-sw.js"), "utf8");
  new Function("self", "clients", code)(self, clients);
  return { handlers, showNotification, openWindow };
}

const tap = async (data: Record<string, string>, windows: FakeWindow[] = []) => {
  const { handlers, openWindow } = loadWorker(windows);
  let done: Promise<unknown> = Promise.resolve();
  handlers.notificationclick({ notification: { data, close() {} }, waitUntil: (p: Promise<unknown>) => (done = p) });
  await done;
  return openWindow.mock.calls[0]?.[0];
};

const push = async (payload: unknown, windows: FakeWindow[] = []) => {
  const worker = loadWorker(windows);
  let done: Promise<unknown> = Promise.resolve();
  worker.handlers.push({ data: { json: () => payload }, waitUntil: (p: Promise<unknown>) => (done = p) });
  await done;
  return worker;
};

describe("push service worker", () => {
  it("shows the notification from the FCM payload", async () => {
    const { handlers, showNotification } = loadWorker();
    let done: Promise<unknown> = Promise.resolve();
    handlers.push({
      data: {
        json: () => ({ notification: { title: "خبر جديد", body: "تفاصيل" }, data: { screen: "article", id: "5" } }),
      },
      waitUntil: (p: Promise<unknown>) => (done = p),
    });
    await done;
    expect(showNotification).toHaveBeenCalledWith(
      "خبر جديد",
      expect.objectContaining({ body: "تفاصيل", dir: "rtl", data: { screen: "article", id: "5" } }),
    );
  });

  it.each([
    [{ screen: "article", id: "5" }, "https://example.test/pwa/news/5"],
    [{ screen: "firm", id: "12" }, "https://example.test/pwa/firms/12"],
    [{ screen: "category", id: "3" }, "https://example.test/pwa/explore?category=3"],
    [{ screen: "subscription" }, "https://example.test/pwa/notifications"],
    [{ screen: "my_listing", id: "7", kind: "listing_approved" }, "https://example.test/pwa/market/7"],
    [{ screen: "my_listing", id: "7", kind: "listing_rejected" }, "https://example.test/pwa/my-listings"],
    [{ screen: "my_listing", id: "7" }, "https://example.test/pwa/my-listings"],
    [{ screen: "my_wanted_request", id: "198" }, "https://example.test/pwa/market/wanted?mine=1"],
    [{ screen: "saved_search", id: "90" }, "https://example.test/pwa/market/alerts/90"],
    [{ screen: "saved_search" }, "https://example.test/pwa/market/wanted?tab=alerts"],
    [{ screen: "food_order", id: "trk 1" }, "https://example.test/pwa/food/orders/trk%201"],
    [{ screen: "food_order" }, "https://example.test/pwa/notifications"],
    [{ screen: "none", type: "supporter_status" }, "https://example.test/pwa/support/status"],
    [{ screen: "none" }, "https://example.test/pwa/notifications"],
    [{ screen: "something_new", id: "1" }, "https://example.test/pwa/notifications"],
  ])("a tap on %o opens %s", async (data, url) => {
    expect(await tap(data)).toBe(url);
  });

  it("tells open windows when a food order changes, then shows the notification", async () => {
    const w = fakeWindow("https://example.test/pwa/food");
    const payload = { notification: { title: "طلبك", body: "اتحرك" }, data: { screen: "food_order", id: "trk" } };
    const { showNotification } = await push(payload, [w]);
    expect(w.postMessage).toHaveBeenCalledWith({ type: "food_order", id: "trk" });
    expect(showNotification).toHaveBeenCalledWith("طلبك", expect.objectContaining({ body: "اتحرك" }));
  });

  it("tells no window about other pushes", async () => {
    const w = fakeWindow("https://example.test/pwa/");
    await push({ data: { screen: "article", id: "5" } }, [w]);
    expect(w.postMessage).not.toHaveBeenCalled();
  });

  it("refreshes an order that is already open instead of loading it again", async () => {
    const w = fakeWindow("https://example.test/pwa/food/orders/trk");
    expect(await tap({ screen: "food_order", id: "trk" }, [w])).toBeUndefined();
    expect(w.focus).toHaveBeenCalled();
    expect(w.postMessage).toHaveBeenCalledWith({ type: "food_order", id: "trk" });
    expect(w.navigate).not.toHaveBeenCalled();
  });

  it("moves an open window to the order when another screen is showing", async () => {
    const w = fakeWindow("https://example.test/pwa/food/orders/other");
    await tap({ screen: "food_order", id: "trk" }, [w]);
    expect(w.navigate).toHaveBeenCalledWith("https://example.test/pwa/food/orders/trk");
    expect(w.postMessage).not.toHaveBeenCalled();
  });
});
