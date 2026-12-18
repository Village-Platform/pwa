import { describe, expect, it } from "vitest";
import {
  STEPS,
  cancelReasonText,
  isFinal,
  orderHint,
  statusHint,
  statusIcon,
  statusLabel,
  statusTone,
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

  it("has a hint per live status, and the cancel reason for a cancelled order", () => {
    expect(statusHint("ready")).toBe("الطلب جاهز ومستني الطيار.");
    expect(statusHint("cancelled")).toBeNull();
    expect(statusHint("teleported")).toBeNull();
    expect(orderHint({ status: "cancelled", cancel_reason: "rejected" })).toBe("المطعم اعتذر عن الطلب.");
    expect(orderHint({ status: "delivered", cancel_reason: null })).toBe("بالهنا والشفا!");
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
    expect(STEPS).toEqual(["pending", "received", "preparing", "ready", "out_for_delivery", "delivered"]);
  });

  it("picks the status card's icon", () => {
    expect(statusIcon("pending").icon).toBe("hourglass");
    expect(statusIcon("out_for_delivery").icon).toBe("delivery");
    expect(statusIcon("delivered").icon).toBe("checkCircleOutline");
    expect(statusIcon("cancelled")).toEqual({ icon: "cancel", className: "text-muted" });
    expect(statusIcon("preparing").icon).toBe("restaurant");
  });
});
