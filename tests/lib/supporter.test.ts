import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { fieldErrors } from "@/lib/errors";
import { S } from "@/lib/strings";
import { daysLeft, daysText, requestError, supportMethods, validTransactionNumber } from "@/lib/supporter";

const refused = (code: string, details: Record<string, string[]> | null = null) =>
  requestError(new ApiError("server", { status: 422, code, details })) as ApiError;

describe("requestError", () => {
  it.each([
    ["transaction_number", S.supporter.errorNumberRefused],
    ["supporter_plan", S.supporter.errorPlan],
    ["payment_method", S.supporter.errorMethod],
    ["screenshot", S.supporter.errorScreenshot],
  ])("names the field the server refused: %s", (field, message) => {
    const error = refused("validation_failed", { [field]: ["x"] });
    expect(error.message).toBe(message);
    expect(fieldErrors(error)).toEqual({ [field]: message });
  });

  it.each([
    ["duplicate", S.supporter.errorNumberDuplicate],
    ["bad_request", S.supporter.errorNoScreenshot],
    ["rate_limited", S.supporter.errorTooMany],
    ["something_new", "server"],
  ])("explains %s", (code, message) => expect(refused(code).message).toBe(message));

  it("leaves a field it does not know to the server's words", () => {
    expect(refused("validation_failed", { base: ["x"] }).message).toBe("server");
  });
});

describe("supporter helpers", () => {
  it("takes a transaction number however it is typed", () => {
    expect(validTransactionNumber("١٢٣٤ - ٥٦")).toBe(true);
    expect(validTransactionNumber("FT-12a")).toBe(true);
    expect(validTransactionNumber("1-2-3")).toBe(false);
    expect(validTransactionNumber("1".repeat(51))).toBe(false);
  });

  it("offers only the methods with an account", () => {
    const off = { instapay: null, instapay_link: null, vodafone_cash: null, message: null };
    expect(supportMethods(null)).toEqual([]);
    expect(supportMethods({ ...off, vodafone_cash: "010" })).toEqual(["vodafone_cash"]);
    expect(supportMethods({ ...off, vodafone_cash: "010", instapay: "a@b" })).toEqual(["instapay", "vodafone_cash"]);
  });

  it("counts the days left, a started day as one", () => {
    const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    expect(daysLeft(inHours(1))).toBe(1);
    expect(daysLeft(inHours(25))).toBe(2);
    expect([1, 2, 3, 90].map(daysText)).toEqual(["يوم واحد", "يومين", "٣ أيام", "٩٠ يوم"]);
  });
});
