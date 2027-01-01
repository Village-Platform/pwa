import { useEffect } from "react";
import { Api } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { PublicUser, SupportConfig, SupporterRequest, SupportMethod, User } from "../api/types";
import { arabicNumber, normalizeDigits } from "./format";
import { session, useSession } from "./session";
import { S } from "./strings";

// People who support the app with a paid plan (backend docs/supporters-api.md).

/** GET /me into the session: the plan, the role and the picture may have changed on the server. */
export async function refreshMe(): Promise<void> {
  const { data } = await Api.me();
  // An answer that comes after signing out, or in, must not bring the old user back.
  if (session.get().user?.id === data.id) session.setUser(data);
}

/** The user's own plan is running. Hiding the look changes nothing here. */
export const isSupporter = (user: User | null | undefined): boolean =>
  !!user?.supporter && Date.parse(user.supporter.until) > Date.now();

/** Whether what the user posts goes live at once. Asks the server again when a form opens. */
export function useIsSupporter(): boolean {
  const { user } = useSession();
  const signedIn = !!user;
  useEffect(() => {
    if (signedIn) refreshMe().catch(() => {});
  }, [signedIn]);
  return isSupporter(user);
}

/** The supporter look others see: someone's public field, or the user's own unless hidden or over. */
export function shownSupporter(user: Partial<Pick<User, "supporter">> | Partial<PublicUser> | null | undefined) {
  const supporter = user?.supporter;
  if (!supporter) return null;
  if ("until" in supporter && (supporter.hidden || Date.parse(supporter.until) <= Date.now())) return null;
  return supporter;
}

/** «٩٠ يوم». */
export const daysText = (n: number) => S.supporter.days(n, arabicNumber(n));

/** Whole days left, counting a part of a day as one. */
export const daysLeft = (until: string) => Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / 86_400_000));

/** The methods with an account set: the server refuses the others. */
export const supportMethods = (support: SupportConfig | null): SupportMethod[] =>
  (["instapay", "vodafone_cash"] as const).filter((method) => support?.[method]);

/** The request under review, if any. There is only one, and it is always the newest. */
export const openRequest = (requests: SupporterRequest[]) => requests.find((r) => r.status === "pending") ?? null;

/** As the server stores it: Arabic digits, spaces and dashes do not matter. */
export const validTransactionNumber = (text: string) => {
  const { length } = normalizeDigits(text).replace(/[^0-9a-z]/gi, "");
  return length >= 4 && length <= 50;
};

/** What to say under each field the server refused. */
const FIELD_MESSAGES: Record<string, string> = {
  transaction_number: S.supporter.errorNumberRefused,
  supporter_plan: S.supporter.errorPlan,
  payment_method: S.supporter.errorMethod,
  screenshot: S.supporter.errorScreenshot,
};

/** A refused payment request in plain words, with the field it is about. Anything else stays as it came. */
export function requestError(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  const about = (fields: string[], message: string) =>
    new ApiError(message, {
      status: error.status,
      code: "validation_failed",
      details: Object.fromEntries(fields.map((f) => [f, [FIELD_MESSAGES[f] ?? message]])),
    });
  switch (error.code) {
    case "validation_failed": {
      const fields = Object.keys(error.details ?? {}).filter((f) => f in FIELD_MESSAGES);
      return fields.length ? about(fields, fields.map((f) => FIELD_MESSAGES[f]).join(" ")) : error;
    }
    case "duplicate":
      return new ApiError(S.supporter.errorNumberDuplicate, { status: error.status, code: error.code });
    case "bad_request":
      return new ApiError(S.supporter.errorNoScreenshot, { status: error.status, code: error.code });
    case "rate_limited":
      return new ApiError(S.supporter.errorTooMany, { status: error.status, code: error.code });
    default:
      return error;
  }
}
