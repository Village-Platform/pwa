import { imageFileName } from "../lib/images";
import { api, upload } from "./client";
import type { Envelope, Page, SupporterPlan, SupporterRequest, SupportMethod } from "./types";

export interface SupporterRequestInput {
  planId: number;
  method: SupportMethod;
  transactionNumber: string;
  screenshot: Blob;
}

// Supporting the app with a paid plan (backend docs/supporters-api.md). Website only: the Android app
// never calls these.
export const supporters = {
  /** The plans on offer, in the dashboard's order. */
  supporterPlans: () => api<Page<SupporterPlan>>("supporter_plans", { query: { per_page: 50 } }),
  /** The user's own requests, newest first. */
  supporterRequests: (page = 1) => api<Page<SupporterRequest>>("me/supporter_requests", { query: { page } }),
  /** The proof of a transfer, for a super admin to check. One open request at a time. */
  sendSupporterRequest: (input: SupporterRequestInput, onProgress?: (fraction: number) => void) => {
    const form = new FormData();
    form.append("supporter_request[supporter_plan_id]", String(input.planId));
    form.append("supporter_request[payment_method]", input.method);
    form.append("supporter_request[transaction_number]", input.transactionNumber);
    form.append("supporter_request[screenshot]", input.screenshot, imageFileName(input.screenshot, "transfer"));
    return upload<Envelope<SupporterRequest>>("me/supporter_requests", { form, onProgress });
  },
};
