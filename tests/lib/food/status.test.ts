import { describe, expect, it } from "vitest";
import {
  cancelReasonText,
  hasDriver,
  isFinal,
  reachedAt,
  statusHint,
  statusLabel,
  statusTone,
  timelineSteps,
} from "@/lib/food/status";
import { S } from "@/lib/strings";

describe("order status", () => {
  it("names every status, and an unknown one neutrally", () => {
    expect(statusLabel("pending")).toBe("مستني التأكيد");
    expect(statusLabel("out_for_delivery")).toBe("في الطريق ليك");
    expect(statusLabel("cancelled")).toBe("اتلغى");
    expect(statusLabel("teleported")).toBe(S.foodStatusUnknown);
    expect(statusLabel("toString")).toBe(S.foodStatusUnknown);
  });

  it("colours waiting gold, moving green, done brand, and cancelled or unknown grey (never red)", () => {
    expect(statusTone("pending")).toBe("gold");
    for (const s of ["received", "preparing", "ready", "out_for_delivery"]) expect(statusTone(s)).toBe("green");
    expect(statusTone("delivered")).toBe("brand");
    expect(statusTone("cancelled")).toBe("gray");
    expect(statusTone("teleported")).toBe("gray");
  });

  it("has a hint per live status and none for a cancelled or unknown one", () => {
    expect(statusHint("ready")).toBe("طلبك جاهز ومستني الطيار ياخده.");
    expect(statusHint("cancelled")).toBeNull();
    expect(statusHint("teleported")).toBeNull();
  });

  it("explains every cancel reason, falling back to the generic one", () => {
    expect(cancelReasonText("expired")).toBe(S.foodCancelReason.expired);
    expect(cancelReasonText("customer_cancelled")).toBe("إنت لغيت الطلب.");
    expect(cancelReasonText("staff_cancelled")).toBe(S.foodCancelReason.staff_cancelled);
    expect(cancelReasonText("weather")).toBe(S.foodCancelGeneric);
    expect(cancelReasonText(null)).toBe(S.foodCancelGeneric);
  });

  it("knows the final statuses and the steps", () => {
    expect(isFinal("delivered")).toBe(true);
    expect(isFinal("cancelled")).toBe(true);
    expect(isFinal("ready")).toBe(false);
    expect(isFinal("teleported")).toBe(false);
    expect(timelineSteps({ steps: {}, order_type: null })).toEqual([
      "pending",
      "received",
      "preparing",
      "ready",
      "out_for_delivery",
      "delivered",
    ]);
  });

  it("does not count a step after the current status as reached: an undone delivery keeps its time", () => {
    const steps = { pending: "2026-12-18T10:00:00Z", delivered: "2026-12-18T10:40:00Z", out_for_delivery: null };
    expect(reachedAt({ steps, status: "ready" }, "pending")).toBe(steps.pending);
    expect(reachedAt({ steps, status: "ready" }, "delivered")).toBeNull();
    expect(reachedAt({ steps, status: "delivered" }, "delivered")).toBe(steps.delivered);
    expect(reachedAt({ steps, status: "cancelled" }, "pending")).toBe(steps.pending);
  });

  it("draws the steps DorfSys sends, in order, and never sends a pickup order out for delivery", () => {
    const steps = { delivered: null, cancelled: null, ready: null, pending: "2026-12-18T10:00:00Z", preparing: null };
    expect(timelineSteps({ steps, order_type: "delivery" })).toEqual(["pending", "preparing", "ready", "delivered"]);
    const all = ["pending", "received", "preparing", "ready", "delivered"];
    expect(timelineSteps({ steps: {}, order_type: "pickup" })).toEqual(all);
    const withDriver = { ...Object.fromEntries(all.map((x) => [x, null])), out_for_delivery: null };
    expect(timelineSteps({ steps: withDriver, order_type: "pickup" })).toEqual(all);
  });

  it("has a pickup order's own words for its last steps", () => {
    expect(statusLabel("ready", "pickup")).toBe("جاهز للاستلام");
    expect(statusLabel("delivered", "pickup")).toBe("اتستلم");
    expect(statusLabel("preparing", "pickup")).toBe(S.foodStatus.preparing);
    expect(statusLabel("ready", "delivery")).toBe("جاهز");
  });

  it("only a delivery on its way has a driver to follow", () => {
    expect(hasDriver({ status: "out_for_delivery", order_type: null })).toBe(true);
    expect(hasDriver({ status: "out_for_delivery", order_type: "pickup" })).toBe(false);
    expect(hasDriver({ status: "ready", order_type: "delivery" })).toBe(false);
  });
});
